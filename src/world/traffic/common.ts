import * as THREE from 'three';
import { Crowd } from '@/core/crowd';
import { HIDDEN } from '@/core/three';
import { bracket } from '@/core/math';
import type { LinePoint } from '../features/polyline';
import { worldMaterial } from '@/models/kit/worldMaterial';

const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), one = new THREE.Vector3(), colour = new THREE.Color();

/** A pool of identical vehicles. */
export class Fleet {
  readonly mesh: Crowd;
  constructor(geometry: THREE.BufferGeometry, count: number, material: THREE.Material = worldMaterial) {
    this.mesh = new Crowd(geometry, material, count);
    // White from the start, as the material is made for coloured copies.
    if (count) this.mesh.setColorAt(0, colour.setHex(0xffffff));
  }
  paint(i: number, hex: number): void { this.mesh.setColorAt(i, colour.setHex(hex)); this.mesh.instanceColor!.needsUpdate = true; }
  /** Heading 0 points towards -Z, positive to the right; pitch and roll in radians. */
  put(i: number, p: THREE.Vector3, heading: number, pitch = 0, roll = 0, scale = 1): void {
    q.setFromEuler(e.set(pitch, -heading, roll, 'YXZ'));
    this.mesh.setMatrixAt(i, m.compose(p, q, one.setScalar(scale)));
    this.mesh.instanceMatrix.needsUpdate = true;
  }
  hide(i: number): void { this.mesh.setMatrixAt(i, HIDDEN); this.mesh.instanceMatrix.needsUpdate = true; }
}

/** Position by distance along a road or railway. */
export class Track {
  readonly length: number;
  private readonly at: Float64Array;
  /** 1 where the stretch runs underground. */
  readonly buried: Uint8Array;

  constructor(readonly line: readonly LinePoint[]) {
    this.at = new Float64Array(line.length);
    for (let i = 1; i < line.length; i++) this.at[i] = this.at[i - 1]! + Math.hypot(line[i]!.x - line[i - 1]!.x, line[i]!.z - line[i - 1]!.z);
    this.length = this.at[line.length - 1]!;
    this.buried = Uint8Array.from(line, (p) => (p.bed < 0 ? 1 : 0));
  }

  distanceOf(vertex: number): number { return this.at[vertex]!; }

  /** Writes the point and returns [heading, pitch, buried], or null beyond the ends. */
  sample(s: number, out: THREE.Vector3): [number, number, boolean] | null {
    if (s < 0 || s >= this.length) return null;
    const lo = bracket(this.at, s), hi = lo + 1;
    const a = this.line[lo]!, b = this.line[hi]!, len = this.at[hi]! - this.at[lo]! || 1, t = (s - this.at[lo]!) / len;
    out.set(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, a.z + (b.z - a.z) * t);
    return [Math.atan2(b.x - a.x, -(b.z - a.z)), Math.atan2(b.y - a.y, len), this.buried[lo]! === 1 && this.buried[hi]! === 1];
  }
}
