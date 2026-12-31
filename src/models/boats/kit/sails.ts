import * as THREE from 'three';
import { UP } from '@/core/three';
import { MeshBuilder, Pattern } from '../../kit/meshBuilder';
import type { SailSpec, V3 } from './types';

// Ported from the boat simulator.
/** Sails as data: corners by the size of mast and boom. */
export const main = (z: number, y: number, luff: number, foot: number, headW = 0.06): SailSpec => ({ kind: 'main', corners: [[0, y, z], [0, y + foot * 0.03, z + foot], [0, y + luff, z + luff * 0.02], [0, y + luff, z + foot * headW + luff * 0.02]] });
export const jib = (tack: V3, head: V3, foot: number, clewUp = 0.35): SailSpec => ({ kind: 'jib', corners: [tack, [0, tack[1] + clewUp, tack[2] + foot], head, [0, head[1] - 0.05, head[2] + 0.12]] });
export const gaff = (z: number, y: number, luff: number, foot: number, peak: number): SailSpec => ({ kind: 'gaff', corners: [[0, y, z], [0, y + foot * 0.05, z + foot], [0, y + luff, z], [0, y + luff + peak * 0.72, z + peak * 0.66]] });
const square = (z: number, y0: number, y1: number, w0: number, w1: number): SailSpec => ({ kind: 'square', corners: [[-w0 / 2, y0, z], [w0 / 2, y0, z], [-w1 / 2, y1, z], [w1 / 2, y1, z]], color: 0xe6dfcd });
export const squareMast = (z: number, scale: number): SailSpec[] => {
  const y = [5.4, 13, 21.4, 27.6, 32.6].map((v) => v * scale);
  const w = [19, 17.5, 13.4, 10.2, 7.8].map((v) => v * scale);
  return [0, 1, 2, 3].map((i) => square(z - 0.55, y[i]! + (i ? 0.35 : 0), y[i + 1]! - 0.25, w[i]!, w[i + 1]!));
};

/** Angle of booms, yards and sails off the centre line, sails out over starboard. */
export const SHEET = 0.5;

/** A sail filled with wind. */
export function sail(b: MeshBuilder, s: SailSpec): void {
  const c = s.corners.map((p) => new THREE.Vector3(...p)) as [THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3], [tack, clew, head, peak] = c;
  if (s.kind === 'square') {
    const mast = new THREE.Vector3(0, 0, tack.z + 0.55);
    c.forEach((p) => p.sub(mast).applyAxisAngle(UP, SHEET).add(mast));
  } else {
    const axis = s.kind === 'jib' ? head.clone().sub(tack).normalize() : UP, turn = s.kind === 'jib' ? 0.42 : SHEET;
    for (const p of [clew, peak]) p.sub(tack).applyAxisAngle(axis, turn).add(tack);
    if (s.kind !== 'jib') head.sub(tack).applyAxisAngle(UP, turn).add(tack);
  }
  const across = clew.clone().sub(tack), belly = new THREE.Vector3().crossVectors(across, head.clone().sub(tack)).normalize();
  // The belly points away from the wind.
  if (s.kind === 'square' ? belly.z > 0 : belly.x < 0) belly.negate();
  const full = across.length() * (s.kind === 'square' ? 0.16 : 0.1), p = new THREE.Vector3(), q = new THREE.Vector3();
  b.surface(9, 11, (u, v) => {
    p.lerpVectors(tack, clew, u).lerp(q.lerpVectors(head, peak, u), v);
    p.addScaledVector(belly, full * Math.sin(Math.PI * Math.pow(u, 0.75)) * (1 - v * 0.55) * Math.min(1, 0.35 + v * 3) * (s.kind === 'square' ? Math.sin(Math.PI * (0.12 + v * 0.8)) : 1));
    return [p.x, p.y, p.z];
  }, { color: s.color ?? 0xf1f0ea, rough: 0.95, pattern: Pattern.canvas }, [across.length(), head.y - tack.y]);
}
