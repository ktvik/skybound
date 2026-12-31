import * as THREE from 'three';
import { assembler } from '../../common/build/assembly';
import { buildFrame, buildSail, type ControlFrame, type Sail, type SailColors } from '../../hangglider/model/sail';
import { hullMaterials } from '../../common/aircraft/hullPaint';
import { loft, ringAt, onRing, type Ring } from '../../common/build/loft';
import { cloth, gelcoat, glass, metal, plastic, v3 } from '../../common/build/materials';
import { HangPoint, RISE, bolt, collar } from './hangPoint';
import { seat, wheel } from '../../common/aircraft/microlight';

/** The joint the wing hangs in, on top of the mast. Everything turns about this point. */
const HANG = v3(0, 1.5 - RISE, 0.16);
const MAST_FOOT = v3(0, -0.56, 0.5), MAST_TOP = v3(0, HANG.y - 0.085, HANG.z);
/** Point on the mast at a height. */
const mastAt = (y: number): THREE.Vector3 => MAST_FOOT.clone().lerp(MAST_TOP, (y - MAST_FOOT.y) / (MAST_TOP.y - MAST_FOOT.y));
/** From the very nose to a bracket on the mast just below the wing, ahead of the bar at its furthest. */
const STRUT = [v3(0, -0.42, -1.47), v3(0, 0, 0)] as const;
export const SEAT = v3(0, -0.36, -0.12);
const POD: readonly Ring[] = [
  { z: -1.62, y: -0.42, w: 0.03, h: 0.03, n: 2 }, { z: -1.5, y: -0.42, w: 0.14, h: 0.12, n: 2.1 }, { z: -1.15, y: -0.41, w: 0.27, h: 0.2, n: 2.3 },
  { z: -0.75, y: -0.42, w: 0.33, h: 0.24, n: 2.6 }, { z: -0.2, y: -0.46, w: 0.33, h: 0.22, n: 2.8 }, { z: 0.45, y: -0.48, w: 0.27, h: 0.18, n: 2.6 }, { z: 0.85, y: -0.5, w: 0.12, h: 0.1, n: 2.2 },
];
const lin = (r: number, g: number, b: number): THREE.Color => new THREE.Color().setRGB(r, g, b);
const CLOTH: SailColors = [lin(0.88, 0.86, 0.8), lin(0.75, 0.13, 0.012), lin(0.012, 0.02, 0.07)];

/** Weight-shift microlight: a flex wing with a three-wheeled carriage slung under it. */
export class TrikeModel {
  readonly object = new THREE.Group();
  /** Turns about the hang bolt. */
  readonly wing = new THREE.Group();
  readonly frame: ControlFrame;
  readonly sail: Sail;
  private readonly joint = new HangPoint(MAST_FOOT.clone().sub(MAST_TOP).normalize());
  private readonly fork = new THREE.Group();
  private readonly wheels: THREE.Group[] = [];

  constructor() {
    const { add, rod } = assembler(this.object);
    // Wing: the same kind of sail as a hang glider, with a stouter frame.
    this.frame = buildFrame(0.72);
    const sail = (this.sail = buildSail(CLOTH));
    this.wing.position.copy(HANG);
    sail.object.position.y = this.frame.object.position.y = RISE;
    this.wing.add(sail.object, this.frame.object);
    this.object.add(this.wing);

    const alu = metal(0xb9bec4, 0.3), black = metal(0x24282d, 0.5), steel = metal(0x8d9298);
    // Mast, keel and front strut form a triangle; the mast goes behind the pilot.
    rod(MAST_FOOT, MAST_TOP, 0.028, alu);
    rod(v3(0, -0.56, 0.9), v3(0, -0.58, -1.2), 0.028, alu);
    const up = MAST_TOP.clone().sub(MAST_FOOT).normalize();
    this.object.add(collar(mastAt(HANG.y - 0.24), up, STRUT[0], 0.028, STRUT[1]));
    rod(...STRUT, 0.02, alu);
    // Rubber boot where the strut goes into the nose.
    for (let t = 0; t < 1; t += 0.005) {
      const p = STRUT[0].clone().lerp(STRUT[1], t), r = ringAt(POD, p.z);
      if (p.y < r.y + r.h) continue;
      const dir = STRUT[1].clone().sub(STRUT[0]).normalize(), boot = add(new THREE.CylinderGeometry(0.023, 0.046, 0.07, 24), plastic(0x17191c, 0.85));
      boot.position.copy(p).addScaledVector(dir, 0.01);
      boot.quaternion.setFromUnitVectors(v3(0, 1, 0), dir);
      break;
    }
    this.wing.add(this.joint.clamp);
    for (const g of [this.joint.block, this.joint.fork]) { g.position.copy(HANG); this.object.add(g); }

    const { paint } = hullMaterials({ top: 0xf0efea, band: 0xf26a1b, belly: 0x15233c, inside: 0x2a2e33, edge: '-.43 - .05 * p.z', width: 0.035, window: 'p.y > -.33 && p.z > -.82 && p.z < .5' });
    add(loft(POD, 80, 56), paint);
    add(new THREE.SphereGeometry(0.0315, 20, 14), gelcoat(0x15233c)).position.set(0, POD[0]!.y, POD[0]!.z + 0.004);
    this.screen();

    const chair = seat(0x23282e, 0.4);
    chair.position.copy(SEAT);
    this.object.add(chair);

    // Main gear with spats, nose fork steered by the feet.
    const G = -0.95 + 0.2, white = gelcoat(0xf0efea);
    const spat = loft([{ z: -0.34, y: 0, w: 0.02, h: 0.02, n: 2 }, { z: -0.22, y: 0.01, w: 0.085, h: 0.13, n: 2.2 }, { z: 0, y: 0.03, w: 0.1, h: 0.17, n: 2.4 }, { z: 0.3, y: 0.06, w: 0.05, h: 0.09, n: 2 }, { z: 0.5, y: 0.08, w: 0.01, h: 0.015, n: 2 }], 24, 20);
    for (const s of [-1, 1]) {
      const w = wheel(0.2, 0.13), hub = v3(s * 0.86, G, 0.48);
      w.position.copy(hub);
      this.wheels.push(w);
      add(spat, white).position.set(hub.x, hub.y + 0.04, hub.z);
      this.object.add(w);
      rod(v3(s * 0.1, -0.56, 0.55), hub, 0.03, alu);
      const lug = mastAt(-0.02);
      if (s > 0) this.object.add(bolt(lug.clone().setX(-0.07), lug.clone().setX(0.07), 0.009, steel));
      rod(lug.setX(s * 0.052), hub, 0.018, alu);
      rod(v3(0, -0.57, -0.25), hub, 0.016, alu);
    }
    this.fork.position.set(0, -0.58, -1.18);
    const nose = wheel(0.19, 0.12);
    nose.position.set(0, G + 0.58 - 0.01, -0.07);
    this.wheels.push(nose);
    this.fork.add(nose);
    add(spat, white, this.fork).position.set(0, G + 0.62, -0.07);
    for (const s of [-1, 1]) rod(v3(s * 0.08, 0.05, 0), v3(s * 0.08, G + 0.58, -0.07), 0.013, steel, this.fork);
    rod(v3(-0.3, 0.08, 0.02), v3(0.3, 0.08, 0.02), 0.014, black, this.fork); // foot bar
    this.object.add(this.fork);

    this.engine(add, rod);
  }

  private screen(): void {
    const m = glass();
    m.opacity = 0.22;
    const g = new THREE.CylinderGeometry(0.2, 0.32, 0.46, 28, 6, true, Math.PI - 1.15, 2.3);
    const b = new THREE.Mesh(g, m);
    b.scale.z = 0.9;
    b.position.set(0, -0.07, -0.68);
    b.rotation.x = 0.5;
    b.renderOrder = 3;
    this.object.add(b);
  }

  private engine(add: (g: THREE.BufferGeometry, m: THREE.Material, p?: THREE.Object3D) => THREE.Mesh, rod: (a: THREE.Vector3, b: THREE.Vector3, r: number, m: THREE.Material) => void): void {
    const block = metal(0x55595e, 0.55), fin = metal(0x9da2a7, 0.45), black = plastic(0x1a1c1f, 0.6), hot = metal(0x8a7f74, 0.5);
    const at = (m: THREE.Mesh, x: number, y: number, z: number): THREE.Mesh => { m.position.set(x, y, z); return m; };
    at(add(new THREE.BoxGeometry(0.26, 0.24, 0.42), block), 0, -0.05, 0.84);
    // Flat four: two cooled cylinders on each side.
    for (const s of [-1, 1]) for (const z of [0.74, 0.94]) {
      at(add(new THREE.CylinderGeometry(0.058, 0.058, 0.2, 16).rotateZ(Math.PI / 2), block), s * 0.21, -0.04, z);
      for (let i = 0; i < 6; i++) at(add(new THREE.CylinderGeometry(0.078, 0.078, 0.007, 18).rotateZ(Math.PI / 2), fin), s * (0.15 + i * 0.022), -0.04, z);
      at(add(new THREE.BoxGeometry(0.05, 0.13, 0.13), black), s * 0.31, -0.04, z);
      rod(v3(s * 0.2, -0.1, z), v3(s * 0.12, -0.27, 0.9), 0.016, hot);
    }
    at(add(new THREE.CapsuleGeometry(0.075, 0.34, 6, 16).rotateZ(Math.PI / 2), hot), 0, -0.3, 0.92);
    at(add(new THREE.CylinderGeometry(0.09, 0.09, 0.14, 20).rotateX(Math.PI / 2), block), 0, 0.03, 1.1);
    at(add(new THREE.BoxGeometry(0.3, 0.05, 0.2), black), 0, 0.13, 0.8);
    // Carburettors between the block and the air box.
    for (const x of [-0.07, 0.07]) at(add(new THREE.CylinderGeometry(0.026, 0.03, 0.07, 16), fin), x, 0.088, 0.8);
    // Tank behind the seat.
    const tank = at(add(new THREE.CapsuleGeometry(0.14, 0.3, 6, 18).rotateZ(Math.PI / 2), new THREE.MeshPhysicalMaterial({ color: 0xe9e4d2, roughness: 0.35 })), 0, -0.36, 0.42);
    tank.castShadow = true;
    for (const s of [-1, 1]) rod(v3(s * 0.1, -0.16, 0.7), v3(0, -0.3 + 0.32, 0.45), 0.015, metal(0xb9bec4));
  }

  /** Flat face for the instruments, on top of the pod. */
  static panel(): THREE.Mesh {
    const r = ringAt(POD, -0.8), shape = new THREE.Shape(), p = new THREE.Vector3();
    for (let i = 0; i <= 40; i++) {
      onRing({ ...r, y: r.y + 0.1, h: r.h * 1.05, w: r.w * 0.8 }, (i / 40) * Math.PI, p);
      if (i) shape.lineTo(p.x, Math.max(-0.32, p.y)); else shape.moveTo(p.x, Math.max(-0.32, p.y));
    }
    const m = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: 0.04, bevelEnabled: false }), cloth(0x1b1e22, 0.7));
    m.castShadow = m.receiveShadow = true;
    return m;
  }

  /** Tilt the wing: pitch and roll in the joint on the mast. */
  tilt(pitch: number, roll: number): void {
    this.wing.rotation.set(pitch, 0, roll, 'ZXY');
    this.joint.block.rotation.z = roll;
  }
  /** Where a hand rests on the bar, in the carriage's space. */
  barGrip(side: 1 | -1, out: THREE.Vector3): THREE.Vector3 {
    out.copy(this.frame.barGrip(side)).y += RISE;
    return out.applyEuler(this.wing.rotation).add(HANG);
  }

  /** Free space between the control bar and the front strut, m; negative when they cross. */
  get barClearance(): number {
    const bar = this.barGrip(1, new THREE.Vector3()).add(this.barGrip(-1, new THREE.Vector3())).multiplyScalar(0.5);
    const along = STRUT[1].clone().sub(STRUT[0]).normalize(), from = bar.sub(STRUT[0]);
    const ahead = from.z - along.z * from.dot(along);
    return Math.sign(ahead) * from.addScaledVector(along, -from.dot(along)).length() - 0.04;
  }

  roll(distance: number): void { for (const w of this.wheels) w.rotation.x -= distance / 0.2; }
  steer(angle: number): void { this.fork.rotation.y = -angle; }
}
