import * as THREE from 'three';
import { castShadows } from '@/core/three';
import { TAU } from '@/core/math';
import { Engine } from '../../common/aircraft/engine';
import { Burner } from './burner';
import { cloth, metal, plastic, tube, v3 } from '../../common/build/materials';

/** Outside measures of the basket, m. The origin is its middle. */
export const BASKET = { x: 0.68, z: 0.58, half: 0.55 } as const;
/** Corners of the burner frame, where the wires start. */
export const FRAME_Y = 1.62;
export const CORNERS = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, z]) => v3(x! * 0.6, FRAME_Y, z! * 0.5));
/** Where the propeller sits, behind the rear wall and clear of the ground. */
export const MOTOR = v3(0, 0.34, 1.02);
/** Where the line to the valve in the crown is made fast, by the front left upright. */
export const CLEAT = v3(-0.555, FRAME_Y - 0.26, -0.455);

/** Woven willow, drawn once: strands passing over and under stakes. */
function wicker(): { map: THREE.Texture; bump: THREE.Texture } {
  const c = document.createElement('canvas'), k = document.createElement('canvas');
  c.width = c.height = k.width = k.height = 256;
  const g = c.getContext('2d')!, b = k.getContext('2d')!;
  g.fillStyle = '#3d2712'; g.fillRect(0, 0, 256, 256);
  b.fillStyle = '#000'; b.fillRect(0, 0, 256, 256);
  const W = 32, H = 8;
  for (let j = 0; j < 256 / H; j++) for (let i = -1; i < 256 / W + 1; i++) {
    const x = i * W + (j % 2) * (W / 2), y = j * H, tone = 0.78 + 0.3 * Math.abs(Math.sin(i * 12.9 + j * 78.2));
    const s = g.createLinearGradient(x, 0, x + W, 0), h = b.createLinearGradient(x, 0, x + W, 0);
    for (const [t, v] of [[0, 0.35], [0.25, 0.85], [0.5, 1], [0.75, 0.85], [1, 0.35]] as const) {
      const q = v * tone;
      s.addColorStop(t, `rgb(${198 * q},${146 * q},${84 * q})`);
      h.addColorStop(t, `rgb(${255 * v},${255 * v},${255 * v})`);
    }
    g.fillStyle = s; g.fillRect(x + 1, y + 1, W - 2, H - 2);
    b.fillStyle = h; b.fillRect(x + 1, y + 1, W - 2, H - 2);
  }
  const make = (from: HTMLCanvasElement, srgb: boolean): THREE.Texture => {
    const t = new THREE.CanvasTexture(from);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(2, 2.4);
    t.anisotropy = 4;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  return { map: make(c, true), bump: make(k, false) };
}

/** Wicker basket with leather trim, gas bottles, padded uprights and a burner. */
export class Basket {
  readonly object = new THREE.Group();
  readonly burner = new Burner();
  /** Electric propeller hung on the rear wall; it swivels to push sideways too. */
  readonly motor: Engine | null = null;
  private readonly swivel = new THREE.Group();
  private readonly screen = document.createElement('canvas');
  private readonly display = new THREE.CanvasTexture(this.screen);
  private stale = 0;

  constructor(powered = false) {
    this.screen.width = 224; this.screen.height = 128;
    this.display.colorSpace = THREE.SRGBColorSpace;
    this.display.anisotropy = 4;
    const add = (g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh => {
      const b = new THREE.Mesh(g, m);
      b.position.set(x, y, z);
      b.castShadow = b.receiveShadow = true;
      this.object.add(b);
      return b;
    };
    const { x: X, z: Z, half: H } = BASKET, w = wicker();
    const weave = new THREE.MeshStandardMaterial({ map: w.map, bumpMap: w.bump, bumpScale: 2.2, roughness: 0.82 });
    const leather = cloth(0x3a2114, 0.55), suede = cloth(0x6b4a2c, 0.9);
    for (const s of [-1, 1]) {
      add(new THREE.BoxGeometry(X * 2 - 0.1, H * 2 - 0.08, 0.045), weave, 0, 0, s * (Z - 0.03));
      add(new THREE.BoxGeometry(0.045, H * 2 - 0.08, Z * 2 - 0.1), weave, s * (X - 0.03), 0, 0);
      for (const t of [-1, 1]) add(new THREE.CylinderGeometry(0.055, 0.055, H * 2 - 0.08, 14), weave, s * (X - 0.06), 0, t * (Z - 0.06));
    }
    add(new THREE.BoxGeometry(X * 2 - 0.06, 0.05, Z * 2 - 0.06), cloth(0x8a6a42, 0.9), 0, -H + 0.05, 0);
    // Rolled rim and scuff band.
    const loop = (y: number, r: number, grow: number, m: THREE.Material): void => {
      const pts: THREE.Vector3[] = [], c = 0.12, a = X - 0.03 + grow, b = Z - 0.03 + grow;
      for (const [cx, cz, from] of [[a - c, b - c, 0], [-a + c, b - c, 1], [-a + c, -b + c, 2], [a - c, -b + c, 3]] as const)
        for (let i = 0; i <= 4; i++) { const t = (from + i / 4) * Math.PI / 2; pts.push(v3(cx + Math.cos(t) * c, y, cz + Math.sin(t) * c)); }
      add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true, 'centripetal'), 72, r, 10, true), m);
    };
    loop(H - 0.02, 0.05, 0, leather);
    loop(-H + 0.09, 0.045, 0.01, suede);
    loop(-H + 0.03, 0.045, 0.01, suede);
    loop(0.12, 0.012, 0.012, leather);

    // Two gas bottles strapped in the corners, with hoses to the burner.
    const steel = metal(0xb9bec4, 0.3), black = plastic(0x1b1d20, 0.6), brass = metal(0xb08a3c, 0.3);
    for (const s of [-1, 1]) {
      const b = add(new THREE.CapsuleGeometry(0.15, 0.56, 8, 22), steel, s * 0.46, -0.14, 0.36);
      b.name = 'bottle';
      add(new THREE.CylinderGeometry(0.03, 0.03, 0.07, 12), brass, s * 0.46, 0.32, 0.36);
      add(new THREE.TorusGeometry(0.153, 0.012, 8, 28).rotateX(Math.PI / 2), leather, s * 0.46, -0.05, 0.36);
      const hose = new THREE.CatmullRomCurve3([v3(s * 0.46, 0.36, 0.36), v3(s * 0.54, 0.62, 0.42), v3(s * 0.57, 1.2, 0.45), v3(s * 0.4, 1.52, 0.3), v3(s * 0.15, FRAME_Y - 0.01, 0.05)]);
      add(new THREE.TubeGeometry(hose, 40, 0.011, 8), black);
    }

    // Padded uprights and the burner frame.
    for (const c of CORNERS) {
      const t = tube(v3(c.x, H - 0.05, c.z), c, 0.03, suede, 12);
      t.castShadow = true;
      this.object.add(t);
    }
    CORNERS.forEach((c, i) => this.object.add(tube(c, CORNERS[(i + 1) % 4]!, 0.018, steel, 10)));
    this.object.add(tube(v3(-0.6, FRAME_Y, 0), v3(0.6, FRAME_Y, 0), 0.016, steel, 10));
    this.burner.object.position.y = FRAME_Y;
    this.object.add(this.burner.object);
    add(new THREE.CapsuleGeometry(0.008, 0.07, 4, 8), brass, CLEAT.x - 0.008, CLEAT.y, CLEAT.z - 0.008);

    if (powered) this.motor = this.hang(black, steel);

    // Instrument box on the frame: height, climb and temperature.
    const box = add(new THREE.BoxGeometry(0.17, 0.11, 0.05), black, -0.36, H + 0.12, -Z + 0.06);
    box.rotation.x = -0.2;
    const face = add(new THREE.PlaneGeometry(0.14, 0.08), new THREE.MeshStandardMaterial({ map: this.display, emissiveMap: this.display, emissive: 0xffffff, emissiveIntensity: 0.35, roughness: 0.25 }), -0.36, H + 0.125, -Z + 0.087);
    face.rotation.x = -0.2;
  }

  /** Sizes follow the vectored thrust units made for small balloons: 10 kW, 1.4 m propeller, about 25 kg. */
  private hang(black: THREE.Material, steel: THREE.Material): Engine {
    const motor = new Engine({ thrust: 480, zero: 15, revs: 2100, radius: 0.7, blades: 2 }), { swivel } = this;
    const part = (g: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number): void => {
      const b = new THREE.Mesh(g, m);
      b.position.set(x, y, z);
      swivel.add(b);
    };
    swivel.position.set(...MOTOR.toArray());
    motor.object.position.z = 0.1;
    swivel.add(motor.object);
    part(new THREE.CylinderGeometry(0.1, 0.1, 0.12, 24).rotateX(Math.PI / 2), black, 0, 0, 0);
    // Cage that keeps lines and hands out of the propeller.
    for (const [r, t, z] of [[0.77, 0.014, 0.1], [0.77, 0.008, 0.2], [0.5, 0.005, 0.21], [0.25, 0.005, 0.21], [0.77, 0.008, 0], [0.45, 0.005, -0.01]] as const) part(new THREE.TorusGeometry(r, t, 6, 56), steel, 0, 0, z);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU, c = Math.cos(a), s = Math.sin(a);
      for (const z of [0, 0.2]) swivel.add(tube(v3(c * 0.09, s * 0.09, z), v3(c * 0.77, s * 0.77, z), 0.005, steel, 6));
      swivel.add(tube(v3(c * 0.77, s * 0.77, 0), v3(c * 0.77, s * 0.77, 0.2), 0.006, steel, 6));
    }
    const wall = BASKET.z, { y, z } = MOTOR;
    for (const h of [-0.18, 0.16]) for (const s of [-1, 1]) this.object.add(tube(v3(s * 0.3, h + 0.02, wall), v3(0, y + h * 0.4, z), 0.017, steel, 10));
    const pack = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.3, 0.14), black);
    pack.position.set(0, -0.3, wall + 0.07);
    this.object.add(pack, swivel);
    castShadows(swivel);
    return motor;
  }

  /** @param aim swivel of the propeller, rad */
  drive(dt: number, aim: number): void {
    if (!this.motor) return;
    this.swivel.rotation.y = aim;
    this.motor.spin(dt);
  }

  /** Refresh the instrument: height, climb and temperature at the crown. */
  read(dt: number, altitude: number, climb: number, celsius: number): void {
    if ((this.stale -= dt) > 0) return;
    this.stale = 0.25;
    const g = this.screen.getContext('2d')!;
    g.fillStyle = '#aebba6'; g.fillRect(0, 0, 224, 128);
    g.fillStyle = '#12180f';
    const row = (y: number, name: string, value: string, unit: string): void => {
      g.textAlign = 'left'; g.font = '600 18px sans-serif'; g.fillText(name, 10, y);
      g.textAlign = 'right'; g.font = '700 34px monospace'; g.fillText(value, 172, y + 3);
      g.textAlign = 'left'; g.font = '600 18px sans-serif'; g.fillText(unit, 178, y);
    };
    row(34, 'ALT', altitude.toFixed(0), 'm');
    row(76, 'VS', (climb >= 0 ? '+' : '') + climb.toFixed(1), 'm/s');
    row(117, 'ENV', celsius.toFixed(0), '°C');
    this.display.needsUpdate = true;
  }
}
