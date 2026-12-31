import * as THREE from 'three';
import { assembler } from '../../common/build/assembly';
import { clamp } from '@/core/math';
import { hullMaterials } from '../../common/aircraft/hullPaint';
import { loft, wingPanel, type Ring } from '../../common/build/loft';
import { cloth, gelcoat, metal, plastic, v3 } from '../../common/build/materials';
import { seat, wheel } from '../../common/aircraft/microlight';

/** Rotor head in the body's space: well above, and a little behind, the centre of gravity. */
export const HUB = v3(0, 1.72, 0.2);
export const ROTOR_RADIUS = 4.2;
export const SEAT = v3(0, -0.3, -0.62);
/** Closed cabin that swells over two heads and closes again around the engine. */
const BODY: readonly Ring[] = [
  { z: -2.14, y: -0.44, w: 0.03, h: 0.03, n: 2 }, { z: -2.02, y: -0.43, w: 0.13, h: 0.11, n: 2 }, { z: -1.65, y: -0.36, w: 0.27, h: 0.24, n: 2.2 }, { z: -1.25, y: -0.21, w: 0.35, h: 0.42, n: 2.3 },
  { z: -0.8, y: -0.03, w: 0.39, h: 0.62, n: 2.4 }, { z: -0.35, y: 0.06, w: 0.405, h: 0.73, n: 2.45 }, { z: 0.1, y: 0.07, w: 0.4, h: 0.74, n: 2.45 }, { z: 0.5, y: 0.03, w: 0.36, h: 0.64, n: 2.4 },
  { z: 0.85, y: 0, w: 0.28, h: 0.44, n: 2.3 }, { z: 1.12, y: 0.02, w: 0.18, h: 0.25, n: 2.1 }, { z: 1.26, y: 0.02, w: 0.1, h: 0.12, n: 2 },
];
/** Tail booms: how far out they run, clear of the propeller, and where they start and end. */
const BOOM = { x: 0.78, front: v3(0, -0.66, 0.05), rear: v3(0, -0.42, 3.05) } as const;
/** Lower edge of the windows. */
const SILL = '-.06 + .07 * p.z';

/**
 * Closed two-seat autogyro, one behind the other, with a hundred-horsepower boxer driving a propeller between two
 * slim booms that carry the tail. A design of its own; weights and performance follow the common machines of this class.
 */
export class GyroModel {
  readonly object = new THREE.Group();
  readonly stick = new THREE.Group();
  readonly lever = new THREE.Group();
  /** Tilts with the stick; the blades teeter and spin inside it. */
  private readonly head = new THREE.Group();
  private readonly teeter = new THREE.Group();
  private readonly spinner = new THREE.Group();
  private readonly disc: THREE.Mesh;
  private readonly rudders: THREE.Group[] = [];
  private readonly fork = new THREE.Group();
  private readonly wheels: THREE.Group[] = [];
  private readonly glazing: THREE.Material;

  constructor() {
    const { add, rod } = assembler(this.object);
    const at = (m: THREE.Mesh, x: number, y: number, z: number): THREE.Mesh => { m.position.set(x, y, z); return m; };
    const yellow = 0xf2b412, petrol = 0x0d5566, black = plastic(0x1b1d20, 0.6), steel = metal(0xa9aeb4, 0.35), white = gelcoat(0xf1f1ec), blue = gelcoat(petrol);
    // One long canopy with a hoop between the seats, and solid nose, belly and engine bay.
    const { paint, panes } = hullMaterials({
      top: petrol, band: yellow, belly: 0xf1f1ec, inside: 0x2c3035, edge: '-.3 + .1 * p.z', width: 0.018,
      window: `p.y > ${SILL} && p.z > -1.5 + .35 * max(p.y, 0.) && p.z < .44 - .95 * max(p.y - .3, 0.) && abs(p.z + .16 - .12 * p.y) > .022`,
    });
    const hull = loft(BODY, 120, 72);
    add(hull, paint);
    panes.opacity = 0.2;
    this.glazing = panes;
    const glassed = new THREE.Mesh(hull, panes);
    glassed.renderOrder = 3;
    this.object.add(glassed);

    // Mast in a streamlined fairing, leaning forward to the rotor head.
    const pylon = new THREE.Group();
    pylon.position.set(0, 0.5, 0.24);
    pylon.rotation.x = -0.2;
    const sheath = new THREE.Group();
    sheath.rotation.z = Math.PI / 2;
    add(wingPanel({ x0: 0.24, x1: 1.05, chord: 0.36, thick: 0.26 }), blue, sheath);
    pylon.add(sheath);
    this.object.add(pylon);
    // The mast itself goes down behind the rear seat to the keel.
    rod(v3(0, 0.76, 0.35), v3(0, -0.45, 0.6), 0.03, steel);
    rod(v3(0, 1.45, 0.22), v3(0, 1.57, 0.2), 0.034, steel);
    add(new THREE.BoxGeometry(0.13, 0.1, 0.16), black).position.set(0, 1.58, 0.2);

    // Engine bay: scoops for the coolers, the exhaust, and the gearbox the propeller sits on.
    for (const s of [-1, 1]) {
      const scoop = add(loft([{ z: 0, y: 0, w: 0.055, h: 0.1, n: 3 }, { z: 0.12, y: 0, w: 0.075, h: 0.13, n: 3 }, { z: 0.42, y: 0, w: 0.012, h: 0.05, n: 2.4 }], 20, 24), blue);
      at(scoop, s * 0.372, 0.04, 0.56).rotation.y = -s * 0.2;
      const mouth = add(new THREE.CircleGeometry(1, 28).rotateY(Math.PI), black);
      at(mouth, s * 0.372, 0.04, 0.557).scale.set(0.05, 0.094, 1);
    }
    const hot = metal(0x877c70, 0.45);
    at(add(new THREE.CapsuleGeometry(0.075, 0.34, 8, 20).rotateZ(Math.PI / 2), hot), 0, -0.44, 0.92);
    for (const s of [-1, 1]) rod(v3(s * 0.11, -0.3, 0.8), v3(s * 0.1, -0.44, 0.92), 0.02, hot);
    rod(v3(0.2, -0.44, 0.94), v3(0.25, -0.47, 1.12), 0.024, hot);
    rod(v3(0, 0.02, 1.2), v3(0, 0.03, 1.37), 0.05, steel);

    // Seats: pilot in front, an empty one behind and a little higher.
    for (const [y, z] of [[SEAT.y, SEAT.z], [SEAT.y + 0.09, SEAT.z + 0.78]] as const) { const c = seat(0x23262b, 0.42); c.position.set(0, y, z); this.object.add(c); }

    // Instrument panel under a hood.
    const shape = new THREE.Shape();
    for (let i = 0; i <= 40; i++) {
      const a = (i / 40) * Math.PI, x = 0.285 * Math.cos(a), y = Math.max(-0.24, -0.2 + 0.245 * Math.sin(a) ** 0.8);
      if (i) shape.lineTo(x, y); else shape.moveTo(x, y);
    }
    add(new THREE.ExtrudeGeometry(shape, { depth: 0.05, bevelEnabled: false }), black).position.z = -1.32;
    add(new THREE.CylinderGeometry(0.29, 0.27, 0.13, 36, 1, true, Math.PI * 0.5, Math.PI).rotateX(-Math.PI / 2).scale(1, 0.88, 1), plastic(0x141619, 0.9)).position.set(0, -0.2, -1.24);

    // Two booms with a fin and rudder each, tied together by the stabiliser on top.
    const spar = BOOM.rear.clone().sub(BOOM.front), tail = new THREE.Group();
    tail.position.set(0, BOOM.rear.y, BOOM.rear.z - 0.62);
    this.object.add(tail);
    for (const s of [-1, 1]) {
      const boom = add(new THREE.CylinderGeometry(0.03, 0.05, spar.length(), 24), white);
      boom.position.copy(BOOM.front).addScaledVector(spar, 0.5).setX(s * BOOM.x);
      boom.quaternion.setFromUnitVectors(v3(0, 1, 0), spar.clone().normalize());
      const cap = add(new THREE.SphereGeometry(0.05, 20, 14).scale(1, 1, 2.6), white);
      cap.position.copy(BOOM.front).setX(s * BOOM.x);
      const fin = new THREE.Group(), hinge = new THREE.Group(), chord = 0.6;
      fin.position.x = s * BOOM.x;
      fin.rotation.z = Math.PI / 2;
      add(wingPanel({ x0: -0.2, x1: 0.98, chord, thick: 0.1, to: 0.58 }), blue, fin);
      hinge.position.z = chord * 0.59;
      add(wingPanel({ x0: -0.16, x1: 0.93, chord, thick: 0.1, from: 0.59 }), gelcoat(yellow), hinge);
      fin.add(hinge);
      this.rudders.push(hinge);
      tail.add(fin);
    }
    add(wingPanel({ x0: -BOOM.x - 0.16, x1: BOOM.x + 0.16, chord: 0.46, thick: 0.1 }), white, tail).position.set(0, 0.98, 0.06);

    // Undercarriage.
    const G = -0.95 + 0.2, TRACK = 0.99;
    const spat = loft([{ z: -0.34, y: 0, w: 0.02, h: 0.02, n: 2 }, { z: -0.22, y: 0.01, w: 0.085, h: 0.13, n: 2.2 }, { z: 0, y: 0.03, w: 0.1, h: 0.17, n: 2.4 }, { z: 0.3, y: 0.06, w: 0.05, h: 0.09, n: 2 }, { z: 0.5, y: 0.08, w: 0.01, h: 0.015, n: 2 }], 24, 20);
    for (const s of [-1, 1]) {
      const wh = wheel(0.2, 0.13);
      wh.position.set(s * TRACK, G, 0.42);
      this.wheels.push(wh);
      this.object.add(wh);
      at(add(spat, white), s * TRACK, G + 0.04, 0.42);
      // Sprung legs of glass fibre, which carry the booms as well.
      const leg = new THREE.Group();
      leg.position.set(s * 0.16, -0.56, 0.24);
      leg.rotation.z = -s * 0.2;
      add(wingPanel({ x0: 0, x1: s * 0.8, chord: 0.3, thick: 0.17 }), white, leg);
      this.object.add(leg);
    }
    this.fork.position.set(0, -0.5, -1.5);
    const nose = wheel(0.18, 0.11);
    nose.position.set(0, G + 0.48, -0.04);
    this.wheels.push(nose);
    this.fork.add(nose);
    for (const s of [-1, 1]) rod(v3(s * 0.075, 0.1, 0), v3(s * 0.075, G + 0.48, -0.04), 0.013, steel, this.fork);
    this.object.add(this.fork);

    // Controls.
    const grip = plastic(0x141619, 0.7);
    this.stick.position.set(0, -0.56, SEAT.z - 0.42);
    rod(v3(0, 0, 0), v3(0, 0.42, 0.06), 0.012, steel, this.stick);
    rod(v3(0, 0.4, 0.057), v3(0, 0.53, 0.07), 0.02, grip, this.stick);
    this.lever.position.set(-0.29, -0.3, SEAT.z - 0.32);
    rod(v3(0, 0, 0), v3(0, 0.15, 0), 0.008, steel, this.lever);
    const knob = add(new THREE.SphereGeometry(0.024, 14, 10), plastic(0xc4262b), this.lever);
    knob.position.y = 0.16;
    this.object.add(this.stick, this.lever);

    // Rotor: two blades on a see-saw hinge.
    this.head.position.copy(HUB);
    this.object.add(this.head);
    rod(v3(0, -0.12, 0.02), v3(0, 0.05, 0), 0.03, steel, this.head);
    this.head.add(this.teeter);
    this.teeter.add(this.spinner);
    const blade = cloth(0xd9dadb, 0.4), mark = cloth(yellow, 0.5);
    add(new THREE.BoxGeometry(0.9, 0.03, 0.07), metal(0x7d8288), this.spinner);
    for (const s of [-1, 1]) at(add(new THREE.BoxGeometry(0.16, 0.046, 0.11), steel, this.spinner), s * 0.4, 0.004, 0);
    for (const s of [-1, 1]) {
      const b = new THREE.Group();
      b.rotation.y = s < 0 ? Math.PI : 0;
      const half = new THREE.Group();
      half.rotation.z = 0.045; // coning
      half.position.x = 0.36;
      add(wingPanel({ x0: 0, x1: ROTOR_RADIUS - 0.75, chord: 0.2, thick: 0.12 }), blade, half).position.z = -0.06;
      add(wingPanel({ x0: ROTOR_RADIUS - 0.75, x1: ROTOR_RADIUS - 0.36, chord: 0.2, thick: 0.12 }), mark, half).position.z = -0.06;
      b.add(half);
      this.spinner.add(b);
    }
    this.disc = new THREE.Mesh(new THREE.RingGeometry(0.6, ROTOR_RADIUS, 72, 1).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
      uniforms: { uAngle: { value: 0 }, uBlur: { value: 0 } },
      vertexShader: 'varying vec3 vP; void main() { vP = position; gl_Position = projectionMatrix * (modelViewMatrix * vec4(position, 1.)); }',
      // Each blade leaves a fading wedge behind it.
      fragmentShader: `varying vec3 vP; uniform float uAngle, uBlur;
        void main() {
          float r = length(vP.xz), a = fract((atan(-vP.z, vP.x) - uAngle) / 3.14159265 + 1.);
          float tail = pow(a, 5.) * .5 + .1;
          float tip = smoothstep(3.78, 3.84, r);
          gl_FragColor = vec4(mix(vec3(.62, .64, .66), vec3(.95, .68, .06), tip), uBlur * tail * (.45 + .4 * tip));
          #include <colorspace_fragment>
        }`,
    }));
    this.disc.renderOrder = 4;
    this.teeter.add(this.disc);
  }

  /** Seen from the seat the canopy is all but invisible. */
  inside(on: boolean): void { this.glazing.opacity = on ? 0.05 : 0.2; }
  roll(distance: number): void { for (const w of this.wheels) w.rotation.x -= distance / 0.2; }

  /** Stick right and back positive; `tiltRight`/`tiltBack` are the rotor head angles; `flap` the blow-back of the disc. */
  pose(x: number, y: number, rudder: number, throttle: number, tiltRight: number, tiltBack: number, flap: number, angle: number, omega: number): void {
    this.stick.rotation.set(y * 0.3, 0, -x * 0.25);
    this.lever.rotation.x = 0.55 - throttle * 1.0;
    for (const r of this.rudders) r.rotation.x = rudder * 0.45;
    this.fork.rotation.y = -rudder * 0.4;
    this.head.rotation.set(tiltBack, 0, -tiltRight);
    this.teeter.rotation.x = flap;
    this.spinner.rotation.y = angle;
    const u = (this.disc.material as THREE.ShaderMaterial).uniforms;
    u.uAngle!.value = angle;
    u.uBlur!.value = clamp((omega - 6) / 18);
  }
}
