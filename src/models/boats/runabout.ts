import { MeshBuilder } from '../kit/meshBuilder';
import { defineBoat } from './kit/defineBoat';
import { hullPoint, sheerY } from './kit/hull';
import { type BoatModel, cleat, coil, deck, F, fender, type FenderSpec, gunwale, interior, navLights, outboard, paint, seat, shell, wheelPart, windscreen } from './kit/parts';
import type { BoatSpec } from './kit/types';

const model = ({ hull: h }: BoatSpec): BoatModel => {
  const b = new MeshBuilder(), fenders: FenderSpec[] = [];
  shell(b, h, { side: F.gel, stripe: paint(0x1f3d5c), stripeAt: 0.14 });
  interior(b, h, -0.01, F.gelMatte, F.nonskid, { t1: 0.88, inset: 0.13 });
  deck(b, h, 0.02, 0.86, F.gelMatte, { inner: (t) => hullPoint(h, t, 1)[0] - 0.15 });
  deck(b, h, 0.86, 0.999, F.gelMatte);
  gunwale(b, h, 0.04, F.black, { up: -0.06, out: 0.01 });
  b.rounded(0.72, 0.95, 0.5, 0.08, { x: 0.42, y: 0.46, z: -0.05 }, F.gel).box(0.6, 0.02, 0.3, { x: 0.42, y: 0.95, z: 0.02, rx: 0.5 }, F.black);
  windscreen(b, -0.28, 0.9, 0.5, 0.42, 0.3, 0.2);
  seat(b, 0.42, 0, 1.15, 0.6);
  seat(b, -0.45, 0, 1.15, 0.6);
  b.rounded(1.5, 0.4, 0.5, 0.06, { y: 0.2, z: 2.1 }, F.gel).rounded(1.5, 0.1, 0.5, 0.04, { y: 0.45, z: 2.1 }, F.cushion);
  b.rounded(1.15, 0.36, 0.55, 0.06, { y: 0.24, z: -1.55 }, F.gel).rounded(1.1, 0.09, 0.52, 0.04, { y: 0.46, z: -1.55 }, F.cushion);
  b.tube([[-0.55, 0.68, -2.3], [-0.3, 0.95, -2.75], [0.3, 0.95, -2.75], [0.55, 0.68, -2.3]], 0.015, F.steel);
  for (const m of [-1, 1]) { cleat(b, m * 0.9, sheerY(h, 0.12), 2.2, 0.8); fender(fenders, m * 1.2, 0.1, 0.9, 0.6); }
  coil(b, -0.3, 0.01, -0.7, 0.16);
  navLights(b, 0.22, 0.72, -2.66, [-0.8, 0.95, 2.55]);
  b.rod([-0.8, 0.6, 2.55], [-0.8, 1.5, 2.7], 0.012, 0.01, F.steel);
  return { body: b, fenders, parts: [outboard([0, 0.18, 2.9], 0.95), wheelPart(0.18, [0.42, 0.98, 0.26], -1.0)] };
};

const spec: BoatSpec = {
  hull: { length: 5.6, beam: 2.18, draft: 0.29, freeboard: 0.62, sheerBow: 0.2, sheerStern: 0, transom: 0.9, rake: 0.55, fullness: 3.2, section: 2, chine: 0.42, rocker: 0.06 },
  hulls: [0], sails: [],
  crew: [{ pose: 'helm', at: [0.42, 0, 0.66] }], flag: [-0.8, 0.95, 2.7],
};

export default defineBoat({ id: 'runabout', order: 80, spec, model, cruise: { speed: 10, depth: 3, share: 1.1, lake: 2 }, moored: { quay: 1, lake: 1, pontoon: 2 } });
