import * as THREE from 'three';
import { Crowd } from '@/core/crowd';
import { HIDDEN, UP } from '@/core/three';
import { patch, seaDecal } from '../sea/decal';

/** White water behind moving boats. */
const wakeMaterial = seaDecal(/* glsl */ `
  float x = abs(vUv.x - .5) * 2., t = vUv.y, n = vnoise(vec2(vUv.x * 26., vUv.y * 40. - uTime * 3.));
  float arm = smoothstep(.16, .0, abs(x - t * .92)), core = smoothstep(.22 + t * .1, .0, x) * (1. - t);
  a = (arm * .55 + core * .8) * (.4 + .8 * n) * (1. - t) * smoothstep(0., .04, t) * smoothstep(5000., 2500., distance(vWorld, cameraPosition));`);

const v = new THREE.Vector3(), q = new THREE.Quaternion(), size = new THREE.Vector3(), m = new THREE.Matrix4();

/** The wakes of a number of boats, by number. */
export class Wakes {
  readonly mesh: Crowd;
  constructor(count: number) {
    this.mesh = new Crowd(patch(6, 18), wakeMaterial, Math.max(1, count));
    this.mesh.renderOrder = 3;
  }
  /** Wake `length` long from the stern of a hull `long` that lies at a point; too short to see is none. */
  put(i: number, x: number, level: number, z: number, heading: number, long: number, length: number): void {
    v.set(x - Math.sin(heading) * long * 0.42, level, z + Math.cos(heading) * long * 0.42);
    this.mesh.setMatrixAt(i, length < 2 ? HIDDEN : m.compose(v, q.setFromAxisAngle(UP, -heading), size.set(Math.max(long * 0.35, length * 0.5), 1, length)));
    this.mesh.instanceMatrix.needsUpdate = true;
  }
  hide(i: number): void { this.mesh.setMatrixAt(i, HIDDEN); this.mesh.instanceMatrix.needsUpdate = true; }
}
