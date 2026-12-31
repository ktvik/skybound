import * as THREE from 'three';
import { clamp } from '@/core/math';

const hash = (x: number, y: number, z: number, k: number): number => {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 2147483647) ^ Math.imul(k, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h = Math.imul(h ^ (h >>> 16), 2246822519);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
};
const wrap = (i: number, n: number): number => ((i % n) + n) % n;
const ease = (t: number): number => t * t * t * (t * (t * 6 - 15) + 10);

/** Gradient noise that repeats every `n` cells; about -1..1. */
export function tilePerlin(x: number, y: number, z: number, n: number, seed: number): number {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z), fx = x - xi, fy = y - yi, fz = z - zi;
  const u = ease(fx), v = ease(fy), w = ease(fz);
  let sum = 0;
  for (let c = 0; c < 8; c++) {
    const a = c & 1, b = (c >> 1) & 1, d = c >> 2, X = wrap(xi + a, n), Y = wrap(yi + b, n), Z = wrap(zi + d, n);
    const turn = hash(X, Y, Z, seed) * 6.2832, up = hash(X, Y, Z, seed + 1) * 2 - 1, r = Math.sqrt(1 - up * up);
    const g = Math.cos(turn) * r * (fx - a) + Math.sin(turn) * r * (fy - b) + up * (fz - d);
    sum += g * (a ? u : 1 - u) * (b ? v : 1 - v) * (d ? w : 1 - w);
  }
  return sum * 1.5;
}

/** Billows: 1 at scattered points, falling to 0 between them. Repeats every `n` cells. */
function tileWorley(x: number, y: number, z: number, n: number, seed: number): number {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  let best = 9;
  for (let k = -1; k <= 1; k++) for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const X = wrap(xi + i, n), Y = wrap(yi + j, n), Z = wrap(zi + k, n);
    const dx = xi + i + hash(X, Y, Z, seed) - x, dy = yi + j + hash(X, Y, Z, seed + 1) - y, dz = zi + k + hash(X, Y, Z, seed + 2) - z;
    best = Math.min(best, dx * dx + dy * dy + dz * dz);
  }
  return 1 - Math.min(1, Math.sqrt(best));
}

const N = 48;

/** The volume clouds are carved with. R: Perlin-Worley shapes; G: finer billows. Tiles in every direction. */
export function bakeCloudNoise(): THREE.Data3DTexture {
  const shape = new Float32Array(N ** 3), billow = new Float32Array(N ** 3);
  for (let k = 0, i = 0; k < N; k++) for (let j = 0; j < N; j++) for (let l = 0; l < N; l++, i++) {
    const x = l / N, y = j / N, z = k / N;
    const p = 0.5 + 0.5 * (tilePerlin(x * 4, y * 4, z * 4, 4, 1) * 0.6 + tilePerlin(x * 8, y * 8, z * 8, 8, 2) * 0.3 + tilePerlin(x * 16, y * 16, z * 16, 16, 3) * 0.15);
    const w1 = tileWorley(x * 4, y * 4, z * 4, 4, 11), w2 = tileWorley(x * 8, y * 8, z * 8, 8, 17), w3 = tileWorley(x * 14, y * 14, z * 14, 14, 23);
    const w = w1 * 0.6 + w2 * 0.27 + w3 * 0.13;
    // Billowy where the Perlin noise is dense, wispy where it is thin.
    shape[i] = (p - (w - 1) * 0.8) / (1 - (w - 1) * 0.8);
    billow[i] = w2 * 0.6 + w3 * 0.4;
  }
  const data = new Uint8Array(N ** 3 * 2);
  [shape, billow].forEach((a, c) => {
    const s = Float32Array.from(a).sort(), lo = s[Math.floor(s.length * 0.01)]!, hi = s[Math.floor(s.length * 0.99)]!;
    a.forEach((v, i) => { data[i * 2 + c] = 255 * clamp((v - lo) / (hi - lo)); });
  });
  const t = new THREE.Data3DTexture(data, N, N, N);
  t.format = THREE.RGFormat;
  t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.unpackAlignment = 1;
  t.needsUpdate = true;
  return t;
}
