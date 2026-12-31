import * as THREE from 'three';
import { clamp, smoothstep } from '@/core/math';
import type { Slices } from '@/core/slices';
import { FEATURE_EXTENT } from './features/surveyGrid';

/** Cells per side, and how many of them share one coarse survey cell. */
const N = 1536, COARSE = 4;
const CELL = (FEATURE_EXTENT * 2) / N;
/** Distances further out than this look the same to the shader, m. The breakers begin 110 m out. */
export const SHORE_REACH = 120;
/** Closest in, land is this many metres off for each metre of depth. */
export const SHORE_SLOPE = 8;
/** Heights are stored within +- this, m. */
export const SHORE_DEPTH = 8;

/**
 * What the sea needs to know about its shores, one texel per 8 m:
 * R distance out from the waterline, G ground height near sea level,
 * B openness (0 sheltered inlet .. 1 open sea), A steepness of the shore (0 beach .. 1 rock face).
 */
export interface Shore {
  map: THREE.DataTexture;
  /** Places where waves hit rock: x, z, direction out to sea x, z, and force 0..1. */
  rocks: Float32Array;
  /** Middle of the area it covers. */
  x: number;
  z: number;
}

/** Hands over the shores round a point, or null where there is no sea. */
export function* surveyShore(height: (x: number, z: number) => number, sandy: (x: number, z: number) => boolean, cx: number, cz: number, done: (s: Shore | null) => void): Slices {
  const west = cx - FEATURE_EXTENT, north = cz - FEATURE_EXTENT;
  const C = N / COARSE, W = C + 1, coarse = new Float32Array(W * W);
  let sea = false;
  for (let j = 0; j < W; j++, yield) for (let i = 0; i < W; i++) {
    const h = height(i * COARSE * CELL + west, j * COARSE * CELL + north);
    coarse[j * W + i] = h;
    sea ||= h < -0.5;
  }
  if (!sea) { done(null); return; }

  // Survey the strip around sea level closely and interpolate the rest.
  const h = new Float32Array(N * N);
  for (let j = 0; j < C; j++) for (let i = 0; i < C; i++) {
    if (i % 24 === 0) yield;
    const a = coarse[j * W + i]!, b = coarse[j * W + i + 1]!, c = coarse[(j + 1) * W + i]!, d = coarse[(j + 1) * W + i + 1]!;
    const fine = Math.min(a, b, c, d) < 7 && Math.max(a, b, c, d) > -9;
    for (let v = 0; v < COARSE; v++) for (let u = 0; u < COARSE; u++) {
      const x = i * COARSE + u, y = j * COARSE + v, s = (u + 0.5) / COARSE, t = (v + 0.5) / COARSE;
      h[y * N + x] = fine ? height((x + 0.5) * CELL + west, (y + 0.5) * CELL + north) : (a * (1 - s) + b * s) * (1 - t) + (c * (1 - s) + d * s) * t;
    }
  }

  const dist = yield* distanceToLand(h);
  yield* soften(dist); yield* soften(dist);
  const open = openness(coarse, W);
  const data = new Uint8Array(N * N * 4);
  const steep = new Float32Array(N * N);
  // The bed drops off faster than the shore by design (see `shelf`), so ease that before judging slopes.
  const lie = (n: number): number => (h[n]! < 0 ? Math.min(0, (h[n]! + 1.5) / 3) : h[n]!);
  for (let y = 1; y < N - 1; y++, yield) for (let x = 1; x < N - 1; x++) {
    const n = y * N + x;
    if (Math.abs(h[n]!) < 12) steep[n] = smoothstep(0.09, 0.3, Math.hypot(lie(n + 1) - lie(n - 1), lie(n + N) - lie(n - N)) / (2 * CELL));
  }
  yield* soften(steep); yield* soften(steep);
  for (let y = 0; y < N; y++, yield) for (let x = 0; x < N; x++) {
    const n = y * N + x;
    data[n * 4] = clamp(dist[n]! / SHORE_REACH) * 255;
    data[n * 4 + 1] = clamp(0.5 + h[n]! / (2 * SHORE_DEPTH)) * 255;
    data[n * 4 + 2] = open(x / COARSE, y / COARSE) * 255;
    data[n * 4 + 3] = steep[n]! * 255;
  }
  const t = new THREE.DataTexture(data, N, N);
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  const rocks: number[] = [];
  for (let y = 2; y < N - 2; y++, yield) for (let x = 2; x < N - 2; x++) {
    const n = y * N + x;
    // Every other spot keeps bursts apart.
    if (h[n]! >= 0 || (x + y) % 2 || Math.max(h[n - 1]!, h[n + 1]!, h[n - N]!, h[n + N]!) < 0) continue;
    const force = data[n * 4 + 2]! / 255 * smoothstep(0.2, 0.7, steep[n]!);
    const gx = h[n - 1]! - h[n + 1]!, gz = h[n - N]! - h[n + N]!, l = Math.hypot(gx, gz);
    if (force <= 0.12 || l <= 0) continue;
    // Step from the middle of the cell in to the waterline.
    const inland = Math.min(CELL, (-h[n]! * 2 * CELL) / l);
    const px = (x + 0.5) * CELL + west - (gx / l) * inland, pz = (y + 0.5) * CELL + north - (gz / l) * inland;
    if (!sandy(px, pz)) rocks.push(px, pz, gx / l, gz / l, force);
  }
  done({ map: t, rocks: new Float32Array(rocks), x: cx, z: cz });
}

/** Two-pass distance transform, started from the waterline between cells rather than cell centres. */
function* distanceToLand(h: Float32Array): Generator<void, Float32Array, void> {
  const d = new Float32Array(N * N).fill(1e4), D = CELL * Math.SQRT2;
  for (let n = 0; n < d.length; n++) {
    if (n % N === 0) yield;
    if (h[n]! >= 0) { d[n] = 0; continue; }
    const x = n % N;
    for (const m of [x > 0 ? n - 1 : -1, x < N - 1 ? n + 1 : -1, n - N, n + N]) {
      const o = h[m];
      if (o !== undefined && o >= 0) d[n] = Math.min(d[n]!, (CELL * h[n]!) / (h[n]! - o));
    }
  }
  const relax = (n: number, m: number, w: number): void => { const v = d[m]; if (v !== undefined && v + w < d[n]!) d[n] = v + w; };
  for (let y = 0; y < N; y++, yield) for (let x = 0; x < N; x++) {
    const n = y * N + x;
    if (x) { relax(n, n - 1, CELL); relax(n, n - N - 1, D); }
    relax(n, n - N, CELL);
    if (x < N - 1) relax(n, n - N + 1, D);
  }
  for (let y = N - 1; y >= 0; y--, yield) for (let x = N - 1; x >= 0; x--) {
    const n = y * N + x;
    if (x < N - 1) { relax(n, n + 1, CELL); relax(n, n + N + 1, D); }
    relax(n, n + N, CELL);
    if (x) relax(n, n + N - 1, D);
  }
  return d;
}

/** Small separable blur. */
function* soften(a: Float32Array): Slices {
  for (const s of [1, N]) {
    let before = a[0]!;
    for (let n = s; n < a.length - s; n++) {
      if (n % 4096 === 0) yield;
      if (s === N) { a[n] = (a[n - N]! + 2 * a[n]! + a[n + N]!) / 4; continue; }
      const v = a[n]!;
      a[n] = (before + 2 * v + a[n + 1]!) / 4;
      before = v;
    }
  }
}

/** Share of open water within about 450 m, from a summed-area table. */
function openness(h: Float32Array, W: number): (x: number, y: number) => number {
  const S = W + 1, sum = new Float32Array(S * S), R = 14;
  for (let y = 0; y < W; y++) for (let x = 0, row = 0; x < W; x++) {
    row += h[y * W + x]! < 0 ? 1 : 0;
    sum[(y + 1) * S + x + 1] = sum[y * S + x + 1]! + row;
  }
  return (x, y) => {
    const x0 = Math.max(0, Math.round(x) - R), x1 = Math.min(W, Math.round(x) + R + 1), y0 = Math.max(0, Math.round(y) - R), y1 = Math.min(W, Math.round(y) + R + 1);
    const share = (sum[y1 * S + x1]! - sum[y0 * S + x1]! - sum[y1 * S + x0]! + sum[y0 * S + x0]!) / ((x1 - x0) * (y1 - y0));
    return smoothstep(0.12, 0.62, share);
  };
}
