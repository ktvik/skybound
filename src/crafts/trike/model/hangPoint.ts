import * as THREE from 'three';
import { castShadows } from '@/core/three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { metal, tube, v3 } from '../../common/build/materials';

/** How far the keel of the wing lies above the joint it turns in, m. */
export const RISE = 0.075;
const KEEL = RISE + 0.029, MAST_RADIUS = 0.028;

/** A bolt from `a` to `b` with a hexagonal head and nut standing proud at the ends. */
export function bolt(a: THREE.Vector3, b: THREE.Vector3, radius: number, material: THREE.Material): THREE.Group {
  const g = new THREE.Group(), d = b.clone().sub(a).normalize();
  g.add(tube(a, b, radius, material, 10));
  for (const [p, s] of [[a, 1], [b, -1]] as const) g.add(tube(p, p.clone().addScaledVector(d, s * radius * 1.3), radius * 1.9, material, 6));
  return g;
}

/**
 * The joint that carries everything: a clamp on the keel hangs by a bolt across, which lets the wing pitch, in a
 * block that turns on a bolt fore and aft in the fork on top of the mast, which lets it roll. A loop of cable
 * around keel and mast is the backup. The middle of the block is the origin of all three parts.
 */
export class HangPoint {
  /** Moves with the wing. */
  readonly clamp = new THREE.Group();
  /** Rolls with the wing, but does not pitch. */
  readonly block = new THREE.Group();
  /** Fixed to the mast. */
  readonly fork = new THREE.Group();

  /** @param mast unit vector down along the mast */
  constructor(mast: THREE.Vector3) {
    const alu = metal(0xaab0b6, 0.38), dark = metal(0x2a2e33, 0.5), steel = metal(0xc8ccd0, 0.28);
    const box = (to: THREE.Group, w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number): void => {
      const b = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 3, 0.004), m);
      b.position.set(x, y, z);
      to.add(b);
    };
    // Clamp: a saddle around the keel with a cheek plate on each side.
    box(this.clamp, 0.062, 0.062, 0.12, dark, 0, KEEL, 0);
    for (const s of [-1, 1]) {
      box(this.clamp, 0.008, 0.155, 0.058, alu, s * 0.035, KEEL - 0.05, 0);
      this.clamp.add(bolt(v3(-0.044, KEEL - 0.036, s * 0.018), v3(0.044, KEEL - 0.036, s * 0.018), 0.005, steel));
    }
    this.clamp.add(bolt(v3(-0.05, 0, 0), v3(0.05, 0, 0), 0.009, steel));
    // Block, on its bolt through the fork.
    box(this.block, 0.056, 0.046, 0.05, dark, 0, 0, 0);
    this.block.add(bolt(v3(0, 0, -0.052), v3(0, 0, 0.052), 0.009, steel));
    // Fork: a plate before and one behind the block, welded to a cap on the mast.
    for (const s of [-1, 1]) box(this.fork, 0.044, 0.105, 0.008, alu, 0, -0.03, s * 0.036);
    box(this.fork, 0.05, 0.014, 0.084, alu, 0, -0.082, 0);
    const cap = v3(0, -0.085, 0);
    this.fork.add(tube(cap, cap.clone().addScaledVector(mast, 0.12), MAST_RADIUS + 0.006, dark, 20));
    this.fork.add(bolt(v3(-0.042, -0.15, 0).addScaledVector(v3(0, 0, mast.z), 0.07), v3(0.042, -0.15, 0).addScaledVector(v3(0, 0, mast.z), 0.07), 0.005, steel));
    // Backup cable, slack.
    const loop = new THREE.CatmullRomCurve3([v3(0, KEEL + 0.03, 0.085), v3(0.034, KEEL, 0.085), v3(0.05, -0.02, 0.08), v3(0.04, -0.2, 0.06), v3(0, -0.225, 0.078), v3(-0.04, -0.2, 0.06), v3(-0.05, -0.02, 0.08), v3(-0.034, KEEL, 0.085)], true);
    this.block.add(new THREE.Mesh(new THREE.TubeGeometry(loop, 60, 0.0035, 6, true), steel));
    for (const g of [this.clamp, this.block, this.fork]) castShadows(g, true);
  }
}

/**
 * Collar around a tube at `at`, with two ears that take the end of another one on a bolt.
 * Returns the group and leaves the end of the other tube in `end`.
 */
export function collar(at: THREE.Vector3, along: THREE.Vector3, towards: THREE.Vector3, radius: number, end: THREE.Vector3): THREE.Group {
  const g = new THREE.Group(), dark = metal(0x2a2e33, 0.5), alu = metal(0xaab0b6, 0.38), steel = metal(0xc8ccd0, 0.28);
  g.add(tube(at.clone().addScaledVector(along, -0.035), at.clone().addScaledVector(along, 0.035), radius + 0.007, dark, 20));
  const out = towards.clone().sub(at).normalize(), across = v3(1, 0, 0).addScaledVector(out, -out.x).normalize();
  end.copy(at).addScaledVector(out, radius + 0.035);
  const turn = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(across, new THREE.Vector3().crossVectors(out, across), out));
  for (const s of [-1, 1]) {
    const ear = new THREE.Mesh(new RoundedBoxGeometry(0.006, 0.046, 0.07, 3, 0.002), alu);
    ear.quaternion.copy(turn);
    ear.position.copy(at).addScaledVector(out, radius + 0.026).addScaledVector(across, s * 0.024);
    g.add(ear);
  }
  g.add(bolt(end.clone().addScaledVector(across, -0.033), end.clone().addScaledVector(across, 0.033), 0.006, steel));
  castShadows(g, true);
  return g;
}
