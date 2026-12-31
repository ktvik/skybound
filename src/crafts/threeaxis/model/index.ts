import * as THREE from 'three';
import { type Add, assembler } from '../../common/build/assembly';
import { TAU } from '@/core/math';
import { loft, onRing, ringAt, wingPanel, type Ring } from '../../common/build/loft';
import { hullMaterials } from '../../common/aircraft/hullPaint';
import { cloth, gelcoat, metal, plastic, tube, v3 } from '../../common/build/materials';
import { seat, wheel } from '../../common/aircraft/microlight';

/** Cabin and tail boom, nose to tail. Origin is the centre of gravity. */
const HULL: readonly Ring[] = [
  { z: -1.98, y: -0.03, w: 0.12, h: 0.12, n: 2 }, { z: -1.9, y: -0.05, w: 0.27, h: 0.22, n: 2.3 }, { z: -1.6, y: -0.08, w: 0.41, h: 0.33, n: 2.6 },
  { z: -1.1, y: -0.12, w: 0.5, h: 0.355, n: 2.9 }, { z: -0.92, y: -0.1, w: 0.54, h: 0.39, n: 3 }, { z: -0.42, y: 0.08, w: 0.57, h: 0.61, n: 3.4 }, { z: 0.35, y: 0.08, w: 0.57, h: 0.61, n: 3.4 },
  { z: 0.95, y: 0.13, w: 0.43, h: 0.48, n: 3 }, { z: 1.6, y: 0.22, w: 0.2, h: 0.24, n: 2.4 }, { z: 2.4, y: 0.27, w: 0.1, h: 0.12, n: 2 }, { z: 4.05, y: 0.3, w: 0.06, h: 0.08, n: 2 },
];
const WING = { y: 0.68, z: -0.5, chord: 1.32, half: 4.7 } as const;
const FLOOR = -0.5;
/** Seat of the pilot; the passenger sits mirrored. */
export const SEAT = v3(-0.27, -0.26, 0.08);
const STICK = v3(-0.27, FLOOR + 0.02, -0.36);

interface Surface { pivot: THREE.Object3D; axis: 'x' | 'y' }

/** High-wing two-seater of composite, tube and fabric, modelled in code. */
export class ThreeAxisModel {
  readonly object = new THREE.Group();
  private readonly flaps: Surface[] = [];
  private readonly ailerons: Surface[] = [];
  private readonly elevator: Surface;
  private readonly rudder: Surface;
  readonly stick = new THREE.Group();
  readonly lever = new THREE.Group();
  private readonly windows: THREE.MeshPhysicalMaterial;
  private readonly wheels: THREE.Group[] = [];

  constructor() {
    const white = gelcoat(0xf3f3ef), red = gelcoat(0xc4262b), navy = gelcoat(0x1d2c46);
    const { paint, panes } = hullMaterials({
      top: 0xf3f3ef, band: 0x1d2c46, belly: 0xc4262b, inside: 0x3a4048, edge: '-.12 + p.z * .09 + .03 * p.z * p.z', width: 0.055,
      window: 'p.z > -.94 && p.z < .93 && p.y > .05 && p.y < .625 && !(p.z > -.45 && p.z < -.4) && !(p.z > .41 && p.z < .47)',
    });
    this.windows = panes;
    this.windows.opacity = 0.2;
    const { add } = assembler(this.object);
    const skin = loft(HULL, 90, 64);
    add(skin, paint);
    const g = add(skin, this.windows);
    g.castShadow = false;
    g.renderOrder = 3;

    this.wing(white, red, add);
    // Tail.
    const tail = new THREE.Group();
    tail.position.set(0, 0.33, 3.45);
    this.object.add(tail);
    for (const s of [-1, 1]) add(wingPanel({ x0: 0, x1: s * 1.35, chord: 0.72, thick: 0.08, to: 0.56, round: 0.12 }), white, tail);
    const el = new THREE.Group();
    el.position.z = 0.72 * 0.57;
    for (const s of [-1, 1]) add(wingPanel({ x0: s * 0.05, x1: s * 1.35, chord: 0.72, thick: 0.08, from: 0.57, round: 0.1 }), red, el);
    tail.add(el);
    this.elevator = { pivot: el, axis: 'x' };
    const fin = new THREE.Group();
    fin.position.set(0, 0.3, 3.35);
    fin.rotation.z = Math.PI / 2;
    this.object.add(fin);
    add(wingPanel({ x0: 0, x1: 1.12, chord: 0.86, thick: 0.08, to: 0.55, round: 0.3 }), navy, fin);
    const rud = new THREE.Group();
    rud.position.z = 0.86 * 0.56;
    add(wingPanel({ x0: -0.12, x1: 1.12, chord: 0.86, thick: 0.08, from: 0.56, round: 0.25 }), red, rud);
    fin.add(rud);
    this.rudder = { pivot: rud, axis: 'x' };

    this.undercarriage(add);
    this.cabin(add);
  }

  private wing(white: THREE.Material, red: THREE.Material, add: Add): void {
    const { chord, half } = WING, spec = { chord, thick: 0.13, camber: 0.028 };
    const w = new THREE.Group();
    w.position.set(0, WING.y, WING.z);
    w.rotation.x = 0.035;
    this.object.add(w);
    add(wingPanel({ x0: -0.62, x1: 0.62, ...spec }), white, w);
    for (const s of [-1, 1]) {
      const side = new THREE.Group();
      side.rotation.z = s * 0.02;
      w.add(side);
      add(wingPanel({ x0: s * 0.62, x1: s * 3.85, ...spec, to: 0.755 }), white, side);
      add(wingPanel({ x0: s * 3.85, x1: s * half, ...spec, round: 0.35 }), red, side);
      const hinge = (x0: number, x1: number, m: THREE.Material): Surface => {
        const p = new THREE.Group();
        p.position.set(0, chord * 0.028 * 4 * 0.76 * 0.24 * 0.87, chord * 0.765);
        add(wingPanel({ x0: s * x0, x1: s * x1, ...spec, from: 0.765 }), m, p);
        side.add(p);
        return { pivot: p, axis: 'x' };
      };
      this.flaps.push(hinge(0.64, 2.2, white));
      this.ailerons.push(hinge(2.23, 3.83, white));
      // Lift struts, with the small jury strut that keeps them from flexing.
      const foot = v3(s * 0.53, -0.38, -0.02), head = v3(s * 2.55, WING.y + 0.01, WING.z + 0.38), rear = v3(s * 2.55, WING.y + 0.02, WING.z + 0.95);
      const m = plastic(0xe9e9e4, 0.4);
      for (const b of [head, rear]) { const t = tube(foot, b, 0.024, m, 10); t.castShadow = true; this.object.add(t); }
      this.object.add(tube(foot.clone().lerp(head, 0.6), v3(s * 1.75, WING.y, WING.z + 0.38), 0.009, m));
    }
  }

  private undercarriage(add: Add): void {
    const steel = metal(0x9aa0a6), white = gelcoat(0xf3f3ef);
    const spat = (x: number, y: number, z: number): void => {
      const m = add(loft([{ z: -0.3, y: 0, w: 0.02, h: 0.02, n: 2 }, { z: -0.2, y: 0.01, w: 0.085, h: 0.12, n: 2.2 }, { z: 0, y: 0.02, w: 0.095, h: 0.15, n: 2.4 }, { z: 0.25, y: 0.05, w: 0.05, h: 0.09, n: 2 }, { z: 0.42, y: 0.07, w: 0.01, h: 0.015, n: 2 }], 24, 20), white);
      m.position.set(x, y + 0.03, z);
      const w = wheel(0.19, 0.12);
      w.position.set(x, y, z);
      this.wheels.push(w);
      this.object.add(w);
    };
    const G = -0.95 + 0.19;
    for (const s of [-1, 1]) {
      spat(s * 0.88, G, 0.42);
      this.object.add(tube(v3(s * 0.4, -0.46, 0.3), v3(s * 0.88, G + 0.02, 0.42), 0.028, steel, 10));
    }
    spat(0, G, -1.35);
    this.object.add(tube(v3(0, -0.38, -1.5), v3(0, G + 0.02, -1.35), 0.026, steel, 10));
  }

  private cabin(add: Add): void {
    const dark = plastic(0x2a2e33, 0.8), trim = cloth(0x3d434a, 0.95);
    const floor = add(new THREE.BoxGeometry(0.72, 0.02, 1.25), trim);
    floor.position.set(0, FLOOR + 0.015, -0.2);
    const wall = add(new THREE.BoxGeometry(0.8, 0.75, 0.02), trim);
    wall.position.set(0, 0.0, 0.62);
    // Panel under a hood, shaped to the hull at that station.
    const cut = (z: number, low: number, high: number, depth: number, m: THREE.Material): THREE.Mesh => {
      const r = ringAt(HULL, z), shape = new THREE.Shape(), p = new THREE.Vector3();
      for (let i = 0; i <= 64; i++) {
        onRing(r, (i / 64) * TAU, p);
        const y = Math.min(high, Math.max(low, p.y));
        if (i) shape.lineTo(p.x * 0.985, y); else shape.moveTo(p.x * 0.985, y);
      }
      const b = add(new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false }), m);
      b.position.z = z;
      return b;
    };
    cut(-0.97, -0.6, 0.5, 0.01, dark); // firewall
    cut(-0.86, -0.2, 0.17, 0.03, dark);
    const hood = add(new THREE.CylinderGeometry(0.6, 0.6, 0.2, 40, 1, true, -0.8, 1.6).rotateX(Math.PI / 2), dark);
    hood.material = plastic(0x202328, 0.9);
    (hood.material as THREE.Material).side = THREE.DoubleSide;
    hood.scale.set(1.0, -0.2, 1);
    hood.position.set(0, 0.058, -0.87);
    // Radio stack and a map screen in the middle.
    const screen = add(new THREE.BoxGeometry(0.2, 0.13, 0.012), new THREE.MeshStandardMaterial({ color: 0x0c1410, roughness: 0.2, emissive: 0x1d4a3a, emissiveIntensity: 0.35 }));
    screen.position.set(0.1, 0.03, -0.826);
    for (const y of [-0.08, -0.13]) { const box = add(new THREE.BoxGeometry(0.17, 0.038, 0.014), new THREE.MeshStandardMaterial({ color: 0x111316, roughness: 0.4, emissive: 0x3a1c06, emissiveIntensity: 0.4 })); box.position.set(0.1, y, -0.826); }
    for (const s of [-1, 1]) {
      const chair = seat(0x39414b);
      chair.position.copy(SEAT).setX(s * -SEAT.x);
      this.object.add(chair);
      // Frames that carry the wing, just inside the glass.
      const tubeM = plastic(0xdfe0dc, 0.5);
      this.object.add(tube(v3(s * 0.5, 0.13, -0.86), v3(s * 0.5, 0.6, -0.43), 0.016, tubeM), tube(v3(s * 0.52, FLOOR, 0.44), v3(s * 0.52, 0.62, 0.44), 0.016, tubeM));
      for (const f of [-0.09, 0.09]) {
        const pedal = add(new THREE.BoxGeometry(0.08, 0.13, 0.02), metal(0x7d838a));
        pedal.position.set(s * 0.27 + f, FLOOR + 0.12, -0.9);
        pedal.rotation.x = -0.4;
      }
    }
    this.object.add(tube(v3(-0.5, 0.61, -0.43), v3(0.5, 0.61, -0.43), 0.016, plastic(0xdfe0dc, 0.5)));
    const rod = metal(0xb5babf), grip = plastic(0x16181b, 0.7);
    this.stick.position.copy(STICK);
    this.stick.add(tube(v3(0, 0, 0), v3(0, 0.36, 0.02), 0.011, rod), tube(v3(0, 0.33, 0.02), v3(0, 0.45, 0.03), 0.019, grip, 12));
    this.lever.position.set(-0.47, -0.1, -0.45);
    this.lever.add(tube(v3(0, 0, 0), v3(0, 0.13, 0), 0.007, rod));
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.022, 14, 10), plastic(0xc4262b));
    knob.position.y = 0.14;
    this.lever.add(knob);
    this.object.add(this.stick, this.lever);
  }

  inside(on: boolean): void { this.windows.opacity = on ? 0.05 : 0.2; }
  roll(distance: number): void { for (const w of this.wheels) w.rotation.x -= distance / 0.19; }

  /** Deflections, rad: aileron right stick positive, elevator nose-up positive, rudder right positive, flaps down positive. */
  pose(aileron: number, elevator: number, rudder: number, flap: number, throttle: number): void {
    this.ailerons.forEach((a, i) => { a.pivot.rotation.x = (i ? -1 : 1) * aileron + flap * 0.25; });
    for (const f of this.flaps) f.pivot.rotation.x = flap;
    this.elevator.pivot.rotation.x = -elevator;
    this.rudder.pivot.rotation.x = rudder;
    this.stick.rotation.set(elevator * 0.8, 0, -aileron * 0.7);
    this.lever.rotation.x = 0.5 - throttle * 1.0;
  }
}
