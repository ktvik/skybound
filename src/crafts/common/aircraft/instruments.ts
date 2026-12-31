import * as THREE from 'three';
import { clamp, damp, TAU } from '@/core/math';
import type { RigidBody } from '@/flight/aero';

const RADIUS = 0.031;

export interface PanelPlace {
  /** Middle of the panel in the craft's space, and its lean, rad. */
  at: THREE.Vector3;
  tilt: number;
  scale?: number;
  /** Where the yaw string is taped on, if there is one. */
  wool?: THREE.Vector3;
  /** Adds a rev counter for an engine or rotor. */
  revs?: { max: number; step: number; label: string };
}

interface Dial { needle: THREE.Object3D; angle(value: number): number }

function face(draw: (g: CanvasRenderingContext2D) => void, label: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d')!;
  g.fillStyle = '#0b0d10';
  g.beginPath(); g.arc(128, 128, 128, 0, TAU); g.fill();
  g.strokeStyle = g.fillStyle = '#f2f3ee';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  draw(g);
  g.font = '600 21px sans-serif';
  g.fillText(label, 128, 176);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** Marks along an arc. Angles run clockwise from the top. */
function scale(g: CanvasRenderingContext2D, steps: number, major: number, angle: (i: number) => number, text: (i: number) => string): void {
  for (let i = 0; i <= steps; i++) {
    const a = angle(i), big = i % major === 0, s = Math.sin(a), c = -Math.cos(a);
    g.lineWidth = big ? 6 : 3;
    g.beginPath(); g.moveTo(128 + s * 118, 128 + c * 118); g.lineTo(128 + s * (big ? 98 : 106), 128 + c * (big ? 98 : 106)); g.stroke();
    if (big && text(i)) { g.font = '700 26px sans-serif'; g.fillText(text(i), 128 + s * 76, 128 + c * 76); }
  }
}

/** Working airspeed indicator, altimeter and variometer, and the yaw string on the canopy. */
export class Instruments {
  readonly object = new THREE.Group();
  private readonly speed: Dial;
  private readonly altitude: Dial;
  private readonly thousands: Dial;
  private readonly climb: Dial;
  private readonly string = new THREE.Group();
  private readonly revs: Dial | null;
  private vario = 0;
  private clock = 0;

  constructor(place: PanelPlace) {
    const panel = new THREE.Group();
    panel.position.copy(place.at);
    panel.rotation.x = place.tilt;
    panel.scale.setScalar(place.scale ?? 1);
    this.object.add(panel);
    const bezel = new THREE.MeshStandardMaterial({ color: 0x15171a, roughness: 0.6 });
    const dial = (x: number, y: number, map: THREE.Texture): THREE.Group => {
      const g = new THREE.Group();
      g.position.set(x, y, 0.004);
      const plate = new THREE.Mesh(new THREE.CircleGeometry(RADIUS, 40), new THREE.MeshStandardMaterial({ map, roughness: 0.5, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0.12 }));
      const ring = new THREE.Mesh(new THREE.TorusGeometry(RADIUS + 0.001, 0.0028, 10, 40), bezel);
      g.add(plate, ring);
      panel.add(g);
      return g;
    };
    const hand = (on: THREE.Group, length: number, width: number, angle: (v: number) => number): Dial => {
      const needle = new THREE.Group();
      const blade = new THREE.Mesh(new THREE.PlaneGeometry(width, length), new THREE.MeshBasicMaterial({ color: 0xf4f4ee }));
      blade.position.set(0, length * 0.42, 0.0016);
      needle.add(blade);
      on.add(needle);
      return { needle, angle };
    };
    const kmh = (v: number): number => (clamp(v, 0, 260) / 260) * 5.6;
    const mps = (v: number): number => -Math.PI / 2 + (clamp(v, -5, 5) / 5) * 2.4;
    this.speed = hand(dial(-0.047, -0.03, face((g) => scale(g, 26, 5, (i) => kmh(i * 10), (i) => String(i * 10)), 'km/h')), 0.026, 0.0022, kmh);
    const alt = dial(0.047, -0.03, face((g) => scale(g, 50, 5, (i) => (i / 50) * TAU, (i) => (i < 50 ? String(i / 5) : '')), 'm'));
    this.thousands = hand(alt, 0.016, 0.0036, (v) => (v / 10000) * TAU);
    this.altitude = hand(alt, 0.027, 0.002, (v) => ((v % 1000) / 1000) * TAU);
    this.climb = hand(dial(0, 0.03, face((g) => scale(g, 20, 4, (i) => mps((i - 10) / 2), (i) => String(Math.abs((i - 10) / 2))), 'm/s')), 0.026, 0.0022, mps);

    const r = place.revs;
    const turn = (v: number): number => -2.3 + clamp(v / (r?.max ?? 1), 0, 1.05) * 4.6;
    this.revs = r ? hand(dial(0.094, 0.03, face((g) => scale(g, r.max / r.step, 2, (i) => turn(i * r.step), (i) => String((i * r.step) / 100)), r.label)), 0.026, 0.0022, turn) : null;

    // A bit of red wool taped to the canopy: still the best slip indicator there is.
    const wool = new THREE.Mesh(new THREE.CylinderGeometry(0.0012, 0.0008, 0.09, 6).rotateX(Math.PI / 2).translate(0, 0, 0.045), new THREE.MeshStandardMaterial({ color: 0xc81e14, roughness: 0.9 }));
    this.string.add(wool);
    if (place.wool) this.string.position.copy(place.wool);
    else this.string.visible = false;
    this.string.rotation.order = 'YXZ';
    this.object.add(this.string);
  }

  update(dt: number, body: RigidBody, revs = 0): void {
    this.clock += dt;
    this.vario = damp(this.vario, body.velocity.y, 1.6, dt);
    const show = (d: Dial, v: number): void => { d.needle.rotation.z = -d.angle(v); };
    show(this.speed, body.airspeed * 3.6);
    show(this.altitude, body.position.y);
    show(this.thousands, body.position.y);
    show(this.climb, this.vario);
    if (this.revs) show(this.revs, revs);
    const blown = clamp(body.airspeed / 8);
    this.string.rotation.set(-0.2, blown * (clamp(body.beta * 1.6, -1.2, 1.2) + 0.05 * Math.sin(this.clock * 31) * Math.sin(this.clock * 7.3)), 0);
  }
}
