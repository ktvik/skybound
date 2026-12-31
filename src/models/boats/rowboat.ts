import { Vector3 } from 'three';
import { type Finish, MeshBuilder, type P3, Pattern } from '../kit/meshBuilder';
import { defineBoat } from './kit/defineBoat';
import { hullPoint } from './kit/hull';
import { type BoatModel, coil, F, gunwale, interior, type MovingPart, shell } from './kit/parts';
import type { BoatSpec } from './kit/types';

const model = ({ hull: h }: BoatSpec): BoatModel => {
  const b = new MeshBuilder();
  const wood: Finish = { color: 0xa86f38, rough: 0.34, pattern: Pattern.clinker };
  shell(b, h, { side: wood, bottom: { ...wood, color: 0x7e4f28 }, strakes: 6 });
  interior(b, h, -0.05, { ...wood, color: 0xb07a44 }, F.oak, { inset: 0.025 });
  gunwale(b, h, 0.024, F.oak, { up: 0.005 });
  for (const [z, w] of [[-1.35, 0.8], [-0.34, 1.34], [1.5, 1.14]] as const) b.box(w, 0.03, 0.26, { y: 0.26, z }, { color: 0xb98247, rough: 0.35, pattern: Pattern.timber });
  for (let i = 1; i < 9; i++) { const t = 0.06 + i * 0.098; for (const m of [-1, 1]) b.tube([0.25, 0.5, 0.75, 1].map((s) => { const [x, y, z] = hullPoint(h, t, s); return [m * (x - 0.032), y + 0.012, z] as P3; }), 0.013, F.oak, 5); }
  for (const m of [-1, 1]) { b.rod([m * 0.76, 0.36, 0.05], [m * 0.76, 0.47, 0.05], 0.022, 0.018, F.steel); b.box(0.05, 0.03, 0.3, { x: m * 0.75, y: 0.375, z: 0.05 }, F.oak); }
  coil(b, 0.05, -0.04, -1.1, 0.14);
  b.rod([0.3, 0.02, 1.2], [0.3, 0.2, 1.2], 0.1, 0.11, { color: 0x3a6ea5, rough: 0.5 }, 12);
  const oar = (m: number): MovingPart => {
    const o = new MeshBuilder();
    o.rod([-m * 0.66, 0.02, 0], [m * 1.55, -0.02, 0], 0.021, 0.019, F.spar).rod([-m * 0.68, 0.02, 0], [-m * 0.5, 0.02, 0], 0.017, 0.017, F.oak).box(0.62, 0.012, 0.13, { x: m * 1.8, y: -0.02 }, F.spar).rod([-m * 0.05, 0, 0], [m * 0.08, 0, 0], 0.027, 0.027, F.rubber);
    return { name: m < 0 ? 'oarL' : 'oarR', mesh: o, pivot: new Vector3(m * 0.76, 0.46, 0.05) };
  };
  return { body: b, parts: [oar(-1), oar(1)] };
};

const spec: BoatSpec = {
  hull: { length: 4.2, beam: 1.52, draft: 0.17, freeboard: 0.36, sheerBow: 0.26, sheerStern: 0.12, transom: 0.62, rake: 0.32, fullness: 2.1, section: 2.6, chine: 0, rocker: 0.5 },
  hulls: [0], sails: [],
  crew: [{ pose: 'row', at: [0, 0.275, -0.36], yaw: Math.PI }], flag: null,
};

export default defineBoat({ id: 'rowboat', order: 10, spec, model, cruise: { speed: 0.9, depth: 2, share: 0.6, lake: 2 }, moored: { quay: 1, lake: 2 } });
