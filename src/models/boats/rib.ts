import { type Finish, MeshBuilder, type P3, Pattern } from '../kit/meshBuilder';
import { defineBoat } from './kit/defineBoat';
import { hullPoint } from './kit/hull';
import { type BoatModel, coil, deck, F, navLights, outboard, paint, shell, wheelPart, windscreen } from './kit/parts';
import type { BoatSpec } from './kit/types';

const model = ({ hull: h }: BoatSpec): BoatModel => {
  const b = new MeshBuilder();
  shell(b, h, { side: { color: 0x3c4348, rough: 0.35 }, stripe: paint(0xe8e8e4), stripeAt: 0.1 });
  deck(b, h, 0, 0.93, F.nonskid, { drop: 0.36, camber: 0 });
  const tube: Finish = { color: 0x33383c, rough: 0.7, pattern: Pattern.canvas };
  for (const m of [-1, 1]) {
    const pts: P3[] = [];
    for (let i = 0; i <= 14; i++) { const t = i / 14; const [x, y, z] = hullPoint(h, Math.min(t * 0.995, 0.995), 1); pts.push([m * (x + 0.1) * (t > 0.97 ? 0.25 : 1), y + 0.02, z]); }
    b.tube(pts, 0.25, tube, 14);
    b.tube(pts.map(([x, y, z]) => [x + m * 0.24, y + 0.02, z] as const), 0.03, { color: 0xe2571f, rough: 0.6 }, 6);
    b.sphere(0.25, { x: pts[0]![0], y: pts[0]![1], z: pts[0]![2] }, tube, 1, 1, 1.5);
    b.tube([[m * 1.1, 0.72, 1], [m * 1.12, 0.76, 0], [m * 1.02, 0.78, -1.1]], 0.012, F.rope, 5);
  }
  b.rounded(0.8, 1.02, 0.6, 0.1, { y: 0.58, z: -0.15 }, { color: 0x23272a, rough: 0.35 }).box(0.62, 0.02, 0.34, { y: 1.1, z: 0, rx: 0.6 }, F.black);
  windscreen(b, -0.4, 1.02, 0.42, 0.42, 0.28, 0.16);
  for (const z of [1.1, 2]) b.rounded(0.42, 0.62, 0.7, 0.08, { y: 0.36, z }, { color: 0x23272a, rough: 0.4 }).rounded(0.44, 0.14, 0.74, 0.06, { y: 0.74, z }, F.black).rounded(0.42, 0.42, 0.1, 0.04, { y: 0.98, z: z + 0.36, rx: 0.15 }, F.black);
  b.tube([[-0.85, 0.3, 2.9], [-0.8, 1.7, 3.05], [-0.4, 2.15, 3.1], [0.4, 2.15, 3.1], [0.8, 1.7, 3.05], [0.85, 0.3, 2.9]], 0.03, F.steel, 8);
  b.rod([0, 2.15, 3.1], [0, 2.75, 3.1], 0.012, 0.01, F.steel).rounded(0.45, 0.12, 0.45, 0.05, { y: 2.28, z: 3.05 }, F.gel);
  coil(b, 0.25, 0.1, -1.6, 0.18);
  navLights(b, 0.38, 2.02, 3.02, [0, 2.75, 3.1]);
  return { body: b, parts: [outboard([0, 0.12, 3.5], 1.15), wheelPart(0.19, [0, 1.18, 0.2], -0.9)] };
};

const spec: BoatSpec = {
  hull: { length: 6.8, beam: 2.1, draft: 0.36, freeboard: 0.42, sheerBow: 0.42, sheerStern: 0, transom: 0.94, rake: 0.7, fullness: 2.9, section: 1.6, chine: 0.5, rocker: 0.02 },
  hulls: [0], sails: [],
  crew: [{ pose: 'helm', at: [0, 0.07, 0.62], jacket: 0xd8402a }], flag: null,
};

export default defineBoat({ id: 'rib', order: 90, spec, model, cruise: { speed: 14, depth: 3, share: 0.7 } });
