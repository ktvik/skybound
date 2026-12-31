import * as THREE from 'three';
import { assembler } from '../build/assembly';
import { geometryOf } from '@/core/three';
import { TAU } from '@/core/math';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { cloth, metal, v3 } from '../build/materials';

/** Skydiving rig worn on the torso: reserve above, main below, handles on the chest. */
export function buildContainer(accent: number): THREE.Group {
  const g = new THREE.Group();
  const dark = cloth(0x1d2026, 0.8), trim = cloth(accent, 0.75), steel = metal();
  const box = (w: number, h: number, d: number, r: number, m: THREE.Material, x: number, y: number, z: number, tilt = 0): THREE.Mesh => {
    const b = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 4, r), m);
    b.position.set(x, y, z);
    b.rotation.x = tilt;
    b.castShadow = b.receiveShadow = true;
    g.add(b);
    return b;
  };
  box(0.29, 0.23, 0.12, 0.05, dark, 0, 0.33, 0.165, -0.06);   // reserve tray
  box(0.31, 0.25, 0.145, 0.055, dark, 0, 0.1, 0.17, 0.05);    // main tray
  box(0.15, 0.2, 0.02, 0.009, trim, 0, 0.335, 0.226, -0.06);  // reserve flap
  box(0.17, 0.13, 0.02, 0.009, trim, 0, 0.12, 0.243, 0.05);   // main flap
  box(0.05, 0.04, 0.012, 0.005, dark, 0, 0.12, 0.255, 0.05);  // pin cover
  for (const s of [-1, 1]) box(0.062, 0.2, 0.05, 0.02, dark, s * 0.095, 0.43, 0.1, -0.5); // riser covers
  // Cutaway pillow and reserve ripcord on the lift webs.
  box(0.035, 0.085, 0.03, 0.012, cloth(0xc22a1e, 0.8), 0.115, 0.27, -0.135);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.026, 0.005, 8, 20), steel);
  ring.position.set(-0.115, 0.265, -0.14);
  g.add(ring);
  return g;
}

/** Rounded, cloth-covered volume. `f` gives [half width, half depth, centre z] for t from bottom to top. */
function cushion(height: number, bottom: number, f: (t: number) => [number, number, number]): THREE.BufferGeometry {
  const U = 36, V = 28, pos: number[] = [], index: number[] = [];
  for (let j = 0; j <= V; j++) for (let i = 0; i <= U; i++) {
    // Cosine spacing rounds the ends.
    const a = (j / V) * Math.PI, t = (1 - Math.cos(a)) / 2, cap = Math.pow(Math.sin(a), 0.42), phi = (i / U) * TAU;
    const [w, d, z] = f(t), c = Math.cos(phi), s = Math.sin(phi), e = 0.62;
    pos.push(Math.sign(c) * Math.pow(Math.abs(c), e) * w * cap, bottom + t * height, z + Math.sign(s) * Math.pow(Math.abs(s), e) * d * cap);
    if (i < U && j < V) { const n = j * (U + 1) + i, m = n + U + 1; index.push(n, m, n + 1, n + 1, m, m + 1); }
  }
  return geometryOf({ position: [pos, 3] }, index);
}

/** A flat strap along a smooth curve. `across` is roughly the direction of its width; `taper` is lost from the width towards the far end. */
function webbing(through: THREE.Vector3[], width: number, across: THREE.Vector3, taper = 0): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(through), N = 14, pos: number[] = [], index: number[] = [];
  const p = new THREE.Vector3(), t = new THREE.Vector3(), w = new THREE.Vector3();
  for (let i = 0; i <= N; i++) {
    curve.getPoint(i / N, p); curve.getTangent(i / N, t);
    w.copy(across).addScaledVector(t, -across.dot(t)).setLength((width - (taper * 2 * i) / N) / 2);
    pos.push(p.x + w.x, p.y + w.y, p.z + w.z, p.x - w.x, p.y - w.y, p.z - w.z);
    if (i < N) { const n = i * 2; index.push(n, n + 1, n + 2, n + 2, n + 1, n + 3); }
  }
  return geometryOf({ position: [pos, 3] }, index);
}

/** Where the risers clip on, in the torso's frame. A paraglider's hang in front of the chest, 40 cm apart
 * and some 44 cm above the seat (typical for school and leisure harnesses), clear of the arms. */
export const CARABINERS = [new THREE.Vector3(-0.2, 0.28, -0.17), new THREE.Vector3(0.2, 0.28, -0.17)] as const;
export const SHOULDER_RINGS = [new THREE.Vector3(-0.14, 0.44, -0.05), new THREE.Vector3(0.14, 0.44, -0.05)] as const;

/** Paragliding harness: airbag protector under the seat, storage on the back, reserve handle on the side. */
export function buildHarness(accent: number, slim: boolean): THREE.Group {
  const g = new THREE.Group();
  const dark = cloth(0x20262d, 0.82), trim = cloth(accent, 0.78), grey = cloth(0x3a424b, 0.85);
  const { add } = assembler(g);
  const bulge = (t: number): number => (slim ? 0.055 : 0.075 + 0.075 * Math.sin(Math.PI * Math.min(1, 0.22 + t * 0.62)) + 0.03 * (1 - t));
  add(cushion(0.62, -0.17, (t) => [0.19 - 0.045 * t, bulge(t), 0.12 + bulge(t) * 0.75]), dark);
  // Contrasting centre panel stands slightly proud of the pack.
  add(cushion(0.5, -0.1, (t) => [0.085 - 0.02 * t, 0.03, 0.125 + bulge(t * 0.8 + 0.1) * 1.75 - 0.012]), trim);
  add(cushion(0.12, -0.185, () => [0.2, 0.13, 0.05]), grey); // seat board
  // Main webbing, flat and sewn: from the seat up the side to each carabiner, from the back, and from the shoulder strap.
  const web = cloth(0x14171b, 0.85), steel = metal(0x9aa0a6, 0.4);
  web.side = THREE.DoubleSide;
  for (const s of [-1, 1]) {
    const clip = v3(s * 0.2, 0.262, -0.168);
    add(webbing([v3(s * 0.2, -0.15, 0.03), v3(s * 0.213, -0.02, -0.06), v3(s * 0.207, 0.14, -0.135), clip], 0.042, v3(0, 0.35, 1)), web);
    add(webbing([v3(s * 0.13, 0.15, 0.15), v3(s * 0.19, 0.19, 0.03), v3(s * 0.212, 0.225, -0.08), clip], 0.034, v3(0, 1, 0)), web);
    add(webbing([v3(s * 0.098, 0.35, -0.142), v3(s * 0.15, 0.32, -0.165), clip], 0.028, v3(0, 1, 0.2)), web);
    // Skirt around the hip and along the thigh, so nobody slides out sideways.
    const skirt = webbing([v3(s * 0.16, -0.07, 0.17), v3(s * 0.212, -0.075, 0.06), v3(s * 0.222, -0.1, -0.08), v3(s * 0.205, -0.125, -0.2)], 0.17, v3(0, 1, 0), 0.03);
    const m = add(skirt, dark);
    (m.material as THREE.Material).side = THREE.DoubleSide;
    add(webbing([v3(s * 0.216, 0.0, 0.05), v3(s * 0.228, -0.028, -0.08), v3(s * 0.21, -0.075, -0.195)], 0.018, v3(0, 1, 0)), trim);
  }
  // Chest strap with its buckle; it sets how far apart the carabiners hang.
  add(webbing([v3(-0.2, 0.25, -0.168), v3(-0.1, 0.244, -0.186), v3(0.1, 0.244, -0.186), v3(0.2, 0.25, -0.168)], 0.026, v3(0, 1, 0)), web);
  for (const [w, h, m, z] of [[0.052, 0.042, steel, -0.19], [0.034, 0.022, trim, -0.196]] as const) add(new RoundedBoxGeometry(w, h, 0.01, 3, 0.004), m).position.set(0.03, 0.244, z);
  const handle = add(new RoundedBoxGeometry(0.02, 0.1, 0.045, 3, 0.008), cloth(0xc22a1e, 0.8));
  handle.position.set(0.24, -0.02, 0.1);
  return g;
}
