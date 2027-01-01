import { Vector3 } from 'three';
import { bindings, partsOf, type Overrides } from '@/controls/bindings';
import { crafts } from '@/crafts';
import type { BindingView } from '@/ui/bindingsDialog';
import { device } from '@/controls/device';
import { gamepad } from '@/controls/gamepad';
import { gestures } from '@/ui/gestures';
import { padNav } from '@/ui/padNav';
import { labels } from '@/world/scenery/kinds/labels';
import { clamp } from '@/core/math';
import { randomSeed } from '@/core/random';
import { storage } from '@/core/storage';
import { setLanguage, t } from '@/i18n';
import { GROWN, packs } from '@/maps/common/pack';
import type { PlaceMap } from '@/maps';
import { land, sources } from '@/maps/live';
import { fetchWeather, isFresh, norwegianTime } from '@/weather/live';
import { finderDialog } from '@/ui/finder';
import type { Favourite, Favourites } from './favourites';
import { forgetLink, linkOf } from './link';
import { REACH } from '@/maps/common/country';
import { geographic, grownName, middleOf, NORWAY, placeAt, places, suits } from '@/maps';
import { startAloft } from './aloft';
import { airDialog, bindingsDialog, pauseDialog, resultDialog, settingsDialog, tripDialog } from '@/ui/dialogs';
import { Hud } from '@/ui/hud';
import { mapSource } from '@/ui/map/source';
import { mapView, type MapEvents } from '@/ui/map/view';
import { Menu, type MenuEvents } from '@/ui/menu';
import type { EN, Pivot } from '@/maps/types';
import { World, type WorldQuality } from '@/world/world';
import { FlightAudio } from './audio';
import { perf } from './perf';
import { Trials } from './trials';
import { detail } from '@/cloth/detail';
import { FrameClock } from './frameClock';
import { EDGE, NEAR, planCrossing, planTrip, type Trip } from './travel';
import { WeatherReport } from './weatherReport';
import { CameraRig, type CameraMode } from './cameraRig';
import { Renderer } from './renderer';
import { Session, type SavedFlight, type Waypoint } from './session';
import { addRecord, normaliseSetup, planOf, saveRecords, savePreferences, saveSetup, type FlightSetup, type Preferences, type QualityLevel, type Records } from './settings';

const NOSE = new Vector3();

type Mode = 'menu' | 'flying' | 'paused' | 'result';

const WORLD_QUALITY: Record<QualityLevel, WorldQuality> = {
  low: { drops: 1500, solidClouds: false, terrainDetail: 1.15, sea: 96, treeRange: 900, cover: [8, 110] },
  medium: { drops: 3600, solidClouds: true, terrainDetail: 1.6, sea: 128, treeRange: 1600, cover: [11, 220] },
  high: { drops: 5600, solidClouds: true, terrainDetail: 2.2, sea: 176, treeRange: 2400, cover: [14, 280] },
};

export interface GameData {
  preferences: Preferences;
  setup: FlightSetup;
  records: Record<string, Records>;
  saved: SavedFlight | null;
  favourites: Favourites;
}

/** Choices were once shared by all crafts; give each its copy. */
function perCraft(old: Overrides): Overrides {
  const out: Overrides = {};
  for (const [id, codes] of Object.entries(old)) {
    if (!id.includes('.') || id.includes(':')) out[id] = codes;
    else for (const c of crafts.list) if (c.controls().some(({ def }) => id.startsWith(`${def.id}.`))) out[`${c.id}:${id}`] ??= codes;
  }
  return out;
}

/** Ties everything together: modes, frame loop, persistence and user interface. */
export class Game {
  private mode: Mode = 'menu';
  private readonly rig: CameraRig;
  private readonly audio = new FlightAudio();
  private readonly ui = document.querySelector<HTMLElement>('.ui')!;
  private session!: Session;
  private menu: Menu | null = null;
  private hud: Hud | null = null;
  private dialog: HTMLElement | null = null;
  private worldKey = '';
  private building = false;
  /** Left out of the picture by a trial; see `trials.ts`. */
  private hidden = '';
  private rebuildTimer = 0;
  private wantFly = false;
  private last = 0;
  private readonly clock = new FrameClock();
  private readonly report: WeatherReport;
  private saveClock = 0;
  /** The view is held by hand. */
  private fingers = false;
  /** Testing hook: when true the loop only advances through `advance`. */
  manual = false;
  /** For the tests as well. */
  readonly bindings = { table: bindings, parts: partsOf };

  private constructor(private readonly renderer: Renderer, private readonly world: World, private readonly data: GameData) {
    this.rig = new CameraRig(renderer.camera);
    this.audio.volume = data.preferences.sound;
    device.choice = data.preferences.device;
    bindings.overrides = data.preferences.bindings = perCraft(data.preferences.bindings);
    land.on = data.preferences.stream;
    let known = true;
    sources.watch(() => {
      const { usable } = sources;
      if (usable === known) return;
      known = usable;
      if (this.hud && this.world.field.map?.module.pack.startsWith(GROWN)) this.hud.toast(t(usable ? 'live.back' : 'live.lost'), 5);
    });
    this.report = new WeatherReport(world, this.audio, (text, seconds) => this.hud?.toast(text, seconds));
    this.bindInput();
    renderer.craftScene.onBeforeRender = (_gl, _scene, camera) => world.cull(camera);
    perf.trials = new Trials(['', 'drawing', 'clouds', 'shadow', 'halfpx', 'fullpx', '', 'sea', 'terrain', 'trees', 'things', 'craft', 'sky', ''], (name) => { this.hidden = name; renderer.leave(name); });
    perf.switches.set('cloth', (on) => { detail.on = on; });
    perf.notes.set('cloth', () => `${detail.last}`);
    perf.switches.set('sectors', (on) => { world.sea.whole = !on; });
    perf.switches.set('worker', (on) => { world.builder.muted = !on; });
    perf.notes.set('worker', () => `${world.builder.ready ? 'on' : 'off'}  ${world.builder.made} x ${(world.builder.spent / Math.max(1, world.builder.made)).toFixed(1)} ms`);
  }

  static async start(canvas: HTMLCanvasElement, data: GameData, progress: (v: number) => void): Promise<Game> {
    const renderer = new Renderer(canvas);
    renderer.setQuality(data.preferences.quality);
    labels.on = data.preferences.labels;
    const world = await World.create(renderer.anisotropy, WORLD_QUALITY[data.preferences.quality]);
    const game = new Game(renderer, world, data);
    perf.enable(data.preferences.telemetry, renderer.gl);
    try { await game.build(data.setup, progress); } catch (e) {
      // The maps cannot be read from here: there is always country of the game's own making.
      console.warn(e);
      data.setup = normaliseSetup({ ...data.setup, near: 'random', site: '', aloft: null });
      await game.build(data.setup, progress);
    }
    game.showMenu();
    requestAnimationFrame((n) => { game.last = n; game.loop(n); });
    return game;
  }

  // ---------------------------------------------------------------- building

  /** Worlds with the same key are the same. */
  private keyOf(setup: FlightSetup, pivot?: Pivot): string {
    return JSON.stringify([setup.seed, Session.resolveNear(setup), setup.site, setup.month <= 4 || setup.month >= 12, setup.month >= 5 && setup.month <= 10, setup.horizon, setup.launch, setup.launchOptions, pivot]);
  }

  /** Creates the world (when it changed) and a session for a setup: a fresh one, or a flight to go on with. One that is moving is put together when the ground is there. */
  private async build(setup: FlightSetup, progress: (v: number) => void, flight?: SavedFlight | Trip): Promise<void> {
    this.building = true;
    try {
      const { world, data } = this;
      world.assist = data.preferences.assist;
      flight ??= startAloft(setup);
      const near = Session.resolveNear(setup), key = this.keyOf(setup, flight?.pivot);
      const fresh = key !== this.worldKey;
      if (fresh) {
        await world.generate({
          seed: setup.seed, near, site: setup.site, launch: setup.launch, month: setup.month, horizon: setup.horizon,
          launchOptions: { ...setup.launchOptions }, pivot: flight?.pivot && { e: flight.pivot.e, n: flight.pivot.n, ...(flight.pivot.middle && { middle: flight.pivot.middle }) },
        });
        this.worldKey = key;
      }
      world.setWeather(planOf(setup), flight && 'clock' in flight ? flight.clock : 0);
      const saved = flight && 'make' in flight ? flight.make(world.field, world.weather) : flight;
      if (saved?.clock && saved !== flight) world.setWeather(planOf(setup), saved.clock);
      const old = this.session as Session | undefined;
      const next = await Session.create(setup, world, this.renderer.craftScene, saved);
      old?.dispose();
      this.session = next;
      world.mark(next.waypoint);
      if (fresh || saved) await world.warmUp(next.craft.body.position, progress);
      this.rig.cut();
      progress(1);
    } finally {
      this.building = false;
    }
  }

  private scheduleBuild(setup: FlightSetup): void {
    this.data.setup = setup;
    void saveSetup(setup);
    clearTimeout(this.rebuildTimer);
    this.menu?.progress(0.02);
    const run = async (): Promise<void> => {
      if (this.building) { this.rebuildTimer = window.setTimeout(run, 80); return; }
      try {
        await this.build(this.data.setup, (v) => this.menu?.progress(Math.min(v, 0.98)));
      } catch (e) {
        // Most likely the map of a real place could not be fetched.
        console.warn(e);
        this.menu?.warn(t('error.place'));
        this.rebuildTimer = 0;
        this.wantFly = false;
        return;
      }
      this.rebuildTimer = 0;
      this.menu?.progress(1);
      if (this.wantFly) this.fly();
    };
    this.rebuildTimer = window.setTimeout(run, 260);
  }

  // ------------------------------------------------------------------- modes

  private swap(...nodes: (HTMLElement | null)[]): void { this.ui.replaceChildren(...nodes.filter((n): n is HTMLElement => !!n)); }

  private closeDialog(): void { this.dialog?.remove(); this.dialog = null; }
  private openDialog(el: HTMLElement): void {
    this.closeDialog();
    this.dialog = el;
    this.ui.append(el);
    el.querySelector<HTMLElement>('.primary, .round')?.focus({ preventScroll: true });
  }

  showMenu(): void {
    this.mode = 'menu';
    this.wantFly = false;
    this.rig.present();
    this.hud = null;
    this.closeDialog();
    this.menu = new Menu(this.data.setup, {
      change: (s) => { forgetLink(); this.scheduleBuild(s); },
      fly: () => this.fly(),
      resume: () => void this.resumeSaved(),
      settings: () => this.openSettings(),
      place: (chosen) => void this.choosePlace(chosen),
      find: (chosen) => this.openFinder(chosen),
      camera: (camera) => this.applyPreferences({ ...this.data.preferences, camera }),
    }, { canResume: !!this.data.saved, records: this.data.records, camera: () => this.data.preferences.camera });
    this.swap(this.menu.element);
    this.menu.progress(1);
    this.showAirflow();
  }

  /** One line of bad news in the menu. */
  warn(text: string): void { this.menu?.warn(text); }

  /** Start flying as soon as the chosen world is ready. */
  private fly(): void {
    this.audio.unlock();
    if (this.building || this.rebuildTimer) { this.wantFly = true; return; }
    this.data.saved = null;
    void storage.remove('flight');
    this.enterFlight();
  }

  private enterFlight(): void {
    this.mode = 'flying';
    this.wantFly = false;
    this.menu = null;
    this.closeDialog();
    this.rig.choose(this.data.preferences.camera);
    this.hud = this.createHud();
    this.hud.bind(this.session);
    this.swap(this.hud.element);
    this.showAirflow();
  }

  /** Arrows belong to the flight, not to the menu backdrop. */
  private showAirflow(): void {
    this.world.showAirflow(this.data.preferences.airflow && !this.menu, this.session.craft.body.position);
  }

  private createHud(): Hud {
    return new Hud({ camera: () => this.rig.mode, choose: (mode) => this.setCamera(mode), recentre: () => { const { turned } = this.rig; this.rig.recentre(); return turned; }, pause: () => this.pause(), map: () => this.openMap(), airflow: () => this.toggleAirflow(), mode: () => this.toggleMode() }, this.data.preferences.airflow);
  }

  /** The choice is kept for the next flight. */
  private setCamera(camera: CameraMode): void {
    this.rig.choose(camera);
    // A pass is over in a moment and nothing to start the next flight with.
    if (camera !== 'flyby') this.applyPreferences({ ...this.data.preferences, camera });
    this.hud?.toast(t(`camera.${camera}.hint`));
  }

  /** Assisted or free control; kept for the next flight. */
  private toggleMode(): boolean {
    this.applyPreferences({ ...this.data.preferences, assist: !this.data.preferences.assist });
    return !this.data.preferences.assist;
  }

  private toggleAirflow(): boolean {
    const p = { ...this.data.preferences, airflow: !this.data.preferences.airflow };
    this.applyPreferences(p);
    return p.airflow;
  }

  private async resumeSaved(): Promise<void> {
    const saved = this.data.saved;
    if (!saved || this.building) return;
    this.audio.unlock();
    const setup = normaliseSetup(saved.setup);
    this.data.setup = setup;
    this.menu?.progress(0.02);
    await this.build(setup, (v) => this.menu?.progress(Math.min(v, 0.98)), saved);
    this.enterFlight();
    this.pause();
  }

  private pause(): void {
    if (this.mode !== 'flying') return;
    this.mode = 'paused';
    this.session.controls.releaseKeys();
    this.persistFlight();
    const c = this.session.kind;
    this.openDialog(pauseDialog({
      resume: () => { this.closeDialog(); this.mode = 'flying'; },
      restart: () => void this.restart(this.data.setup),
      settings: () => this.openSettings(),
      menu: () => void this.toMenu(),
      air: () => this.openAir(),
      link: this.world.field.map ? () => this.linkHere() : null,
    }, [t(`craft.${c}.about`), t('help.lift'), t('help.drag'), t('help.keys')]));
  }

  /** The address of a flight that begins where this one is now, at the time it is there. */
  private linkHere(): string | null {
    const { session, world } = this, { map } = world.field, p = session.craft.body.position, { forecast: f } = world, minutes = Math.round(f.hour * 60), date = new Date(Date.UTC(2025, f.plan.month - 1, f.plan.day, 0, minutes));
    if (!map) return null;
    const { survey } = map.module, spot = placeAt(survey.e + map.frame.east(p.x, p.z), survey.n + map.frame.north(p.x, p.z), map.module.pack);
    return linkOf(normaliseSetup({ ...session.setup, near: spot.near, site: spot.site, aloft: { agl: session.agl, at: { ...spot.at, name: '' } }, month: date.getUTCMonth() + 1, day: date.getUTCDate(), hour: (minutes % 1440) / 60, weather: f.kind }));
  }

  /** Other weather or another time of day for the flight under way. The world behind the dialog follows at once. */
  private openAir(): void {
    const { session, world } = this, { forecast: f } = world, { plan } = f, minutes = Math.round(f.hour * 60), date = new Date(Date.UTC(2025, plan.month - 1, plan.day, 0, minutes));
    // Shown as it is now, not as it was at take-off.
    let now: FlightSetup = normaliseSetup({ ...session.setup, month: date.getUTCMonth() + 1, day: date.getUTCDate(), hour: (minutes % 1440) / 60, weather: f.kind }), changed = false;
    const show = (): void => this.openDialog(airDialog(now, (patch) => {
      now = normaliseSetup({ ...now, ...patch });
      changed = true;
      session.setup = this.data.setup = now;
      world.setWeather(planOf(now));
      const top = this.dialog?.querySelector('.card')?.scrollTop ?? 0;
      show();
      this.dialog!.querySelector('.card')!.scrollTop = top;
    }, () => void done()));
    const done = async (): Promise<void> => {
      this.closeDialog();
      if (changed) { void saveSetup(now); this.persistFlight(); }
      const saved = session.save();
      // Snow on the ground and people on skis belong to the season, so the country is made again. On the ground that waits for the next flight.
      if (changed && saved && this.keyOf(now, session.pivot) !== this.worldKey && !this.building) {
        const notice = tripDialog(t('pause.season'));
        this.openDialog(notice.element);
        try { await this.build(now, (v) => notice.progress(v), saved); } catch (e) { console.warn(e); }
        this.enterFlight();
      }
      this.mode = 'flying';
      this.pause();
    };
    show();
  }

  /** Where to fly: looked up by postcode or name, a favourite, or a point on the map. */
  private openFinder(chosen: (where: Partial<FlightSetup>) => void): void {
    const craft = crafts.get(this.data.setup.craft), inAir = (at: { e: number; n: number; name: string } | null): FlightSetup['aloft'] => ({ agl: this.data.setup.aloft?.agl ?? craft.cruise.agl, at });
    this.openDialog(finderDialog(this.data.favourites, {
      close: () => this.closeDialog(),
      map: () => { this.closeDialog(); void this.choosePlace(({ at, ...where }) => chosen({ ...where, aloft: inAir(at) })); },
      choose: (f) => {
        this.closeDialog();
        if (f.place) { chosen({ near: f.place, site: '', aloft: suits(f.place, craft.launches) ? null : inAir(null) }); return; }
        const spot = placeAt(f.e, f.n);
        chosen({ near: spot.near, site: spot.site, aloft: inAir({ ...spot.at, name: f.name }) });
      },
    }));
  }

  /** Live weather is asked for where the flight is, and again when it has grown old. */
  private async freshen(): Promise<void> {
    const { setup } = this.menu ? this.data : this.session, { map } = this.world.field;
    if (setup.weather !== 'live' || this.asking || performance.now() < this.askAgain) return;
    const p = this.session.craft.body.position, { survey } = map?.module ?? {}, { lat, lon } = map && survey ? geographic(survey.e + map.frame.east(p.x, p.z), survey.n + map.frame.north(p.x, p.z)) : { lat: 60.63, lon: 6.42 };
    if (isFresh(setup.live, lat, lon)) return;
    this.asking = true;
    try {
      const live = await fetchWeather(lat, lon), now = this.menu ? this.data.setup : this.session.setup;
      if (now.weather !== 'live' || this.building) return;
      const next = { ...now, live, ...norwegianTime() };
      this.data.setup = next;
      if (!this.menu) this.session.setup = next;
      void saveSetup(next);
      this.world.setWeather(planOf(next));
      this.menu?.refresh(next);
    } catch (e) { console.info('No live weather:', e); this.askAgain = performance.now() + 60000; } finally { this.asking = false; }
  }
  private asking = false;
  private askAgain = 0;

  /** Opened from the menu, to point out where a flight is to begin in the air. */
  private async choosePlace(chosen: Parameters<MenuEvents['place']>[0]): Promise<void> {
    while (this.building || this.rebuildTimer) await new Promise((r) => setTimeout(r, 60));
    if (this.mode !== 'menu') return;
    const { world, session } = this, p = session.craft.body.position;
    this.openDialog(mapView(mapSource(world, this.worldKey), {
      craft: { x: p.x, y: p.y, z: p.z, course: session.craft.body.heading }, target: world.field.target, waypoint: null, units: this.data.preferences.units, poi: this.data.preferences.poi, grounded: null,
    }, {
      close: () => this.closeDialog(), waypoint: () => undefined, travel: () => undefined, ...this.keeping(),
      poi: (poi) => this.applyPreferences({ ...this.data.preferences, poi }),
      begin: (at) => {
        this.closeDialog();
        const { near, site } = this.data.setup, survey = world.field.map?.module.survey;
        if (!survey) { chosen({ near, site, at }); return; }
        const spot = placeAt(at.e + survey.e, at.n + survey.n, world.field.map!.module.pack);
        chosen({ near: spot.near, site: spot.site, at: { ...spot.at, name: at.name } });
      },
    }));
  }

  // --------------------------------------------------------------------- map

  /** Lets places be kept as favourites from the map, where the map is of Norway. */
  private keeping(): Partial<Pick<MapEvents, 'keep' | 'kept'>> {
    const survey = this.world.field.map?.module.survey;
    if (!survey) return {};
    const of = (p: { e: number; n: number; name: string }): Favourite => ({ name: p.name || t('map.point'), e: p.e + survey.e, n: p.n + survey.n });
    return { keep: (p) => this.data.favourites.toggle(of(p)), kept: (p) => this.data.favourites.has(of(p)) };
  }

  private openMap(): void {
    if (this.mode !== 'flying' || this.building) return;
    this.mode = 'paused';
    const { session, world } = this, { body } = session.craft, source = mapSource(world, this.worldKey);
    session.controls.releaseKeys();
    this.persistFlight();
    const ahead = NOSE.set(0, 0, -1).applyQuaternion(body.quaternion), back = (): void => { this.closeDialog(); this.mode = 'flying'; };
    this.openDialog(mapView(source, {
      craft: { x: body.position.x, y: body.position.y, z: body.position.z, course: Math.atan2(ahead.x, -ahead.z) },
      target: world.field.target, waypoint: session.waypoint, units: this.data.preferences.units, poi: this.data.preferences.poi, grounded: session.save() && !session.craft.grounded ? null : 'map.takeOff',
    }, {
      close: back, ...this.keeping(),
      poi: (poi) => this.applyPreferences({ ...this.data.preferences, poi }),
      waypoint: (w) => { session.waypoint = w; world.mark(w); back(); this.persistFlight(); if (w) this.hud?.toast(t('map.setTo'), 3); },
      travel: (to) => void this.travel(to, source.real ? { e: source.e(to.x, to.z), n: source.n(to.x, to.z) } : null),
    }));
  }

  /** Puts the flight down in the air over another point, as high above the ground as it was. */
  private async travel(to: Waypoint, goal: EN | null): Promise<void> {
    const { session } = this, saved = session.save();
    if (!saved || this.building) return;
    const notice = tripDialog(to.name ? t('map.going', { name: to.name }) : t('map.goingPoint'));
    this.openDialog(notice.element);
    try {
      const trip = this.crossing(saved, to, session.agl) ?? planTrip(saved, to, goal, session.agl);
      await this.build(trip.setup ?? session.setup, (v) => notice.progress(v), trip);
      this.data.setup = this.session.setup;
    } catch (e) {
      console.warn(e);
      this.closeDialog();
      this.mode = 'flying';
      this.hud?.toast(t('map.failed'), 5);
      return;
    }
    this.enterFlight();
    this.persistFlight();
    this.hud?.toast(to.name ? t('map.there', { name: to.name }) : t('map.therePoint'), 4);
  }

  /** The way over to another map, or null when the point lies on the one we are on. */
  private crossing(saved: SavedFlight, to: Waypoint, agl: number | null): Trip | null {
    const { map } = this.world.field, { setup } = this.session;
    if (!map) return null;
    const { survey, pack } = map.module, e = map.frame.east(to.x, to.z), n = map.frame.north(to.x, to.z), spot = placeAt(e + survey.e, n + survey.n, pack), same = spot.near === NORWAY ? pack.startsWith(GROWN) && Math.max(Math.abs(e), Math.abs(n)) < REACH - EDGE - 2000 : places.get(spot.near).pack === pack;
    if (same && !(spot.near === NORWAY && agl !== null && Math.hypot(to.x, to.z) > NEAR)) return null;
    const next = normaliseSetup({ ...setup, near: spot.near, site: spot.site, aloft: { agl: Math.max(150, agl ?? this.session.agl), at: { ...spot.at, name: to.name } } });
    const trip = planCrossing(saved, next, map, to, agl), m = this.ahead;
    // Country that was grown on the way here does, if its middle is near enough.
    if (m && spot.near === NORWAY && Math.max(Math.abs(m.e - spot.at.e), Math.abs(m.n - spot.at.n)) < 8000) trip.pivot!.middle = m;
    return { ...trip, setup: next };
  }

  /** Flies on into the next map when the one below runs out, or when a detailed one begins. */
  private async cross(): Promise<void> {
    const { session, world } = this, { map } = world.field;
    if (!map || this.building || session.result) return;
    const p = session.craft.body.position, out = Math.max(Math.abs(map.frame.east(p.x, p.z)), Math.abs(map.frame.north(p.x, p.z))), grown = map.module.pack.startsWith(GROWN);
    if (grown && out > REACH - EDGE - 7000) this.growAhead(map, p);
    if (!grown && out < map.reach + 1200) return;
    const plan = (): Trip | null => { const saved = session.save(); return saved && this.crossing(saved, { x: p.x, z: p.z, name: '' }, null); };
    let trip = plan();
    if (!trip || this.readying) return;
    // One flies on meanwhile; the flight only stops when the next map is at hand, and not at all if it cannot be had.
    this.readying = true;
    try {
      const { near } = trip.setup!;
      if (near === NORWAY) { const m = trip.pivot!.middle ?? middleOf(trip.pivot!); this.ahead = m; await packs.prepare(grownName(m)); } else await packs.load(places.get(near).pack);
    } catch (e) { console.warn(e); this.ahead = null; this.nextLook = 30; return; } finally { this.readying = false; }
    if (this.session !== session || session.result || this.building || this.mode !== 'flying' || world.field.map !== map || !(trip = plan())) return;
    this.mode = 'paused';
    session.controls.releaseKeys();
    const notice = tripDialog(t('map.next.country'));
    this.openDialog(notice.element);
    try { await this.build(trip.setup!, (v) => notice.progress(v), trip); this.data.setup = this.session.setup; } catch (e) {
      // Without a connection the coarse surroundings have to do for a while.
      console.warn(e);
      this.nextLook = 60;
    }
    this.enterFlight();
    this.persistFlight();
  }
  /** Some minutes before the country below runs out, the next piece of it is grown in the background, round where we will be by then. */
  private growAhead(map: PlaceMap, p: { x: number; z: number }): void {
    const { velocity: v } = this.session.craft.body, e = map.frame.east(p.x, p.z), n = map.frame.north(p.x, p.z), de = map.frame.east(p.x + v.x, p.z + v.z) - e, dn = map.frame.north(p.x + v.x, p.z + v.z) - n, edge = REACH - EDGE - 2000;
    // Seconds until one of the edges is reached.
    const until = Math.min(...([[e, de], [n, dn]] as const).map(([a, d]) => (Math.abs(d) < 0.5 ? Infinity : Math.max(0, (edge * Math.sign(d) - a) / d))));
    if (until > 420) return;
    const { survey } = map.module, at = middleOf({ e: survey.e + e + de * until, n: survey.n + n + dn * until });
    if (this.ahead && Math.max(Math.abs(this.ahead.e - at.e), Math.abs(this.ahead.n - at.n)) < 6000) return;
    this.ahead = at;
    void packs.prepare(grownName(at)).catch((x: unknown) => { console.info('Nothing grown ahead:', x); this.ahead = null; });
  }
  private ahead: EN | null = null;
  private readying = false;
  private nextLook = 2;
  private nextAsk = 0;

  private async restart(wanted: FlightSetup): Promise<void> {
    if (this.building) return;
    const setup = normaliseSetup(wanted);
    this.data.setup = setup;
    void saveSetup(setup);
    this.data.saved = null;
    void storage.remove('flight');
    this.closeDialog();
    this.mode = 'paused';
    await this.build(setup, () => undefined);
    this.enterFlight();
  }

  private async toMenu(): Promise<void> {
    if (this.building) return;
    this.persistFlight();
    await this.build(this.data.setup, () => undefined);
    this.showMenu();
  }

  private openSettings(): void {
    const back = this.mode;
    const show = (): void => this.openDialog(settingsDialog(this.data.preferences, (p) => {
      const languageChanged = p.language !== this.data.preferences.language;
      this.applyPreferences(p);
      if (languageChanged) this.relabel();
      const top = this.dialog?.querySelector('.card')?.scrollTop ?? 0;
      show();
      this.dialog!.querySelector('.card')!.scrollTop = top;
    }, () => {
      this.closeDialog();
      if (back === 'paused') { this.mode = 'flying'; this.pause(); }
    }, () => this.openBindings(show)));
    show();
  }

  /** Which key and which button does what, for the craft in use. */
  private openBindings(back: () => void): void {
    let view: BindingView = { craft: this.session.kind, all: !this.data.preferences.assist };
    const show = (): void => {
      const top = this.dialog?.querySelector('.binds') ? this.dialog.querySelector('.card')!.scrollTop : 0;
      this.openDialog(bindingsDialog(view, (v) => { view = v; show(); }, (own) => { this.applyPreferences({ ...this.data.preferences, bindings: own }); show(); }, back));
      this.dialog!.querySelector('.card')!.scrollTop = top;
    };
    show();
  }

  /** Rebuild visible texts after a language change. */
  private relabel(): void {
    if (this.mode === 'menu') this.showMenu();
    else if (this.hud) {
      this.hud = this.createHud();
      this.hud.bind(this.session);
      this.swap(this.hud.element);
    }
  }

  private applyPreferences(p: Preferences): void {
    const old = this.data.preferences;
    this.data.preferences = p;
    device.choice = p.device;
    bindings.overrides = p.bindings;
    void savePreferences(p);
    setLanguage(p.language);
    this.audio.volume = p.sound;
    this.world.assist = p.assist;
    labels.on = p.labels;
    land.on = p.stream;
    perf.enable(p.telemetry, this.renderer.gl);
    this.session.setAssist(p.assist);
    if (old.airflow !== p.airflow) this.showAirflow();
    if (old.quality !== p.quality) {
      this.renderer.setQuality(p.quality);
      this.world.setQuality(WORLD_QUALITY[p.quality]);
    }
  }

  private finish(): void {
    const r = this.session.result!;
    this.mode = 'result';
    this.data.saved = null;
    void storage.remove('flight');
    const best = addRecord(this.data.records, this.session.kind, r);
    void saveRecords(this.data.records);
    this.openDialog(resultDialog(r, this.data.preferences.units, best, {
      again: () => void this.restart(this.data.setup),
      world: () => void this.restart({ ...this.data.setup, seed: randomSeed() }),
      menu: () => void this.toMenu(),
    }));
  }

  private persistFlight(): void {
    const s = this.session.save();
    if (!s) return;
    this.data.saved = s;
    void storage.save('flight', s);
  }

  // ------------------------------------------------------------------- input

  private bindInput(): void {
    const canvas = this.renderer.gl.domElement;
    gestures(canvas, {
      drag: (dx, dy) => this.rig.drag(dx, dy),
      zoom: (factor) => this.rig.pinch(1 / factor),
      hold: (down) => { this.rig.held = this.fingers = down; },
    });
    gamepad.onEdge = (code, down) => {
      if (this.mode === 'flying') this.input(code, down);
      else if (down) padNav(this.ui, code);
    };
    gamepad.onChange = (connected) => {
      device.padChanged(connected);
      if (!connected) this.pause();
    };
    const key = (down: boolean) => (e: KeyboardEvent): void => {
      if (this.mode !== 'flying') return;
      if (!e.ctrlKey && !e.metaKey && this.input(e.code, down, e.repeat)) { e.preventDefault(); if (down) device.used('keyboard'); }
    };
    window.addEventListener('pointerdown', (e) => { if (e.pointerType === 'touch') device.used('touch'); }, true);
    window.addEventListener('keydown', key(true));
    window.addEventListener('keyup', key(false));
    window.addEventListener('blur', () => this.session?.controls.releaseKeys());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) { this.pause(); this.audio.suspend(); } else this.audio.unlockIfStarted();
    });
    window.addEventListener('pagehide', () => { if (this.mode === 'flying') this.persistFlight(); });
  }

  /** One input from a keyboard or a gamepad while flying. Returns whether it meant anything. */
  private input(code: string, down: boolean, repeat = false): boolean {
    const action = bindings.find(code);
    if (!action) return this.session.controls.key(code, down);
    if (repeat) return true;
    if (action === 'action') this.hud?.act(down);
    else if (down) {
      if (action === 'camera') { if (this.rig.turned) this.rig.recentre(); else this.setCamera(this.rig.next()); }
      else if (action === 'airflow') this.hud?.toggleAirflow();
      else if (action === 'mode') this.hud?.toggleMode();
      else if (action === 'map') this.openMap();
      else this.pause();
    }
    return true;
  }

  /** The right stick looks around, unless the craft needs it. */
  private gaze(dt: number): void {
    const at = (axis: number): number => (this.session.controls.uses(`Axis${axis}+`) ? 0 : gamepad.value(`Axis${axis}+`) - gamepad.value(`Axis${axis}-`));
    const x = at(2), y = at(3);
    if (x || y) this.rig.drag(-x * dt * 420, -y * dt * 300);
    this.rig.held = this.fingers || !!(x || y);
  }

  // -------------------------------------------------------------------- loop

  private loop(now: number): void {
    requestAnimationFrame((n) => this.loop(n));
    if (this.manual) return;
    const raw = (now - this.last) / 1000;
    this.last = now;
    if (this.mode === 'flying' && !this.building) this.renderer.adapt(raw);
    perf.frame();
    this.advance(this.clock.next(Math.min(raw, 0.05)));
    perf.done(this.mode === 'flying' && !this.building && raw < 1 ? raw * 1000 : 0, this.renderer.gl);
  }

  /** One frame. */
  advance(dt: number, draw = true): void {
    const { session, world, rig, renderer } = this;
    if (this.building) return; // keep the previous frame on screen while generating
    gamepad.poll();
    if (gamepad.connected && this.mode === 'flying') this.gaze(dt);
    const flying = this.mode === 'flying' || this.mode === 'result';
    if (flying) session.update(dt);
    if (flying && (this.nextLook -= dt) < 0) { this.nextLook = 2; void this.cross(); }
    if ((flying || this.mode === 'menu') && !this.building && (this.nextAsk -= dt) < 0) { this.nextAsk = 1; void this.freshen(); }
    const portrait = window.innerWidth < window.innerHeight;
    const cover = this.menu ? this.menu.coverage : this.hud ? this.hud.coverage * (portrait ? 0.75 : 0.45) : 0;
    // Looking out of a helmet the picture stays nearer the middle, so its brow and chin both show.
    rig.lift = cover * (rig.mode === 'pilot' && !rig.showcase && session.craft.helmeted ? 0.35 : 1);
    rig.update(dt, session.craft, world.field);
    session.craft.look(rig.gaze);
    detail.frame(renderer.camera.position);
    renderer.closeUp = rig.gaze !== null;
    renderer.helmet = session.craft.helmeted;
    renderer.cover(session.size);
    this.hud?.update(dt, renderer.camera, world, this.data.preferences);
    const { body } = session.craft;
    this.audio.update(dt, this.mode === 'flying', body.airspeed, session.craft.engine, session.vario, !session.craft.attached && !session.craft.grounded, session.roar);
    if (this.mode === 'flying') {
      this.saveClock += dt;
      if (this.saveClock > 4) { this.saveClock = 0; this.persistFlight(); }
      const w = session.waypoint, p = body.position;
      if (w && Math.hypot(w.x - p.x, w.z - p.z) < 120) { session.waypoint = null; world.mark(null); this.hud?.toast(w.name ? `${t('map.reached')}: ${w.name}` : t('map.reached'), 4); }
      if (session.result) this.finish();
    }
    if (!draw) return;
    world.focus(session.craft.object.position, rig.mode !== 'pilot' || rig.showcase);
    world.update(this.mode === 'paused' ? 0 : dt, renderer.camera.position, session.craft.object.position, session.craft.size * 0.45, this.mode === 'flying');
    this.report.update(dt, this.mode === 'flying' ? session.stats.time : null);
    renderer.visor.time = (renderer.visor.time + dt) % 3600;
    renderer.visor.rain += (clamp(world.rain / 7) * (1 - world.snow * 0.6) - renderer.visor.rain) * Math.min(1, dt * 0.6);
    renderer.visor.speed = clamp(body.airspeed / 25, 0.1, 2);
    renderer.craftSize = session.craft.size * 0.4;
    renderer.daylight = world.daylight(session.craft.object.position);
    renderer.clouds = world.clouds.active;
    renderer.cloudEpoch = world.clouds.epoch;
    // While another map is fetched there is nothing to see, and it comes sooner this way.
    if (this.building && this.mode === 'paused') return;
    const gone = this.hidden === 'craft' ? [session.craft.object] : world.part(this.hidden), out = gone.filter((o) => o.visible);
    for (const o of out) o.visible = false;
    renderer.render(world.sky, world.scene, session.craft.object.position, { map: world.shadow, ground: world.field.top(renderer.camera.position.x, renderer.camera.position.z) });
    for (const o of out) o.visible = true;
    perf.lap('draw');
  }

  /** Read-only view used by the automated smoke test. */
  get inspect(): { mode: Mode; session: Session; building: boolean; renderer: Renderer; world: World; rig: CameraRig } {
    return { mode: this.mode, session: this.session, building: this.building || !!this.rebuildTimer, renderer: this.renderer, world: this.world, rig: this.rig };
  }
}
