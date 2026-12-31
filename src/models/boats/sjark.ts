import { MeshBuilder, Pattern } from '../kit/meshBuilder';
import { defineBoat } from './kit/defineBoat';
import { hullPoint, sheerY } from './kit/hull';
import { type BoatModel, cleat, coil, deck, F, foilPart, gunwale, lifelines, navLights, paint, propeller, shell, wheelPart } from './kit/parts';
import type { BoatSpec } from './kit/types';

const model = ({ hull: h }: BoatSpec): BoatModel => {
  const b = new MeshBuilder();
  const blue = paint(0x1d4f80, 0.35), white = paint(0xecebe4, 0.35);
  shell(b, h, { side: white, bottom: { color: 0x7a2c1e, rough: 0.8 }, stripe: paint(0x15304c), stripeAt: 0.18 });
  for (const m of [-1, 1]) b.surface(30, 2, (u, v) => { const [x, y, z] = hullPoint(h, u * 0.995, 0.88 + v * 0.12); return [m * (x + 0.012), y, z]; }, blue, [10, 0.4]);
  deck(b, h, 0, 0.8, { color: 0x6f7a72, rough: 0.85, pattern: Pattern.concrete }, { drop: 0.42, camber: 0.02 });
  deck(b, h, 0.8, 0.999, { color: 0x6f7a72, rough: 0.85, pattern: Pattern.concrete }, { drop: 0.02 });
  for (const m of [-1, 1]) b.surface(26, 2, (u, v) => { const [x, y, z] = hullPoint(h, u * 0.82, 1); return [m * (x - 0.09), y - 0.44 + v * 0.44, z]; }, white, [9, 0.4]);
  b.surface(10, 2, (u, v) => { const [x, y, z] = hullPoint(h, 0, 1); return [(u * 2 - 1) * (x - 0.05), y - 0.44 + v * 0.44, z - 0.1]; }, white);
  gunwale(b, h, 0.07, { color: 0x20262b, rough: 0.7 }, { out: 0.02 });
  const zc = -1.5, w = 1.22;
  b.box(w * 2, 1.15, 2.4, { y: 1.18, z: zc }, white).box(w * 2, 0.1, 2.4, { y: 2.88, z: zc }, white);
  for (const m of [-1, 1]) for (const e of [-1, 0.05, 1]) b.box(0.09, 1.15, 0.12, { x: m * (w - 0.045), y: 2.3, z: zc + e * 1.14 }, white);
  for (const x of [-0.42, 0.42]) b.box(0.08, 1.15, 0.09, { x, y: 2.3, z: zc - 1.16 }, white);
  for (const m of [-1, 1]) b.box(0.02, 0.98, 2.2, { x: m * (w - 0.05), y: 2.3, z: zc }, F.glass);
  b.box(w * 2 - 0.1, 0.98, 0.02, { y: 2.3, z: zc - 1.17 }, F.glass);
  b.box(1.2, 1, 0.05, { x: -0.5, y: 2.3, z: zc + 1.18 }, white).box(0.75, 1.9, 0.05, { x: 0.72, y: 1.9, z: zc + 1.2 }, blue).box(0.4, 0.5, 0.07, { x: 0.72, y: 2.4, z: zc + 1.2 }, F.glass);
  b.rounded(w * 2 + 0.4, 0.14, 3, 0.05, { y: 3, z: zc - 0.05 }, blue);
  b.box(0.8, 0.5, 0.4, { x: 0.45, y: 1.4, z: zc - 0.8 }, F.oak);
  b.rod([0, 3, -0.9], [0, 6.3, -0.7], 0.08, 0.05, F.alu, 10).rounded(0.9, 0.14, 0.24, 0.05, { y: 4.4, z: -1 }, F.gel).rod([-0.6, 5.2, -0.8], [0.6, 5.2, -0.8], 0.03, 0.03, F.alu).rod([0, 3.6, -0.75], [0, 4.9, 3.1], 0.055, 0.04, F.alu);
  b.rod([0, 6.1, -0.7], [0, 2.4, -4.9], 0.01, 0.01, F.wire).rod([0, 6.1, -0.7], [0, 1.6, 5.1], 0.01, 0.01, F.wire);
  for (const x of [-0.5, 0.5]) b.rounded(0.26, 0.2, 0.14, 0.04, { x, y: 3.25, z: -0.25 }, { color: 0xffe9c4, glow: 2.6, rough: 0.3 });
  b.rounded(0.75, 0.9, 0.7, 0.08, { x: 1.35, y: 1.1, z: 0.6 }, F.steel).rod([1.35, 1.7, 0.25], [1.35, 1.7, 0.95], 0.34, 0.34, F.rubber, 18);
  for (const [x, z, y, c] of [[-1.1, 1.4, 0.8, 0x2c6ea8], [-1.1, 1.4, 1.1, 0x2c6ea8], [-0.4, 1.5, 0.8, 0xb8452a], [0.3, 3.7, 0.8, 0x2c6ea8]] as const) b.rounded(0.62, 0.3, 0.85, 0.03, { x, y, z }, { color: c, rough: 0.6 });
  for (const [x, z, s] of [[-0.9, 3.7, 1], [0.95, 3.1, 0.8]] as const) b.sphere(0.6 * s, { x, y: 0.75, z }, { color: 0x2f7a58, rough: 1, pattern: Pattern.stone }, 1.1, 0.5, 1);
  for (let i = 0; i < 6; i++) b.sphere(0.14, { x: -1.3 + (i % 3) * 0.32, y: 1.05 + (i % 2) * 0.1, z: 4.2 + Math.floor(i / 3) * 0.3 }, i % 2 ? F.orange : { color: 0xe8c23a, rough: 0.5 });
  for (const m of [-1, 1]) { for (const t of [0.16, 0.48, 0.76]) { const [x, , z] = hullPoint(h, t, 0.8); b.rod([m * x, 0.62, z], [m * (x + 0.2), 0.62, z], 0.33, 0.33, { ...F.rubber, color: 0x24272a }, 16).rod([m * (x + 0.19), 0.62, z], [m * (x + 0.215), 0.62, z], 0.17, 0.17, { ...F.rubber, color: 0x0a0b0c }, 14).rod([m * (x + 0.08), 0.9, z], [m * (x + 0.02), sheerY(h, t), z], 0.012, 0.012, F.rope, 4); } cleat(b, m * 1.6, 1.1, 4.6, 1.5); }
  lifelines(b, h, 0.7, { t0: 0.78, t1: 0.94, step: 1.1 });
  b.box(0.16, 0.6, 8.4, { y: -1.05, z: 0.4 }, { color: 0x7a2c1e, rough: 0.8 });
  b.rod([0, 1.1, 5.1], [0, 2.7, 5.4], 0.016, 0.013, F.varnish);
  navLights(b, 1.35, 3.12, -2.4, [0, 5.4, -0.6]);
  coil(b, 0.2, 1.5, -4, 0.2);
  return { body: b, parts: [wheelPart(0.3, [0.45, 1.78, -2.02], 0.1), foilPart('rudder', [[0, 0.1], [0.55, 0.1], [0.62, -1.35], [-0.12, -1.4]], 0.07, [0, 0, 4.95], { color: 0x7a2c1e, rough: 0.8 }), propeller([0, -0.92, 4.6], 0.4, 4)] };
};

const spec: BoatSpec = {
  hull: { length: 10.7, beam: 3.95, draft: 1.05, freeboard: 1.05, sheerBow: 1.0, sheerStern: 0.12, transom: 0.72, rake: 0.75, fullness: 2.9, section: 2.7, chine: 0, rocker: 0.3 },
  hulls: [0], thruster: { force: 1700, t: 0.86, radius: 0.15 }, sails: [],
  crew: [{ pose: 'helm', at: [0.45, 0.74, -1.5] }, { pose: 'stand', at: [-0.2, 0.7, 2.6], yaw: 2, jacket: 0xe07a1e }], flag: [0, 2.3, 5.2],
};

export default defineBoat({ id: 'sjark', order: 120, spec, model, cruise: { speed: 3.6, depth: 5, share: 1.4 }, moored: { quay: 2, pontoon: 1, fishing: 3 } });
