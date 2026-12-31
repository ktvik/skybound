import type * as THREE from 'three';
import { finish, type Slices } from '@/core/slices';
import { lineMask } from './features/mask';
import type { HeightField } from './heightField';
import type { Sea } from './sea';
import { SeaMap } from './sea/seaMap';
import { surveyShore, type Shore } from './shoreMap';
import type { Spray } from './spray';
import type { TerrainMaterial } from './terrainMaterial';

/** Real country gets new charts this far from the middle of the old ones, laid out this far ahead, m. */
const AWAY = 1900, AHEAD = 1300;

/** The pictures of shores, sea and roads that cover some kilometres round the player, and follow along in real country. */
export class Charts {
  private field!: HeightField;
  private windTo = 0;
  private x = 0;
  private z = 0;
  private job: Slices | null = null;
  private lastX = 0;
  private lastZ = 0;
  constructor(private readonly material: TerrainMaterial, private readonly sea: Sea, private readonly spray: Spray) {}

  /** Lays out the charts of a new world at once. */
  reset(field: HeightField, wind: { x: number; z: number }, x = 0, z = 0): void {
    this.field = field;
    this.windTo = Math.atan2(wind.x, wind.z);
    this.job = null;
    this.turned = false;
    this.lastX = x; this.lastZ = z;
    finish(this.draw(x, z, true));
  }

  /** The wind has turned: shelter is worked out anew, a little at a time. */
  turn(wind: { x: number; z: number }): void {
    this.windTo = Math.atan2(wind.x, wind.z);
    this.turned = true;
  }
  private turned = false;

  /** @returns whether there is work under way. */
  update(camera: THREE.Vector3, ms: number): boolean {
    if (!this.job && this.turned) { this.turned = false; this.job = this.draw(this.x, this.z, false, true); }
    if (!this.job && this.field.map && Math.max(Math.abs(camera.x - this.x), Math.abs(camera.z - this.z)) > AWAY) {
      const dx = camera.x - this.lastX, dz = camera.z - this.lastZ, l = Math.hypot(dx, dz), k = l > 200 ? AHEAD / l : 0;
      this.job = this.draw(camera.x + dx * k, camera.z + dz * k, false);
      this.lastX = camera.x; this.lastZ = camera.z;
    }
    if (!this.job) return false;
    const until = performance.now() + ms;
    while (performance.now() < until) if (this.job.next().done) { this.job = null; break; }
    return true;
  }

  private *draw(x: number, z: number, fresh: boolean, turned = false): Slices {
    const { field, windTo } = this, cover = { forest: 0, farm: 0, sand: 0, snowline: 0 }, height = (a: number, b: number): number => field.height(a, b), u = this.material.uniforms;
    this.x = x; this.z = z;
    let shore: Shore | null = null;
    yield* surveyShore(height, (a, b) => { field.surface(a, b, 0.5, 0.05, cover); return cover.sand > 0.35; }, x, z, (s) => { shore = s; });
    const map = new SeaMap(x, z, shore);
    yield* map.survey(height, windTo, fresh || turned ? undefined : this.swellTo);
    this.swellTo = map.swellTo;
    this.sea.chart(map, shore, windTo, fresh);
    this.spray.reset((shore as Shore | null)?.rocks ?? null);
    yield;
    yield* lineMask(field.features, x, z, (t) => {
      u.tLines.value?.dispose();
      u.tLines.value = t;
      u.uLinesAt.value.set(x, z);
    });
  }
  private swellTo = 0;
}
