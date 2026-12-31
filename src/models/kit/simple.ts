import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { paint } from './worldMaterial';

/** Shared geometry helpers for building simple architecture. White = instance colour. */
export const WHITE = 0xffffff;

export const box = (w: number, h: number, d: number, x: number, y: number, z: number, hex: number): THREE.BufferGeometry =>
  paint(new THREE.BoxGeometry(w, h, d).toNonIndexed().translate(x, y, z), hex);

/** Gabled house body with overhanging roof. Ridge runs along Z; sunk 2 m into the ground. */
export function gabled(w: number, h: number, d: number, rise: number, wall: number, roof: number): THREE.BufferGeometry[] {
  const s = new THREE.Shape();
  s.moveTo(-w / 2, -2); s.lineTo(w / 2, -2); s.lineTo(w / 2, h); s.lineTo(0, h + rise); s.lineTo(-w / 2, h); s.closePath();
  const body = paint(new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false }).translate(0, 0, -d / 2), wall);
  const len = Math.hypot(w / 2, rise) + 0.7;
  const tilt = Math.atan2(rise, w / 2);
  const slab = (side: number): THREE.BufferGeometry =>
    paint(new THREE.BoxGeometry(len, 0.22, d + 1).toNonIndexed().translate(-len / 2 + 0.05, 0.12, 0).rotateZ(tilt)
      .scale(side, 1, 1).translate(0, h + rise, 0), roof);
  const left = slab(1), right = slab(-1);
  flip(right);
  return [body, left, right];
}

/** Restores winding after a mirrored scale. */
function flip(g: THREE.BufferGeometry): void {
  for (const a of Object.values(g.attributes) as THREE.BufferAttribute[]) {
    for (let i = 0; i < a.count; i += 3) for (let k = 0; k < a.itemSize; k++) {
      const t = a.array[(i + 1) * a.itemSize + k]!;
      a.array[(i + 1) * a.itemSize + k] = a.array[(i + 2) * a.itemSize + k]!;
      a.array[(i + 2) * a.itemSize + k] = t;
    }
  }
  g.computeVertexNormals();
}

export function merge(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const g = mergeGeometries(parts.map((p) => (p.index ? p.toNonIndexed() : p)));
  if (!g) throw new Error('Could not merge prop geometry');
  return g;
}

/** Rows of windows with white frames on both long walls. */
export function windows(w: number, d: number, y: number, n: number): THREE.BufferGeometry[] {
  const out: THREE.BufferGeometry[] = [];
  for (const side of [-1, 1]) for (let i = 0; i < n; i++) {
    const z = ((i + 0.5) / n - 0.5) * d;
    out.push(box(0.12, 1.5, 1.2, side * (w / 2 + 0.03), y, z, 0xe8e6df), box(0.16, 1.2, 0.9, side * (w / 2 + 0.03), y, z, 0x1c2830));
  }
  return out;
}
