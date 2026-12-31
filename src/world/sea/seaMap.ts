import * as THREE from 'three';
import { clamp, TAU } from '@/core/math';
import type { Slices } from '@/core/slices';
import { FEATURE_EXTENT } from '../features/surveyGrid';
import { SHORE_DEPTH, SHORE_REACH, SHORE_SLOPE, type Shore } from '../shoreMap';
import type { SeaSite } from './waveModel';

/** Cells per side and size of the map, m; depth that fills its first channel. */
const N = 384, EXTENT = 24576, DEEPEST = 80;
const CELL = EXTENT / N;
export const SEA_MAP = { extent: EXTENT, deepest: DEEPEST } as const;

/**
 * Shelter: from every spot the map walks towards wind and swell until it meets land, so the sea calms down behind
 * islands. R depth (square root), G openness to swell, B fetch of the wind. Close to land `shoreMap.ts` adds detail.
 */
export class SeaMap {
  texture!: THREE.DataTexture;
  /** The way the swell runs, atan2(x, z): in from the most open side, not too far from the wind. */
  swellTo = 0;
  any = false;
  private readonly data = new Uint8Array(N * N * 4);
  private readonly shore: Uint8Array | null;
  private readonly side: number;

  /** Call `survey` before use. @param x,z middle of the area it covers. */
  constructor(readonly x: number, readonly z: number, shore: Shore | null) {
    this.shore = (shore?.map.image.data as Uint8Array | undefined) ?? null;
    this.side = shore?.map.image.width ?? 0;
  }

  /** @param swell the way the swell runs, when that is known already. */
  *survey(height: (x: number, z: number) => number, windTo: number, swell?: number): Slices {
    const west = this.x - EXTENT / 2, north = this.z - EXTENT / 2, bed = new Float32Array(N * N), { data } = this;
    let any = false;
    for (let j = 0; j < N; j++, yield) for (let i = 0; i < N; i++) {
      const h = (bed[j * N + i] = height((i + 0.5) * CELL + west, (j + 0.5) * CELL + north));
      any ||= h < -0.5;
    }
    this.any = any;
    /** Distance to the first land that way. */
    const march = (i: number, j: number, dir: number, max: number): number => {
      const dx = Math.sin(dir), dz = Math.cos(dir);
      for (let d = 1.3, step = 1; ; d += step, step *= 1.12) {
        if (d * CELL > max) return max;
        const u = Math.round(i + dx * d), v = Math.round(j + dz * d);
        if (u < 0 || v < 0 || u >= N || v >= N) return max;
        if (bed[v * N + u]! > 0.3) return d * CELL;
      }
    };
    let swellTo = swell ?? windTo;
    if (any && swell === undefined) {
      let best = -1;
      for (let k = 0; k < 16; k++) {
        const to = windTo + (k / 16) * TAU;
        let open = 0, n = 0;
        for (let j = N * 0.3; j < N * 0.7; j += 7) for (let i = N * 0.3; i < N * 0.7; i += 7) {
          const u = Math.round(i), v = Math.round(j);
          if (bed[v * N + u]! >= 0) continue;
          n++; open += march(u, v, to + Math.PI, 9000) / 9000;
        }
        const score = (n ? open / n : 1) * (1 + 0.25 * Math.cos(to - windTo));
        if (score > best) { best = score; swellTo = to; }
      }
    }
    this.swellTo = swellTo;
    const half = N / 2, open = new Float32Array(half * half * 2), rays = [-0.8, -0.55, -0.32, -0.1, 0.1, 0.32, 0.55, 0.8];
    if (any) for (let j = 0; j < half; j++) for (let i = 0; i < half; i++) {
      if (i % 12 === 0) yield;
      if (bed[(j * 2 + 1) * N + i * 2 + 1]! > 14) continue;
      let swell = 0, fetch = 0;
      for (const r of rays) {
        swell += Math.min(1, march(i * 2 + 0.5, j * 2 + 0.5, swellTo + Math.PI + r, 2600) / 2600) ** 1.6;
        fetch += clamp(Math.log2(Math.max(march(i * 2 + 0.5, j * 2 + 0.5, windTo + Math.PI + r * 0.8, 5200), 40) / 40) / 7);
      }
      open[(j * half + i) * 2] = swell / rays.length;
      open[(j * half + i) * 2 + 1] = fetch / rays.length;
    }
    // Averaged over neighbours at sea, so shadows of islands have soft edges.
    for (let j = 0; j < N; j++, yield) for (let i = 0; i < N; i++) {
      const o = (j * N + i) * 4, u = i >> 1, v = j >> 1;
      let s = 0, f = 0, n = 0;
      for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
        const q = (clamp(v + b, 0, half - 1) * half + clamp(u + a + (i & 1 ? 0 : 0), 0, half - 1)) * 2;
        if (open[q + 1]! > 0) { s += open[q]!; f += open[q + 1]!; n++; }
      }
      data[o] = Math.sqrt(clamp(-bed[j * N + i]! / DEEPEST)) * 255;
      data[o + 1] = n ? (s / n) * 255 : 0;
      data[o + 2] = n ? (f / n) * 255 : 0;
      data[o + 3] = 255;
    }
    this.texture = new THREE.DataTexture(data, N, N);
    this.texture.magFilter = this.texture.minFilter = THREE.LinearFilter;
    this.texture.needsUpdate = true;
  }

  private static read(d: Uint8Array, n: number, u: number, v: number, c: number): number {
    const x = clamp(u * n - 0.5, 0, n - 1.001), y = clamp(v * n - 0.5, 0, n - 1.001), i = Math.floor(x), j = Math.floor(y), s = x - i, t = y - j, o = (j * n + i) * 4 + c;
    return ((d[o]! * (1 - s) + d[o + 4]! * s) * (1 - t) + (d[o + n * 4]! * (1 - s) + d[o + n * 4 + 4]! * s) * t) / 255;
  }

  /** Same as `seaSite` in waves.glsl.ts. */
  readonly sample = (x: number, z: number, out: SeaSite): void => {
    x -= this.x; z -= this.z;
    const u = x / EXTENT + 0.5, v = z / EXTENT + 0.5, deep = SeaMap.read(this.data, N, u, v, 0);
    out.bed = -deep * deep * DEEPEST;
    out.swell = SeaMap.read(this.data, N, u, v, 1);
    out.fetch = SeaMap.read(this.data, N, u, v, 2);
    out.shore = 200;
    const a = x / (FEATURE_EXTENT * 2) + 0.5, b = z / (FEATURE_EXTENT * 2) + 0.5;
    if (!this.shore || Math.abs(a - 0.5) > 0.499 || Math.abs(b - 0.5) > 0.499) return;
    const g = SeaMap.read(this.shore, this.side, a, b, 1), r = SeaMap.read(this.shore, this.side, a, b, 0), near = (g - 0.5) * 2 * SHORE_DEPTH;
    out.bed += (near - out.bed) * clamp(g / 0.1);
    out.shore = near > 0 ? -near * 4 : r > 0.97 ? 200 : Math.min(r * SHORE_REACH, -near * SHORE_SLOPE);
  };
}
