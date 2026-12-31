import * as THREE from 'three';
import type { Faces } from './faces';

/** A house with a pitched roof, ridge along z. */
export function pitched(f: Faces, w: number, d: number, deep: number, eaves: number, ridge: number, wall: number, roof: number, finish: number): void {
  const x = w / 2, z = d / 2, over = Math.min(0.55, w * 0.07);
  for (const s of [-1, 1] as const) {
    f.poly([[s * x, 0, -s * z], [s * x, 0, s * z], [s * x, eaves, s * z], [s * x, eaves, -s * z]], [[0, 0], [d, 0], [d, eaves], [0, eaves]], wall, eaves, finish);
    f.poly([[-s * x, 0, s * z * -1], [s * x, 0, -s * z], [s * x, eaves, -s * z], [0, ridge, -s * z], [-s * x, eaves, -s * z]], [[0, 0], [w, 0], [w, eaves], [w / 2, ridge], [0, eaves]], wall, eaves + (ridge - eaves) * 0.5, finish);
    // Foundation down to the lowest corner.
    f.poly([[s * x, -deep, -s * z], [s * x, -deep, s * z], [s * x, 0.05, s * z], [s * x, 0.05, -s * z]], [[0, 0], [d, 0], [d, deep], [0, deep]], 0x8d8a84, 0, 4);
    f.poly([[-s * x, -deep, -s * z], [s * x, -deep, -s * z], [s * x, 0.05, -s * z], [-s * x, 0.05, -s * z]], [[0, 0], [w, 0], [w, deep], [0, deep]], 0x8d8a84, 0, 4);
    const drop = ((ridge - eaves) / x) * over, run = Math.hypot(x + over, ridge - eaves + drop), t = 0.16;
    const e = z + over;
    f.poly([[s * (x + over), eaves - drop + t, -e], [s * (x + over), eaves - drop + t, e], [0, ridge + t, e], [0, ridge + t, -e]], [[0, run], [d, run], [d, 0], [0, 0]], roof, 0, 0);
    // Fascia and barge boards give the roof its edge.
    f.poly([[s * (x + over), eaves - drop - 0.05, -e], [s * (x + over), eaves - drop - 0.05, e], [s * (x + over), eaves - drop + t, e], [s * (x + over), eaves - drop + t, -e]], [[0, 0], [d, 0], [d, 0.2], [0, 0.2]], 0xd9d6cc, 0, 2);
    for (const q of [-1, 1]) f.poly([[s * (x + over), eaves - drop - 0.06, q * e], [s * (x + over), eaves - drop + t, q * e], [0, ridge + t, q * e], [0, ridge - 0.06, q * e]], [[0, 0], [0, 0.2], [run, 0.2], [run, 0]], 0xd9d6cc, 0, 2);
  }
}

/** Straight walls and a flat roof over any outline (x, z pairs). */
export function flat(f: Faces, p: readonly (readonly [number, number])[], deep: number, top: number, wall: number, roof: number, finish: number): void {
  let along = 0;
  p.forEach((a, i) => {
    const b = p[(i + 1) % p.length]!, l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    f.poly([[a[0], -deep, a[1]], [b[0], -deep, b[1]], [b[0], 0, b[1]], [a[0], 0, a[1]]], [[0, 0], [l, 0], [l, deep], [0, deep]], 0x8d8a84, 0, 4);
    f.poly([[a[0], 0, a[1]], [b[0], 0, b[1]], [b[0], top + 0.35, b[1]], [a[0], top + 0.35, a[1]]], [[along, 0], [along + l, 0], [along + l, top + 0.35], [along, top + 0.35]], wall, top, finish);
    along += l;
  });
  for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(p.map(([x, z]) => new THREE.Vector2(x, z)), []) as [number, number, number][])
    f.poly([a, b, c].map((k) => [p[k]![0], top, p[k]![1]] as [number, number, number]), [a, b, c].map((k) => [p[k]![0], p[k]![1]] as [number, number]), roof, 0, 0);
}

/** Corners of a rectangle round the origin. */
export const box = (w: number, d: number): [number, number][] => [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]];

/** Brick chimney on the ridge. */
export function chimney(f: Faces, z: number, ridge: number): void {
  const s = 0.38, h = ridge + 0.95, y = ridge - 0.7, q = box(s * 2, s * 2.6).map(([x, k]) => [x, k + z] as [number, number]);
  q.forEach((a, i) => { const b = q[(i + 1) % 4]!; f.poly([[a[0], y, a[1]], [b[0], y, b[1]], [b[0], h, b[1]], [a[0], h, a[1]]], [[0, 2], [s * 2, 2], [s * 2, 3.6], [0, 3.6]], 0x7d5344, 0, 4); });
  f.poly(q.map(([x, k]) => [x, h, k] as [number, number, number]), q, 0x2a2826, 0, 4);
}

/** Tower with a spire at the end of the long axis the map turns towards us; see `add` in tools/maps/buildings.py. */
export function spire(f: Faces, w: number, d: number, ridge: number, wall: number, roof: number): void {
  const s = Math.min(w * 0.62, 6.5), h = ridge * 1.25, tip = ridge * 2.3, z0 = d / 2 - s * 0.35, q = box(s, s).map(([x, z]) => [x, z + z0] as [number, number]);
  q.forEach((a, i) => {
    const b = q[(i + 1) % 4]!;
    f.poly([[a[0], 0, a[1]], [b[0], 0, b[1]], [b[0], h, b[1]], [a[0], h, a[1]]], [[0, 0], [s, 0], [s, h], [0, h]], wall, 0, 2);
    f.poly([[a[0] * 1.12, h, z0 + (a[1] - z0) * 1.12], [b[0] * 1.12, h, z0 + (b[1] - z0) * 1.12], [0, tip, z0]], [[0, tip - h], [s, tip - h], [s / 2, 0]], roof, 0, 0);
  });
}
