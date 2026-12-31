import { MeshBuilder } from '../kit/meshBuilder';
import { defineBoat } from './kit/defineBoat';
import { type BoatModel, boomPart, deck, F, foilPart, gunwale, paint, shell } from './kit/parts';
import { main } from './kit/sails';
import type { BoatSpec } from './kit/types';

const model = ({ hull: h }: BoatSpec): BoatModel => {
  const b = new MeshBuilder();
  shell(b, h, { side: F.gel, stripe: paint(0x1b4f8a), stripeAt: 0.05 });
  const well = (t: number): number => (t > 0.03 && t < 0.62 ? 0.44 : 0.001);
  deck(b, h, 0, 0.03, F.gel);
  deck(b, h, 0.03, 0.62, F.nonskid, { inner: well });
  deck(b, h, 0.62, 0.999, F.gel, { camber: 0.09 });
  b.box(0.88, 0.02, 1.98, { y: 0.03, z: 0.6 }, F.nonskid);
  for (const m of [-1, 1]) b.box(0.02, 0.3, 1.98, { x: m * 0.44, y: 0.17, z: 0.6 }, F.gel);
  b.box(0.88, 0.32, 0.02, { y: 0.18, z: -0.39 }, F.gel).box(0.88, 0.28, 0.02, { y: 0.16, z: 1.59 }, F.gel);
  b.box(0.1, 0.24, 0.75, { y: 0.16, z: -0.02 }, F.gel).box(0.07, 0.02, 1, { y: 0.09, z: 0.75 }, F.black);
  b.prism([[-0.16, 0], [0.16, 0], [0.09, -0.98], [-0.08, -0.98]], -0.012, 0.012, { ry: -Math.PI / 2, y: -0.05, z: -0.12 }, F.gelMatte);
  gunwale(b, h, 0.018, F.black);
  b.rod([0, 0.3, -0.95], [0, 5.5, -0.84], 0.028, 0.014, { color: 0x202224, rough: 0.3 }, 10);
  const rudder = foilPart('rudder', [[0, 0.32], [0.2, 0.32], [0.22, -0.62], [0.05, -0.66]], 0.02, [0, 0, 1.68], F.gelMatte, (m) => { m.rod([0, 0.34, 0.1], [0, 0.42, -1.05], 0.015, 0.012, F.black).rod([0, 0.42, -1], [0.55, 0.62, -1.2], 0.01, 0.01, F.black); });
  return { body: b, parts: [rudder, boomPart(0, [0, 0.7, -0.94], 2.62, 0.026, F.black)] };
};

const spec: BoatSpec = {
  hull: { length: 3.35, beam: 1.38, draft: 0.12, freeboard: 0.3, sheerBow: 0.08, sheerStern: 0, transom: 0.72, rake: 0.1, fullness: 2.2, section: 3, chine: 0, rocker: 0.55 },
  hulls: [0],
  sails: [main(-0.92, 0.72, 4.75, 2.62, 0.05)], crew: [{ pose: 'hike', at: [0.62, 0.3, 0.42], jacket: 0xd8402a }], flag: null,
};

export default defineBoat({ id: 'dinghy', order: 20, spec, model, cruise: { speed: 2.2, depth: 3, share: 0.5, sail: true, lake: 1 }, moored: { lake: 1 } });
