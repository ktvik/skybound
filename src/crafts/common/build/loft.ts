import * as THREE from 'three';
import { geometryOf } from '@/core/three';
import { clamp, TAU } from '@/core/math';

/** One cross-section: a superellipse at `z`, centred at height `y`. `n` 2 is an ellipse, larger is boxier. */
export interface Ring { z: number; y: number; w: number; h: number; n: number }

const spline = (a: number, b: number, c: number, d: number, t: number): number =>
  0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);

/** Section at `z`, smoothly interpolated between the given rings. */
export function ringAt(rings: readonly Ring[], z: number): Ring {
  let i = 0;
  while (i < rings.length - 2 && rings[i + 1]!.z < z) i++;
  const b = rings[i]!, c = rings[i + 1]!, a = rings[Math.max(0, i - 1)]!, d = rings[Math.min(rings.length - 1, i + 2)]!;
  const t = clamp((z - b.z) / (c.z - b.z));
  const f = (k: keyof Ring): number => spline(a[k], b[k], c[k], d[k], t);
  return { z, y: f('y'), w: Math.max(0.002, f('w')), h: Math.max(0.002, f('h')), n: Math.max(1.6, f('n')) };
}

const pow = (v: number, e: number): number => Math.sign(v) * Math.pow(Math.abs(v), e);
/** Point on a ring; `a` runs from 0 at the right side over the top. */
export const onRing = (r: Ring, a: number, out = new THREE.Vector3()): THREE.Vector3 =>
  out.set(r.w * pow(Math.cos(a), 2 / r.n), r.y + r.h * pow(Math.sin(a), 2 / r.n), r.z);

/**
 * Skin over a row of sections. `keep` decides per patch whether it belongs to this mesh,
 * so one hull can be split into paint, stripes and windows that fit together exactly.
 */
export function loft(rings: readonly Ring[], along: number, around: number, keep: (p: THREE.Vector3) => boolean = () => true): THREE.BufferGeometry {
  const z0 = rings[0]!.z, z1 = rings[rings.length - 1]!.z;
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  const p = new THREE.Vector3(), mid = new THREE.Vector3();
  for (let i = 0; i <= along; i++) {
    const r = ringAt(rings, z0 + (z1 - z0) * (i / along));
    for (let j = 0; j <= around; j++) {
      onRing(r, (j / around) * TAU, p);
      pos.push(p.x, p.y, p.z);
      uv.push(j / around, i / along);
    }
  }
  const W = around + 1;
  const all: number[] = [];
  for (let i = 0; i < along; i++) for (let j = 0; j < around; j++) {
    const a = i * W + j, b = a + 1, c = a + W, d = c + 1;
    all.push(a, b, c, b, d, c);
    mid.set(0, 0, 0);
    for (const n of [a, b, c, d]) mid.add(p.fromArray(pos, n * 3));
    if (keep(mid.multiplyScalar(0.25))) idx.push(a, b, c, b, d, c);
  }
  // Normals from the whole hull, so the pieces shade as one surface.
  const g = geometryOf({ position: [pos, 3], uv: [uv, 2] }, all);
  const n = g.attributes.normal!;
  for (let i = 0; i <= along; i++) {
    const a = i * W, b = a + around;
    p.set(n.getX(a) + n.getX(b), n.getY(a) + n.getY(b), n.getZ(a) + n.getZ(b)).normalize();
    n.setXYZ(a, p.x, p.y, p.z);
    n.setXYZ(b, p.x, p.y, p.z);
  }
  g.setIndex(idx);
  return g;
}

export interface PanelSpec {
  x0: number; x1: number; chord: number;
  /** Thickness and camber as shares of the chord. */
  thick: number; camber?: number;
  /** Part of the chord covered, 0 leading edge .. 1 trailing edge. */
  from?: number; to?: number;
  /** Shorten the outer end for a rounded tip. */
  round?: number;
}

/** Straight piece of wing or tail. Its front edge lies on the X axis, so a control surface turns about its hinge. */
export function wingPanel(s: PanelSpec): THREE.BufferGeometry {
  const { x0, x1, chord, thick, camber = 0, from = 0, to = 1, round = 0 } = s;
  const half = (c: number): number => 5 * thick * (0.2969 * Math.sqrt(c) - 0.126 * c - 0.3516 * c * c + 0.2843 * c ** 3 - 0.1036 * c ** 4);
  const line = (c: number): number => camber * 4 * c * (1 - c) * (1.25 - 0.5 * c);
  const K = 14, profile: [number, number][] = [];
  for (let i = 0; i <= K; i++) { const c = to - (to - from) * Math.sin((i / K) * Math.PI / 2 + 0) ** 1; profile.push([c, line(c) + half(c)]); }
  for (let i = K; i >= 0; i--) { const c = to - (to - from) * Math.sin((i / K) * Math.PI / 2); profile.push([c, line(c) - half(c)]); }
  const pos: number[] = [], idx: number[] = [], M = profile.length, S = round ? 14 : 2;
  const base = line(from);
  for (let i = 0; i <= S; i++) {
    const t = i / S, u = round ? 1 - Math.cos(t * Math.PI / 2) : t; // crowd stations towards the tip
    const q = round ? 1 - u : t, x = x0 + (x1 - x0) * (round ? 1 - q ** 1.7 : t);
    const e = round ? Math.max(0, (Math.abs(x - x0) - (Math.abs(x1 - x0) - round)) / round) : 0, k = Math.sqrt(Math.max(0.0004, 1 - e * e));
    for (const [c, y] of profile) pos.push(x, (y - base) * chord * k, (0.4 + (c - 0.4) * (from === 0 && to === 1 ? k : 1) - from) * chord);
  }
  for (let i = 0; i < S; i++) for (let j = 0; j < M - 1; j++) {
    const a = i * M + j, b = a + 1, c = a + M, d = c + 1;
    if (x1 > x0) idx.push(a, b, c, b, d, c); else idx.push(a, c, b, b, c, d);
  }
  let g = geometryOf({ position: [pos, 3] }, idx);
  // Flat caps at both ends.
  const caps: number[] = [];
  for (const [row, out] of [[0, x1 > x0 ? -1 : 1], [S, x1 > x0 ? 1 : -1]] as const) {
    const at = (j: number): number[] => pos.slice((row * M + j) * 3, (row * M + j) * 3 + 3);
    for (let j = 0; j < K; j++) {
      const a = at(j), b = at(j + 1), c = at(M - 1 - j), d = at(M - 2 - j);
      if (out > 0) caps.push(...a, ...c, ...b, ...b, ...c, ...d); else caps.push(...a, ...b, ...c, ...b, ...d, ...c);
    }
  }
  const flat = g.toNonIndexed(), cap = geometryOf({ position: [caps, 3] });
  g.dispose();
  g = new THREE.BufferGeometry();
  for (const k of ['position', 'normal'] as const) {
    const a = flat.attributes[k]!.array as Float32Array, b = cap.attributes[k]!.array as Float32Array, all = new Float32Array(a.length + b.length);
    all.set(a); all.set(b, a.length);
    g.setAttribute(k, new THREE.BufferAttribute(all, 3));
  }
  return g;
}
