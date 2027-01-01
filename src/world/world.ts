import { disposeTree } from '@/core/three';
import * as THREE from 'three';
import { clamp, smoothstep } from '@/core/math';
import { Weather } from '@/flight/weather';
import type { Landscape } from '@/landscapes';
import { Beacon } from './beacon';
import { Airflow } from './airflow';
import { CloudBillboards } from './clouds/billboards';
import { Forecast, type WeatherPlan } from '@/weather/forecast';
import { land } from '@/weather/almanac';
import { CloudField } from './clouds/field';
import { Lightning } from './lightning';
import { Precipitation } from './precipitation';
import { buildStructures } from './features/structures';
import { GroundCover } from './groundCover';
import type { HeightField } from './heightField';
import { GroundBuilder } from './ground/builder';
import { groundwork, type GroundSpec } from './ground/groundwork';
import { Props } from './props';
import { Sky } from './sky';
import { perf } from '@/game/perf';
import { atmosphereUniforms } from './shaders/atmosphere';
import { Terrain } from './terrain';
import { createTerrainMaterial, setPalettes, type TerrainMaterial } from './terrainMaterial';
import { Traffic } from './traffic';
import { sceneryModules } from './scenery';
import { ReliefShade, SunShadow } from './sunShadow';
import { lookFrom } from '@/maps';
import { setArable } from './features/fields';
import { DEG } from '@/core/math';
import { updateGusts } from './shaders/gusts';
import { Trees } from './trees';
import { Charts } from './charts';
import { Squares } from './squares';
import { loadBodies } from '@/models/vehicles/bodies';
import { Spray } from './spray';
import { updateInlandWater } from './water';
import { Sea } from './sea';
import { loadSurfaces } from '@/models/kit/surfaces';
import { Windsock } from '@/models/structures/windsock';

export interface WorldSpec extends GroundSpec { month: number }

export interface WorldQuality { /** March through cumulus instead of drawing sprites. */ solidClouds: boolean; /** Raindrops in the air around the camera. */ drops: number; terrainDetail: number; /** Corners in each ring of the sea. */ sea: number; treeRange: number; cover: readonly [cells: number, tufts: number] }

const ORIGIN = new THREE.Vector3(), GREY = new THREE.Color();
/** Grass in winter and early spring, and leaves in October. */
const DULL = new THREE.Color(1.25, 0.98, 0.72), RUST = new THREE.Color(1.6, 0.85, 0.35);

export type Obstacle = 'tree' | 'building';

/** Owns everything outside the craft and keeps it streaming around the camera. */
export class World {
  readonly scene = new THREE.Scene();
  field!: HeightField;
  weather!: Weather;
  assist = true;
  readonly sky = new Sky();
  forecast!: Forecast;
  /** Rain or snow at the camera, mm/h, and the share that is snow. */
  rain = 0;
  snow = 0;
  readonly lightning = new Lightning();
  private readonly precipitation = new Precipitation();
  /** Lowest cloud base the start allows, and height of the ground there, m. */
  private lowest = 0;
  /** Where the wind blows when nobody has asked for anything else: more or less up the slope. */
  private fair = 0;
  private home = 0;
  /** Height the temperature and the snow line are reckoned from: the valley floor at a real place, else the start. */
  private valley = 0;
  /** Builds the chunks of the terrain beside the game. */
  readonly builder = new GroundBuilder(!new URLSearchParams(location.search).has('noworker'));
  readonly sea = new Sea(this.builder.bend);
  private readonly spray = new Spray();
  readonly clouds = new CloudField();
  private readonly billboards = new CloudBillboards();
  private readonly windsock = new Windsock();
  private readonly traffic = new Traffic();
  private readonly scenery = new Traffic(sceneryModules);
  private readonly airflow = new Airflow();
  private readonly beacon = new Beacon();
  readonly shadow = new SunShadow();
  private readonly relief = new ReliefShade();
  private structures: THREE.Group | null = null;
  /** The country round the player, when the map is too large to be here all at once. */
  private squares: Squares | null = null;
  private charts!: Charts;
  private groundCover: GroundCover | null = null;
  private coverSize = '';
  private terrain: Terrain | null = null;
  private trees: Trees | null = null;
  private props: Props | null = null;
  private landscapes!: [Landscape, Landscape, Landscape];
  private readonly wind = new THREE.Vector3();

  private constructor(private readonly material: TerrainMaterial, private readonly treeTexture: THREE.Texture, private quality: WorldQuality) {
    this.charts = new Charts(material, this.sea, this.spray);
    this.scene.add(this.sky.mesh, this.sky.stars.mesh, this.precipitation.mesh, this.lightning.mesh, this.sea.mesh, this.spray.mesh, this.billboards.mesh, this.windsock.object, this.traffic.group, this.scenery.group, this.airflow.mesh, this.beacon.mesh);
  }

  /** Marks a point with a pillar of light, or takes the mark away. */
  mark(p: { x: number; z: number } | null): void { this.beacon.at(p && { x: p.x, y: this.field.top(p.x, p.z), z: p.z }); }

  static async create(anisotropy: number, quality: WorldQuality): Promise<World> {
    const [material, trees] = await Promise.all([createTerrainMaterial(anisotropy), Trees.texture(), loadSurfaces(anisotropy)]);
    return new World(material, trees, quality);
  }

  async generate(spec: WorldSpec): Promise<void> {
    this.squares?.dispose();
    if (this.squares) this.scene.remove(this.squares.group);
    this.squares = null;
    // The page asks for the files first, so the worker finds them here.
    const making = groundwork(spec), { month: _month, ...ground } = spec;
    this.builder.open(ground);
    const { place, landscapes, field, rng } = await making, [near, a, b] = landscapes;
    lookFrom(place?.survey ?? null);
    // Nearly all farmland in these valleys is grass.
    setArable(place ? 0 : 1);
    this.material.uniforms.uArable.value = place ? 0 : 1;
    this.material.uniforms.uBare.value = near.map?.module.bare ?? 1e5;
    this.material.uniforms.uCoast.value.set(place ? 1.5 : 4.6, near.map?.module.knolls ?? 0);
    this.sea.murk = place ? 2.6 : 1;
    this.material.uniforms.uHeath.value = near.map ? near.map.module.birch : 1e5;
    this.landscapes = landscapes;
    this.field = field;
    this.fair = (rng() - 0.5) * 0.7;
    this.weather = new Weather({ windSpeed: 0, thermals: 0, turbulence: 0 }, spec.seed, this.fair, field);
    // The midday sun sits ahead and to one side of take-off.
    const noon = (rng() < 0.5 ? -1 : 1) * (0.75 + rng() * 0.75);
    // At a real place the compass is right.
    this.sky.orient(near.map ? Math.PI - near.map.frame.site.heading * DEG : noon);
    this.clouds.reset(spec.seed);
    this.home = field.height(place?.home.x ?? 0, place?.home.z ?? 0);
    this.valley = near.map?.module.valley ?? this.home;
    this.lowest = 0;

    setPalettes(this.material, [near.palette, a.palette, b.palette]);
    const u = this.material.uniforms;
    const t = field.target, s = field.landform.strip;
    u.uTarget.value.set(t.x, t.z, s ? 14 : t.radius, 1);
    u.uStrip.value.set(s?.x ?? 0, s?.z ?? 0, s?.halfWidth ?? 0, s?.halfLength ?? 0);
    const wx = t.x + (s ? s.halfWidth + 14 : t.radius + 9);
    this.windsock.object.position.set(wx, field.height(wx, t.z), t.z);

    if (this.structures) {
      this.scene.remove(this.structures);
      disposeTree(this.structures);
    }
    this.structures = buildStructures(field.features, (x, z) => field.height(x, z));
    this.scene.add(this.structures);
    const clock = (): number => this.forecast.time;
    const ctx = { field, weather: this.weather, sea: this.sea, month: spec.month, clock, models: await loadBodies() };
    if (field.map?.header.tiles) {
      this.squares = new Squares(ctx, this.scenery.local, spec.seed, {
        ground: (touches) => { this.terrain?.refresh(touches); this.trees?.refresh(touches); this.groundCover?.refresh(touches); this.relief.refresh(); },
        added: (o) => this.shadow.tag(o), patched: (p) => this.builder.patch(p),
        laid: (square, here, pack) => this.builder.lay(square, here, pack),
      });
      this.scene.add(this.squares.group);
      await this.squares.settle(ORIGIN);
      if (field.landform.asFound) { field.target.y = field.top(field.target.x, field.target.z); this.home = field.height(0, 0); this.windsock.object.position.y = field.height(wx, t.z); }
    }
    this.charts.reset(field, this.weather.heading);
    field.waves = (x, z) => this.sea.at(x, z).height;
    await this.traffic.populate(ctx, spec.seed);
    await this.scenery.populate(ctx, spec.seed);
    this.shadow.tag(this.structures, this.traffic.group, this.scenery.group, this.windsock.object);
    this.relief.reset(field, 0, 0, this.sky.sun);
    this.coverSize = '';

    if (!this.terrain) {
      this.terrain = new Terrain(this.material, field, this.builder);
      this.scene.add(this.terrain.group);
    } else this.terrain.reset(field);
    if (!this.props) {
      this.props = new Props(field, near.settlement);
      this.scene.add(this.props.group);
    } else this.props.reset(field, near.settlement);
    if (this.trees?.fits(field)) this.trees.reset(field, this.landscapes);
    this.setQuality(this.quality);
  }

  /** Direction of north in the game's own axes, rad: -Z in made-up country, while a take-off at a real place faces -Z. */
  get north(): number { return -(this.field.map?.frame.site.heading ?? 0) * DEG; }

  /** Start the weather a player has asked for, or pick it up `clock` seconds in. */
  setWeather(plan: WeatherPlan, clock = 0): void {
    this.forecast = new Forecast(plan);
    // The bearing it goes to, in the game's own axes: north is -Z in made-up country, a take-off faces -Z at a real place.
    const to = (plan.windFrom + 180 - (this.field.map?.frame.site.heading ?? 0)) * DEG, was = this.weather.heading.clone();
    this.weather.turn(plan.windFrom < 0 ? this.fair : Math.atan2(Math.sin(to), -Math.cos(to)));
    if (was.distanceToSquared(this.weather.heading) > 1e-4) this.charts.turn(this.weather.heading);
    this.forecast.advance(clock);
    this.weather.storms.clear();
    this.lightning.reset();
    this.weather.soak = 0;
    this.weather.time = (plan.seed % 4096) + clock;
    this.follow(0, ORIGIN);
    this.clouds.clear();
    const { rain, storm } = this.forecast.air;
    atmosphereUniforms.uWeather.value.x = clamp(rain / 2 + storm * 0.4);
  }

  /** Keep the clouds clear of a high start. */
  liftClouds(lowest: number): void { this.lowest = lowest; this.follow(0, ORIGIN); this.clouds.clear(); }

  /** Let everything outside answer to the forecast. */
  private follow(dt: number, focus: THREE.Vector3): void {
    const { forecast: f, weather, sky } = this, { air } = f, u = atmosphereUniforms;
    if (dt > 0) f.advance(dt);
    const base = Math.max(this.home + Math.max(f.base, 170), this.lowest);
    // Heat from the ground makes the thermals; a closed layer takes most of it.
    const heat = f.plan.kind === 'custom' ? 1 : 1.15 * f.heat;
    weather.warmth = 1 - 0.8 * smoothstep(0.45, 1, air.cover);
    weather.apply({ windSpeed: air.wind, thermals: clamp(air.thermals * Math.min(heat, 1)), turbulence: air.gusts }, base);
    weather.storms.update(dt, air.storm, focus, weather.wind);
    sky.follow(f);
    const ground = land(f.day), warm = f.temperature;
    // Air cools 6.5 degrees per kilometre on average; where it passes zero, rain turns to snow.
    u.uRain.value.set(air.rain, this.valley + (warm / 6.5) * 1000, weather.wind.x / 7.5, weather.wind.z / 7.5);
    u.uWeather.value.y = this.valley + ground.snowline;
    u.uWeather.value.w = ground.autumn;
    u.uGreen.value.setRGB(1, 1, 1).lerp(DULL, ground.dull * 0.75).lerp(RUST, ground.autumn * 0.35);
    u.uCloudShadow.value = 0.14 * weather.warmth * smoothstep(0.1, 0.7, weather.settings.thermals);
  }

  /** Temperature at a height, °C. */
  temperature(y: number): number { return this.forecast.temperature - ((y - this.valley) / 1000) * 6.5; }

  /** Direct sun left at a point, 0..1. */
  daylight(p: THREE.Vector3): number { return this.clouds.daylight(p, this.sky.sun, this.weather.cloudBase) * this.relief.at(p); }

  setQuality(q: WorldQuality): void {
    this.quality = q;
    this.clouds.solid = q.solidClouds;
    this.precipitation.setCount(q.drops);
    if (this.terrain) this.terrain.detail = q.terrainDetail;
    this.sea.setDetail(q.sea);
    if (!this.trees || Math.abs(this.trees.range - q.treeRange) > 170 || !this.trees.fits(this.field)) {
      if (this.trees) {
        this.scene.remove(this.trees.mesh);
        this.trees.dispose();
      }
      this.trees = new Trees(this.treeTexture, this.field, this.landscapes, q.treeRange);
      this.scene.add(this.trees.mesh);
    }
    this.material.uniforms.uTreeRange.value = this.trees.range;
    if (this.coverSize !== q.cover.join()) {
      if (this.groundCover) {
        this.scene.remove(this.groundCover.mesh);
        this.groundCover.dispose();
      }
      this.groundCover = new GroundCover(this.field, this.landscapes[0].palette, ...q.cover);
      this.scene.add(this.groundCover.mesh);
      this.coverSize = q.cover.join();
    }
  }

  /** Builds everything near the camera before the first frame. Reports 0..1. */
  async warmUp(camera: THREE.Vector3, progress: (v: number) => void): Promise<void> {
    await this.squares?.settle(camera, (v) => progress(v * 0.5));
    if (this.field.map && Math.max(Math.abs(camera.x), Math.abs(camera.z)) > 2500) this.charts.reset(this.field, this.weather.heading, camera.x, camera.z);
    let most = 1;
    for (let i = 0; i < 400; i++) {
      this.terrain!.update(camera, 24, true);
      this.trees!.update(camera, 10);
      this.props!.update(camera, 5);
      this.groundCover!.update(camera, camera.y - this.field.top(camera.x, camera.z), this.weather.wind, this.material.uniforms.uBlob.value, 6);
      const left = this.terrain!.pending * 4 + this.trees!.pending * 0.35;
      most = Math.max(most, left);
      progress(1 - left / most);
      if (this.terrain!.pending === 0 && this.trees!.pending < 40 && i > 2) break;
      await new Promise((r) => setTimeout(r, 0));
    }
    this.terrain!.update(camera, 1, true);
  }

  /** What there is of one sort, so a trial can leave it out. */
  part(name: string): THREE.Object3D[] {
    const all: (THREE.Object3D | null | undefined)[] = { sea: [this.sea.mesh], terrain: [this.terrain?.group], trees: [this.trees?.mesh, this.groundCover?.mesh], things: [this.props?.group, this.squares?.group, this.traffic.group, this.scenery.group, this.structures], sky: [this.sky.mesh, this.sky.stars.mesh] }[name] ?? [];
    return all.filter((o): o is THREE.Object3D => !!o);
  }

  /** Leaves out what one half of the view does not reach; called just before each is drawn. */
  cull(camera: THREE.Camera): void {
    this.sea.cull(camera);
    // No blade of grass is so far away that the far half shows it.
    if (this.groundCover) this.groundCover.mesh.layers.mask = (camera as THREE.PerspectiveCamera).near >= this.groundCover.range ? 0 : 1;
  }

  /** Shows or hides the airflow arrows. */
  showAirflow(on: boolean, around: THREE.Vector3): void {
    this.airflow.setVisible(on);
    this.airflow.update(around, this.weather, this.field, true);
  }

  /** What a sphere at `p` runs into, if anything. */
  obstacle(p: THREE.Vector3, radius: number): Obstacle | null {
    return this.trees!.hit(p, radius) ? 'tree' : this.props!.hit(p, radius) || this.scenery.hit(p, radius) || this.squares?.hit(p, radius) ? 'building' : null;
  }

  /** Keeps trees from blocking the camera's view of the craft. */
  focus(p: THREE.Vector3, on: boolean): void { this.trees!.craft.value.set(p.x, p.y, p.z, on ? 1 : 0); }

  /** Clouds overhead take the sun out of the haze and darken the light from the sky; rain wets the land. */
  private wet(dt: number, camera: THREE.Vector3): void {
    const u = atmosphereUniforms.uWeather.value, base = this.weather.cloudBase;
    this.rain = this.clouds.rain(camera, base);
    this.snow = smoothstep(2, 0, this.temperature(camera.y));
    this.precipitation.update(dt, camera, this.weather.sample(camera, Math.max(0, camera.y - this.field.top(camera.x, camera.z)), this.wind), this.rain, this.snow, 1 / window.innerHeight);
    const below = this.clouds.rain(this.probe.set(camera.x, this.field.top(camera.x, camera.z), camera.z), base);
    this.weather.soak = clamp(this.weather.soak + dt * (Math.min(this.rain * (1 - this.snow), 4) / 160 - (this.rain < 0.05 ? 1 / 200 : 0)));
    u.x = clamp(u.x + dt * (Math.min(below, 4) / 90 - (below < 0.05 ? 1 / 260 : 0)));
  }
  private readonly probe = new THREE.Vector3();

  private dim(camera: THREE.Vector3): void {
    const u = atmosphereUniforms, { clear } = this.sky, gloom = this.clouds.gloom(camera, this.weather.cloudBase), thick = smoothstep(250, 1500, this.forecast.air.depth);
    u.uHorizon.value.copy(clear.horizon).multiplyScalar(1 - gloom * (0.25 + 0.3 * thick));
    u.uSunGlow.value.copy(clear.glow).lerp(u.uHorizon.value, 0.94 * gloom);
    u.uSkyLight.value.copy(clear.light).multiplyScalar(1 - gloom * (0.05 + 0.4 * thick));
    // Under a layer the light is grey.
    const l = u.uSkyLight.value, mean = (l.r + l.g + l.b) / 3;
    l.lerp(GREY.setScalar(mean), 0.5 * gloom);
    const h = u.uHorizon.value;
    h.lerp(GREY.setRGB(0.95, 1, 1.07).multiplyScalar((h.r + h.g + h.b) / 3), 0.85 * gloom);
    // What gets through has been scattered until no tint of a low sun is left in it.
    const s = u.uSunColor.value.copy(clear.sun);
    s.lerp(GREY.setRGB(0.95, 1, 1.06).multiplyScalar(s.r * 0.3 + s.g * 0.5 + s.b * 0.2), 0.88 * gloom);
    const g = u.uGroundLight.value.copy(clear.ground);
    g.lerp(GREY.setScalar((g.r + g.g + g.b) / 3), 0.6 * gloom);
  }

  /** @param craft position used for the ground shadow. */
  update(dt: number, camera: THREE.Vector3, craft: THREE.Vector3, shadowRadius: number, flying: boolean): void {
    const u = atmosphereUniforms;
    this.follow(flying ? dt : 0, craft);
    u.uTime.value += dt;
    const w = this.weather;
    perf.lap('flight');
    this.terrain!.update(camera, 4);
    perf.lap('terrain');
    this.squares?.update(dt, camera, 2);
    perf.lap('squares');
    this.charts.update(camera, 1.5);
    perf.lap('charts');
    updateGusts(dt, w.wind, w.settings.turbulence + this.forecast.air.storm * 0.6);
    this.trees!.update(camera, 1.6);
    perf.lap('trees');
    this.props!.update(camera, 0.8);
    perf.lap('houses');
    updateInlandWater(this.sky, Math.hypot(w.wind.x, w.wind.z));
    this.sea.update(dt, camera, this.sky, w.wind, this.forecast.air.storm);
    perf.lap('sea');
    this.spray.update(camera, window.innerHeight * Math.min(window.devicePixelRatio || 1, 2));
    this.clouds.update(dt, camera, w, this.forecast.air);
    this.dim(camera);
    this.lightning.update(flying ? dt : 0, w.storms.cells, w.cloudBase, camera, (x, z) => this.field.height(x, z));
    this.billboards.mesh.visible = !this.clouds.active;
    if (this.billboards.mesh.visible) this.billboards.update(dt, camera, w);
    this.wet(dt, camera);
    this.traffic.update(dt, camera);
    this.scenery.update(dt, camera);
    this.relief.update(camera.x, camera.z, this.sky.sun);
    this.airflow.update(craft, w, this.field);
    perf.lap('world');
    this.groundCover!.update(camera, camera.y - this.field.top(camera.x, camera.z), w.wind, this.material.uniforms.uBlob.value, 2.5);
    perf.lap('grass');
    this.windsock.update(w.sample(this.windsock.object.position, 6, this.wind), u.uTime.value);

    // Soft craft shadow, cast along the sun direction.
    const ground = this.field.top(craft.x, craft.z);
    const agl = Math.max(craft.y - ground, 0);
    const sun = this.sky.sun;
    const reach = agl / Math.max(sun.y, 0.25);
    this.material.uniforms.uBlob.value.set(
      craft.x - sun.x * reach, craft.z - sun.z * reach,
      shadowRadius * (1 + agl / 90), 0.6 * smoothstep(420, 0, agl),
    );
    perf.lap('world');
  }
}
