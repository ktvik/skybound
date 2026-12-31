import { lerp } from '@/core/math';
import { MeshBuilder } from '../kit/meshBuilder';
import { defineBoat } from './kit/defineBoat';
import { halfBeam, hullPoint, sheerY } from './kit/hull';
import { type BoatModel, cabin, cleat, deck, F, fender, type FenderSpec, foilPart, lifelines, navLights, paint, propeller, seat, shell, wheelPart, windscreen } from './kit/parts';
import type { BoatSpec } from './kit/types';

const model = ({ hull: h }: BoatSpec): BoatModel => {
  const b = new MeshBuilder(), fenders: FenderSpec[] = [];
  shell(b, h, { side: F.gel, bottom: { color: 0x1c2f45, rough: 0.8 }, stripe: paint(0x24384c), stripeAt: 0.16 });
  const well = (t: number): number => (t > 0.02 && t < 0.52 ? 1.28 : 0.001);
  deck(b, h, 0, 0.02, F.teak); deck(b, h, 0.02, 0.52, F.gelMatte, { inner: well }); deck(b, h, 0.52, 0.999, F.nonskid, { camber: 0.09 });
  b.box(2.56, 0.04, 5.1, { y: 0.92, z: 2.45 }, F.teak);
  for (const m of [-1, 1]) {
    b.box(0.04, 0.4, 5.1, { x: m * 1.28, y: 1.08, z: 2.45 }, F.gel);
    b.surface(10, 1, (u, v) => { const [x, y, z] = hullPoint(h, lerp(0.56, 0.84, u), 0.8 + v * (0.1 - u * 0.05)); return [m * (x + 0.012), y, z]; }, F.glass);
    for (const t of [0.06, 0.5, 0.92]) cleat(b, m * (halfBeam(h, t) - 0.12), sheerY(h, t), hullPoint(h, t, 1)[2], 1.1);
    fender(fenders, m * 1.82, 0.3, 1.5); fender(fenders, m * 1.75, 0.3, -1.4);
  }
  cabin(b, [{ z: -0.2, w: 1.35, y0: 1.2, y1: 1.72 }, { z: -1.6, w: 1.15, y0: 1.25, y1: 1.72 }, { z: -3.4, w: 0.6, y0: 1.38, y1: 1.5 }], F.gel, { crown: 0.1 });
  b.box(0.55, 0.03, 0.55, { y: 1.72, z: -1.7, rx: 0.09 }, F.glass);
  windscreen(b, -0.75, 1.68, 0.75, 1.3, 1.5, 0.75);
  b.surface(12, 10, (u, v) => { const x = (u * 2 - 1); return [x * 1.38, 3.08 + 0.12 * (1 - x * x) - v * v * 0.08, 0.2 + v * 2.5]; }, F.gel, [2.7, 2.5]);
  b.surface(12, 10, (u, v) => { const x = (u * 2 - 1); return [x * 1.38, 3.02 + 0.08 * (1 - x * x) - v * v * 0.08, 0.2 + v * 2.5]; }, F.gelMatte, [2.7, 2.5]);
  for (const m of [-1, 1]) b.surface(3, 8, (u, v) => [m * (1.3 + 0.05 * Math.sin(v * 3.1)), 1.3 + v * 1.72, 2.95 - v * 0.75 + (u - 0.5) * (0.55 - v * 0.2)], F.gel);
  b.rounded(1.1, 0.85, 0.5, 0.08, { x: 0.62, y: 1.35, z: -0.12 }, F.gel).box(0.85, 0.36, 0.04, { x: 0.62, y: 1.88, z: 0.06, rx: -0.75 }, { color: 0x0b1a22, rough: 0.1, glow: 1.6 });
  seat(b, 0.62, 0.95, 1.35, 0.95, { color: 0xe6e0d2, rough: 0.8 });
  b.rounded(1.1, 0.45, 2.2, 0.06, { x: -0.62, y: 1.15, z: 3.2 }, F.gel).rounded(1.1, 0.12, 2.2, 0.05, { x: -0.62, y: 1.43, z: 3.2 }, { color: 0xe6e0d2, rough: 0.8 }).rounded(2.4, 0.5, 0.14, 0.05, { y: 1.55, z: 4.85 }, { color: 0xe6e0d2, rough: 0.8 });
  b.box(3, 0.06, 0.95, { y: 0.32, z: 5.65 }, F.teak);
  lifelines(b, h, 0.55, { t0: 0.55, t1: 0.92, step: 1.2 });
  b.rod([-0.4, 3.2, 1.6], [-0.4, 3.9, 1.6], 0.016, 0.012, F.steel).rounded(0.6, 0.2, 0.6, 0.08, { x: 0.4, y: 3.32, z: 1.5 }, F.gel).rod([-1.3, 1.2, 5], [-1.3, 2.5, 5.35], 0.014, 0.012, F.varnish);
  navLights(b, 1.36, 3.08, 0.5, [0, 3.35, 2.6]);
  return { body: b, fenders, parts: [wheelPart(0.19, [0.62, 1.82, 0.26], -0.85), propeller([-0.8, -0.72, 4.7], 0.23, 4), foilPart('rudder', [[0, -0.35], [0.3, -0.35], [0.24, -1], [0.04, -1]], 0.04, [0, 0, 4.95], F.bronze)] };
};

const spec: BoatSpec = {
  hull: { length: 10.6, beam: 3.4, draft: 0.62, freeboard: 1.18, sheerBow: 0.42, sheerStern: -0.12, transom: 0.93, rake: 1.15, fullness: 2.7, section: 1.8, chine: 0.44, rocker: 0.04 },
  hulls: [0], thruster: { force: 1000, t: 0.86, radius: 0.11 }, sails: [],
  crew: [{ pose: 'helm', at: [0.62, 0.95, 0.75] }, { pose: 'sit', at: [-0.62, 1.49, 3.1], yaw: 0.2 }], flag: [-1.3, 1.9, 5.1],
};

export default defineBoat({ id: 'daycruiser', order: 110, spec, model, cruise: { speed: 9, depth: 5, share: 0.9, lake: 1 }, moored: { quay: 1, lake: 1, pontoon: 2, wide: 1 } });
