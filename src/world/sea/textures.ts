import * as THREE from 'three';
import { clamp, TAU } from '@/core/math';
import { hash2, mulberry32 } from '@/core/random';

const hash = (x: number, y: number, seed: number): number => hash2(x, y, seed) / 4294967296;
const wrap = (i: number, n: number): number => ((i % n) + n) % n;

function repeating(data: Uint8Array<ArrayBuffer>, n: number): THREE.DataTexture {
  const t = new THREE.DataTexture(data, n, n);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}

/** Gradient noise that repeats every `p` cells. */
function periodic(x: number, y: number, p: number, seed: number): number {
  const i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  const g = (a: number, b: number): number => { const t = hash(wrap(i + a, p), wrap(j + b, p), seed) * TAU; return Math.cos(t) * (fx - a) + Math.sin(t) * (fy - b); };
  const a = g(0, 0), b = g(0, 1);
  const l = a + (g(1, 0) - a) * u, h = b + (g(1, 1) - b) * u;
  return l + (h - l) * v;
}
/** Second nearest minus nearest point: thin at the seams between cells. */
function seams(x: number, y: number, p: number, seed: number): number {
  const i = Math.floor(x), j = Math.floor(y);
  let near = 9, next = 9;
  for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
    const cx = wrap(i + a, p), cy = wrap(j + b, p), d = Math.hypot(i + a + hash(cx, cy, seed) - x, j + b + hash(cx, cy, seed + 1) - y);
    if (d < near) { next = near; near = d; } else if (d < next) next = d;
  }
  return next - near;
}

/** R clouds of noise, G unused, B lace of foam, A a random number per pixel. */
export function foamTexture(n = 256): THREE.DataTexture {
  const data = new Uint8Array(n * n * 4);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = i / n, y = j / n, k = (j * n + i) * 4;
    let f = 0;
    for (let o = 0, p = 4, a = 1; o < 5; o++, p *= 2, a *= 0.55) f += periodic(x * p, y * p, p, 10 + o) * a;
    data[k] = clamp(0.5 + f * 0.75) * 255;
    data[k + 2] = clamp((1 - clamp(seams(x * 14, y * 14, 14, 60) * 2.6)) * 0.62 + (1 - clamp(seams(x * 37, y * 37, 37, 64) * 2.2)) * 0.42) * 255;
    data[k + 3] = hash(i, j, 91) * 255;
  }
  return repeating(data, n);
}

/** Slopes of the ripples: sines that fit the tile a whole number of times. */
export function rippleTexture(n = 256): THREE.DataTexture {
  const rng = mulberry32(31);
  const parts = Array.from({ length: 46 }, () => {
    const m = 3 + Math.floor(Math.pow(rng(), 1.4) * 34), a = (rng() - 0.5) * 2.3, kx = Math.round(Math.sin(a) * m), ky = Math.round(Math.cos(a) * m), l = Math.hypot(kx, ky);
    return { kx, ky, phase: rng() * TAU, x: kx / (l + 0.01) / Math.pow(l + 2, 0.75), y: ky / (l + 0.01) / Math.pow(l + 2, 0.75) };
  });
  const s = new Float32Array(n * n * 2);
  let most = 0;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    let x = 0, y = 0;
    for (const c of parts) { const v = Math.cos(((c.kx * i + c.ky * j) / n) * TAU + c.phase); x += v * c.x; y += v * c.y; }
    s[(j * n + i) * 2] = x; s[(j * n + i) * 2 + 1] = y;
    most = Math.max(most, Math.abs(x), Math.abs(y));
  }
  const data = new Uint8Array(n * n * 4);
  for (let i = 0; i < n * n; i++) data.set([127.5 + (s[i * 2]! / most) * 127, 127.5 + (s[i * 2 + 1]! / most) * 127, 0, 255], i * 4);
  return repeating(data, n);
}
