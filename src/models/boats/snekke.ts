import { MeshBuilder, Pattern } from '../kit/meshBuilder';
import { defineBoat } from './kit/defineBoat';
import { hullPoint, sheerY } from './kit/hull';
import { type BoatModel, cleat, coil, deck, F, fender, type FenderSpec, foilPart, gunwale, interior, navLights, paint, propeller, shell } from './kit/parts';
import type { BoatSpec } from './kit/types';

const model = ({ hull: h }: BoatSpec): BoatModel => {
  const b = new MeshBuilder(), fenders: FenderSpec[] = [];
  shell(b, h, { side: { color: 0x9c5b23, rough: 0.17, pattern: Pattern.clinker }, bottom: { color: 0x6e2a1c, rough: 0.7 }, stripe: paint(0xefeee6), strakes: 9, stripeAt: 0.07 });
  interior(b, h, -0.1, { color: 0xb87a3c, rough: 0.35, pattern: Pattern.clinker }, F.teak, { inset: 0.05, t0: 0.1, t1: 0.8 });
  deck(b, h, 0.78, 0.999, { ...F.teak, rough: 0.4 }, { camber: 0.08 });
  deck(b, h, 0.1, 0.78, F.varnish, { inner: (t) => hullPoint(h, t, 1)[0] - 0.13 });
  deck(b, h, 0, 0.1, { ...F.teak, rough: 0.4 });
  gunwale(b, h, 0.035, F.spar, { out: 0.015 });
  gunwale(b, h, 0.02, F.rope, { out: 0.03, up: -0.1 });
  b.box(0.09, 0.32, 5.2, { y: -0.52, z: 0.35 }, { color: 0x6e2a1c, rough: 0.7 });
  b.rounded(0.72, 0.5, 1.15, 0.05, { y: 0.16, z: 0.15 }, F.varnish).box(0.76, 0.05, 1.2, { y: 0.43, z: 0.15 }, { color: 0x9c5b23, rough: 0.2, pattern: Pattern.timber });
  b.rod([0.22, 0.42, -0.1], [0.22, 0.95, -0.1], 0.03, 0.03, F.bronze);
  for (const m of [-1, 1]) { b.box(0.36, 0.05, 2.7, { x: m * 0.86, y: 0.3, z: 0.75 }, F.teak); b.box(0.03, 0.36, 2.7, { x: m * 0.7, y: 0.1, z: 0.75 }, F.varnish); cleat(b, m * 0.55, sheerY(h, 0.86) + 0.05, -2.7, 0.8); fender(fenders, m * 1.28, 0.05, 0.6, 0.6); }
  b.box(1.5, 0.05, 0.36, { y: 0.3, z: 2.2 }, F.teak);
  b.surface(12, 8, (u, v) => { const a = (u - 0.5) * Math.PI; const r = 0.98 - v * 0.02; return [Math.sin(a) * r, 0.62 + Math.cos(a) * (0.42 + 0.42 * Math.sin(v * 1.6)), -1.95 + v * 1.05]; }, { color: 0x24344a, rough: 0.9, pattern: Pattern.canvas }, [3, 1.2]);
  for (const x of [-0.42, 0, 0.42]) b.box(0.32, 0.24, 0.015, { x, y: 1.03, z: -1.86, rx: -0.75 }, F.glass);
  coil(b, 0.1, sheerY(h, 0.9) + 0.06, -2.85, 0.15);
  navLights(b, 0.3, 1.06, -2.75, [0, 1.1, 3.3]);
  const rudder = foilPart('rudder', [[0, 0.7], [0.12, 0.7], [0.42, -0.2], [0.42, -0.62], [-0.1, -0.62]], 0.045, [0, 0, 3.42], F.varnish, (m) => { m.tube([[0, 0.78, 0.1], [0, 0.88, -0.4], [0, 0.86, -1.15]], 0.026, F.spar, 7); });
  return { body: b, fenders, parts: [rudder, propeller([0, -0.42, 3.05], 0.21)] };
};

const spec: BoatSpec = {
  hull: { length: 7.1, beam: 2.45, draft: 0.5, freeboard: 0.6, sheerBow: 0.42, sheerStern: 0.24, transom: 0.03, rake: 0.42, fullness: 2.4, section: 2.4, chine: 0, rocker: 0.2 },
  hulls: [0], sails: [],
  crew: [{ pose: 'tiller', at: [0.45, 0.33, 2.25] }], flag: [0, 1.15, 3.45],
};

export default defineBoat({ id: 'snekke', order: 100, spec, model, cruise: { speed: 2.9, depth: 4, share: 1.1, lake: 1 }, moored: { quay: 1, lake: 1, pontoon: 1, fishing: 1 } });
