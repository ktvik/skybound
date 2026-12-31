import * as THREE from 'three';
import { clamp, lerp, smoothstep } from '@/core/math';
import { mulberry32, range } from '@/core/random';
import type { Thermal, Weather } from '@/flight/weather';
import type { Air } from '@/weather/types';
import type { Storm } from '@/weather/storms';
import { atmosphereUniforms } from '../shaders/atmosphere';
import { tilePerlin } from './tileNoise';

const N = 256;
/** Side of the pattern the layer repeats, m. */
const LAYER = 14000;
/** Values converted per frame when a map is finished. */
const CONVERT = 32768;
/** Heaps shrink to nothing over this span at the end of the coarse map, m from the camera. */
const LAST = 23000, FIRST_GONE = 18500;
/** The lowest sun that still casts shadows of full length; what is left of its light below that hardly shows. */
export const LOW_SUN = 0.06;

/** Share of the full thickness a layer has where its pattern reads `m`, at `cover` 0..1.45. Also in GLSL. */
const layer = (m: number, cover: number): number => clamp((m - (1 - cover)) / 0.45) ** 0.7 * (0.55 + 0.45 * m);

/** One map of heaps around the camera. It is remade a little every frame, so they can grow and dissolve. */
class HeapMap {
  readonly texture: THREE.DataTexture;
  readonly origin = new THREE.Vector2();
  /** Height of the tallest cloud, m. Negative while there is no map yet. */
  tall = -1;
  /** Billowing, km: height of the cloud, and of the clear air under an anvil. */
  private front: Float32Array;
  private back: Float32Array;
  private readonly half: Uint16Array<ArrayBuffer>;
  private readonly next = new THREE.Vector2();
  private readonly eye = new THREE.Vector2();
  private job: { thermals: Thermal[]; storms: Storm[]; next: number; row: number } | null = null;
  private growing = 1;

  /** @param n cells per side. @param side m. @param pace thermals or storms drawn per frame. */
  constructor(private readonly n: number, readonly side: number, private readonly pace: number) {
    this.front = new Float32Array(n * n * 2);
    this.back = new Float32Array(n * n * 2);
    this.half = new Uint16Array(n * n * 2);
    this.texture = new THREE.DataTexture(this.half, n, n, THREE.RGFormat, THREE.HalfFloatType);
    this.texture.magFilter = this.texture.minFilter = THREE.LinearFilter;
  }

  /** Have the next update make the whole map at once. */
  clear(): void { this.job = null; this.tall = -1; }

  update(camera: THREE.Vector3, weather: Weather, thermals: boolean): void {
    const fresh = this.tall < 0;
    do { this.work(camera, weather, thermals); } while (fresh && this.job);
  }

  /** One slice of the next map; shows it when it is done. */
  private work(camera: THREE.Vector3, weather: Weather, thermals: boolean): void {
    const { job, n } = this, cell = this.side / n;
    if (!job) {
      this.back.fill(0);
      this.eye.set(camera.x, camera.z);
      this.next.set(Math.round(camera.x / cell) * cell - this.side / 2, Math.round(camera.z / cell) * cell - this.side / 2);
      this.growing = 1;
      this.job = { thermals: thermals ? weather.thermalsNear(camera.x, camera.z, 2000, this.side / 2) : [], storms: weather.storms.cells.map((s) => ({ ...s })), next: 0, row: 0 };
      return;
    }
    const all = job.thermals.length + job.storms.length;
    if (job.next < all) {
      for (let k = 0; k < this.pace && job.next < all; k++, job.next++) {
        const t = job.thermals[job.next];
        if (t) this.heap(t, weather); else this.tower(job.storms[job.next - job.thermals.length]!, weather);
      }
      return;
    }
    const rows = CONVERT / (n * 2);
    for (let i = job.row * n * 2, end = Math.min(n, job.row + rows) * n * 2; i < end; i++) this.half[i] = THREE.DataUtils.toHalfFloat(this.back[i]!);
    job.row += rows;
    if (job.row < n) return;
    [this.front, this.back] = [this.back, this.front];
    this.origin.copy(this.next);
    this.tall = this.growing;
    this.texture.needsUpdate = true;
    this.job = null;
  }

  /** Height of the cloud and of the clear air under it at a spot, m; null outside the map. */
  at(x: number, z: number): [number, number] | null {
    const { n, front } = this, u = ((x - this.origin.x) * n) / this.side - 0.5, v = ((z - this.origin.y) * n) / this.side - 0.5, i = Math.floor(u), j = Math.floor(v);
    if (i < 0 || j < 0 || i >= n - 1 || j >= n - 1) return null;
    const k = (j * n + i) * 2, mix = (c: number): number => 1000 * lerp(lerp(front[k + c]!, front[k + 2 + c]!, u - i), lerp(front[k + n * 2 + c]!, front[k + n * 2 + 2 + c]!, u - i), v - j);
    return [mix(0), mix(1)];
  }

  private dome(x: number, z: number, radius: number, top: number, flat = 1): void {
    const { n: N, back } = this, cell = this.side / N, px = (x - this.next.x) / cell - 0.5, pz = (z - this.next.y) / cell - 0.5, r = radius / cell;
    this.growing = Math.max(this.growing, top);
    for (let j = Math.max(1, Math.ceil(pz - r)); j <= Math.min(N - 2, pz + r); j++) for (let k = Math.max(1, Math.ceil(px - r)); k <= Math.min(N - 2, px + r); k++) {
      const d = ((k - px) ** 2 + (j - pz) ** 2) / (r * r), i = (j * N + k) * 2;
      if (d < 1) back[i] = Math.max(back[i]!, (top / 1000) * Math.min(1, Math.sqrt(1 - d) * flat));
    }
  }

  /** Cumulus on top of a thermal: overlapping domes that swell and sink with its strength. */
  private heap(t: Thermal, weather: Weather): void {
    const grown = weather.vigour(t) * t.cloud * smoothstep(LAST, FIRST_GONE, Math.hypot(t.x - this.eye.x, t.z - this.eye.y));
    if (grown < 0.06) return;
    const rng = mulberry32(t.seed), full = range(rng, 340, 700), size = full * grown, wide = full * t.cloud * (0.45 + 0.55 * (grown / t.cloud));
    const c = weather.thermalCentre(t, weather.cloudBase), stretch = range(rng, 1, 1.9);
    for (let i = 0; i < 18; i++) {
      const a = rng() * 6.283, q = Math.sqrt(rng()), r = wide * range(rng, 0.36, 0.62) * (1 - q * 0.3);
      this.dome(c.x + Math.cos(a) * q * wide * stretch, c.z + Math.sin(a) * q * wide, r, size * (0.35 + 0.75 * rng()) * (1 - q * 0.62) + size * 0.2);
    }
  }

  /** Cumulonimbus: a crowd of towers, and an anvil where they meet the warm air on top of the weather. */
  private tower(s: Storm, weather: Weather): void {
    if (s.power < 0.03) return;
    const rng = mulberry32(s.seed), R = s.radius * (0.55 + 0.45 * s.power), H = s.height * s.power ** 0.8;
    for (let i = 0; i < 34; i++) {
      const a = rng() * 6.283, q = Math.sqrt(rng());
      this.dome(s.x + Math.cos(a) * q * R, s.z + Math.sin(a) * q * R, R * range(rng, 0.34, 0.6), H * (1 - 0.45 * q * q) * range(rng, 0.86, 1.02), 1.5);
    }
    const spread = smoothstep(0.6, 1, s.power);
    if (spread < 0.05) return;
    const { n: N, back } = this, cell = this.side / N, w = weather.wind, v = Math.max(Math.hypot(w.x, w.z), 0.1), A = R * (1.4 + 1.1 * spread);
    const x = (s.x + (w.x / v) * A * 0.45 - this.next.x) / cell - 0.5, z = (s.z + (w.z / v) * A * 0.45 - this.next.y) / cell - 0.5, r = A / cell;
    for (let j = Math.max(1, Math.ceil(z - r)); j <= Math.min(N - 2, z + r); j++) for (let k = Math.max(1, Math.ceil(x - r)); k <= Math.min(N - 2, x + r); k++) {
      const d = Math.hypot(k - x, j - z) / r, i = (j * N + k) * 2;
      if (d >= 1 || back[i]! > (H * 0.72) / 1000) continue;
      // Thick where it leaves the tower, feathered at the rim.
      const thick = 0.34 * (1 - d) ** 0.8;
      back[i] = (H * (0.86 + thick * 0.32)) / 1000;
      back[i + 1] = (H * (0.86 - thick)) / 1000;
    }
  }
}

/**
 * Where the clouds are: heaps over thermals, thunderstorms, and a layer that can cover any share of the sky.
 * Heaps are drawn into two maps, a fine one nearby and a coarse one to the horizon. The ray march, the shadows,
 * the rain and the light on the craft all read the same clouds.
 */
export class CloudField {
  /** False when nothing needs marching through: cumulus is left to the billboards. */
  solid = true;
  private readonly near = new HeapMap(256, 16000, 5);
  private readonly wide = new HeapMap(512, 48000, 7);
  /** Goes up when all clouds change at once. */
  epoch = 0;
  private readonly pattern = new Float32Array(N * N);
  private readonly layerMap: THREE.DataTexture;
  private readonly drift = new THREE.Vector2();
  private cover = 0;
  private depth = 300;
  private rainRate = 0;
  private storms: readonly Storm[] = [];
  private weather: Weather | null = null;

  constructor() {
    this.layerMap = new THREE.DataTexture(new Uint16Array(N * N), N, N, THREE.RedFormat, THREE.HalfFloatType);
    this.layerMap.magFilter = this.layerMap.minFilter = THREE.LinearFilter;
    this.layerMap.wrapS = this.layerMap.wrapT = THREE.RepeatWrapping;
    atmosphereUniforms.tCloudMap.value = this.near.texture;
    atmosphereUniforms.tCloudFar.value = this.wide.texture;
    atmosphereUniforms.tCloudLayer.value = this.layerMap;
  }

  get active(): boolean { return this.solid || this.cover > 0.01 || this.storms.length > 0; }

  /** A new world: another pattern, and nothing left of the old clouds. */
  reset(seed: number): void {
    const v = new Float32Array(N * N), s = seed % 997;
    for (let j = 0, i = 0; j < N; j++) for (let k = 0; k < N; k++, i++) {
      const x = k / N, y = j / N;
      v[i] = tilePerlin(x * 9, y * 9, 0.5, 9, s) + 0.5 * tilePerlin(x * 18, y * 18, 0.5, 18, s + 7) + 0.3 * tilePerlin(x * 40, y * 40, 0.5, 40, s + 14);
    }
    // Replace each value by its rank, so the share of open sky comes out exactly as asked.
    const order = Array.from(v.keys()).sort((a, b) => v[a]! - v[b]!), half = this.layerMap.image.data as Uint16Array;
    order.forEach((at, rank) => { this.pattern[at] = rank / (N * N); half[at] = THREE.DataUtils.toHalfFloat(this.pattern[at]!); });
    this.layerMap.needsUpdate = true;
    this.drift.set(0, 0);
    this.clear();
  }

  /** Have the next update make the whole map at once. */
  clear(): void { this.near.clear(); this.wide.clear(); this.epoch++; }

  update(dt: number, camera: THREE.Vector3, weather: Weather, air: Air): void {
    this.weather = weather;
    this.storms = weather.storms.cells;
    this.cover = air.cover * 1.45;
    this.depth = air.depth;
    this.rainRate = air.rain;
    this.drift.x += weather.wind.x * 1.5 * dt;
    this.drift.y += weather.wind.z * 1.5 * dt;
    this.near.update(camera, weather, true);
    this.wide.update(camera, weather, true);
    const u = atmosphereUniforms;
    u.uCloudLayer.value.set(weather.cloudBase, Math.max(this.near.tall, this.wide.tall, this.cover > 0.01 ? this.depth : 0, 1), this.depth, this.active ? 1 : 0);
    u.uCloudAt.value.set(this.near.origin.x, this.near.origin.y, 1 / this.near.side, this.cover);
    u.uCloudFar.value.set(this.wide.origin.x, this.wide.origin.y, 1 / this.wide.side, Math.max(this.near.tall, this.wide.tall));
    u.uCloudDrift.value.set(this.drift.x, this.drift.y, 1 / LAYER, 0);
    for (let i = 0; i < 2; i++) {
      const c = this.storms[i];
      u.uStorm.value[i]!.set(c?.x ?? 0, c?.z ?? 0, (c?.radius ?? 1) * 0.62, c ? 34 * smoothstep(0.25, 0.9, c.power) : 0);
    }
  }

  /** Pattern of the layer over a spot, 0..1. */
  private patternAt(x: number, z: number): number {
    const u = ((x - this.drift.x) * N) / LAYER - 0.5, v = ((z - this.drift.y) * N) / LAYER - 0.5, i = Math.floor(u), j = Math.floor(v), wrap = (a: number): number => ((a % N) + N) % N;
    const at = (a: number, b: number): number => this.pattern[wrap(b) * N + wrap(a)]!;
    return lerp(lerp(at(i, j), at(i + 1, j), u - i), lerp(at(i, j + 1), at(i + 1, j + 1), u - i), v - j);
  }

  /** Direct sunlight left at a point, 0..1: follows the ray through everything between it and the sun. */
  daylight(p: THREE.Vector3, sun: THREE.Vector3, base: number): number {
    const up = Math.max(sun.y, LOW_SUN), from = Math.max(p.y, base), over = (from - p.y) / up;
    const deck = this.cover > 0.01 ? base + this.depth * layer(this.patternAt(p.x + sun.x * over, p.z + sun.z * over), this.cover) - from : 0;
    const top = base + Math.max(this.near.tall, this.wide.tall), steps = 32;
    let cloud = 0;
    if (top > from) for (let i = 0; i < steps; i++) {
      const y = from + ((top - from) * (i + 0.5)) / steps, t = (y - p.y) / up, x = p.x + sun.x * t, z = p.z + sun.z * t, h = this.near.at(x, z) ?? this.wide.at(x, z);
      // The outermost metres of a heap in the map are carved away when it is drawn.
      if (h && y - base > h[1]) cloud += clamp((h[0] - (y - base)) / 120 - 0.4) * ((top - from) / steps / up);
    }
    return (1 - 0.92 * clamp(deck / 90)) * (1 - 0.92 * (1 - Math.exp(-cloud * 0.03)));
  }

  /** How far a point is under or inside a closed layer, 0..1: there the haze has no sun in it. */
  gloom(p: THREE.Vector3, base: number): number {
    return smoothstep(0.75, 1.4, this.cover) * smoothstep(base + this.depth * 0.8, base - 60, p.y);
  }

  /** Precipitation at a point, mm/h. Same sums as the shader. */
  rain(p: THREE.Vector3, base: number): number {
    const under = smoothstep(base + 180, base - 40, p.y);
    if (under <= 0 || !this.weather) return 0;
    const wet = this.rainRate > 0.01 && this.cover > 0 ? this.rainRate * smoothstep(0.25, 0.62, layer(this.patternAt(p.x, p.z), this.cover)) : 0;
    return under * (wet + this.weather.storms.rain(p.x, p.z));
  }
}
