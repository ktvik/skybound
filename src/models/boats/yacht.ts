import { lerp } from '@/core/math';
import { MeshBuilder, Pattern } from '../kit/meshBuilder';
import { defineBoat } from './kit/defineBoat';
import { halfBeam, hullPoint, sheerY } from './kit/hull';
import { type BoatModel, boomPart, cabin, cleat, cockpit, coil, deck, F, fender, type FenderSpec, foilPart, gunwale, lifelines, mastRig, navLights, paint, propeller, shell, wheelPart, winch } from './kit/parts';
import { jib, main } from './kit/sails';
import type { BoatSpec } from './kit/types';

const model = ({ hull: h }: BoatSpec): BoatModel => {
  const b = new MeshBuilder(), fenders: FenderSpec[] = [];
  shell(b, h, { side: F.gel, bottom: { color: 0x22384e, rough: 0.8 }, stripe: paint(0x1c3c66), stripeAt: 0.13 });
  const well = (t: number): number => (t > 0.02 && t < 0.39 ? 1.02 : 0.001);
  deck(b, h, 0, 0.02, F.teak);
  deck(b, h, 0.02, 0.39, F.teak, { inner: well });
  deck(b, h, 0.39, 0.999, F.nonskid);
  cockpit(b, 1.4, 5.7, 1.02, 0.6, 1.02, F.gel, F.teak);
  b.box(2.04, 0.05, 0.55, { y: 0.62, z: 5.75 }, F.teak);
  cabin(b, [{ z: 1.45, w: 1.22, y0: 1, y1: 1.62 }, { z: 0.4, w: 1.24, y0: 1.02, y1: 1.62 }, { z: -1.4, w: 1.1, y0: 1.05, y1: 1.55 }, { z: -2.9, w: 0.72, y0: 1.08, y1: 1.32 }, { z: -3.5, w: 0.45, y0: 1.12, y1: 1.16 }], F.gel, { crown: 0.07 });
  for (const m of [-1, 1]) {
    b.surface(10, 2, (u, v) => { const z = lerp(0.95, -1.7, u), w = lerp(1.2, 1.02, u); return [m * (w - 0.035 - v * 0.055 + 0.012), lerp(1.2, 1.4 - u * 0.05, v), z]; }, F.glass);
    winch(b, m * 1.12, 1.18, 2.6);
    winch(b, m * 1.1, 1.18, 3.5, 0.85);
    b.box(0.03, 0.02, 2.4, { x: m * 1.35, y: 1.08, z: 0.6 }, F.black);
    for (const t of [0.05, 0.5, 0.92]) cleat(b, m * (halfBeam(h, t) - 0.12), sheerY(h, t), hullPoint(h, t, 1)[2]);
    b.tube([[m * 0.6, 1.66, 0.8], [m * 0.6, 1.7, -0.3], [m * 0.52, 1.6, -1.6]], 0.018, F.steel);
    fender(fenders, m * 2.02, 0.25, 1.4, 0.9); fender(fenders, m * 1.9, 0.25, -1.6, 0.9);
  }
  for (const [z, s] of [[-0.6, 0.5], [-2.3, 0.52]] as const) b.box(s, 0.03, s, { y: z < -2 ? 1.47 : 1.66, z, rx: z < -2 ? 0.1 : 0 }, F.glass);
  b.box(0.68, 0.75, 0.03, { y: 1.24, z: 1.44 }, { color: 0x20262b, rough: 0.25 });
  b.surface(14, 8, (u, v) => { const a = (u - 0.5) * Math.PI; return [Math.sin(a) * 1.15, 1.52 + Math.cos(a) * (0.12 + 0.62 * Math.sin(v * 1.5)), 0.35 + v * 1.2]; }, { color: 0x2b3f58, rough: 0.92, pattern: Pattern.canvas }, [3.4, 1.4]);
  b.box(1.2, 0.3, 0.02, { y: 1.86, z: 0.62, rx: -0.95 }, F.glass);
  b.rounded(0.24, 0.95, 0.3, 0.06, { y: 1.08, z: 3.78 }, F.gel).box(0.36, 0.26, 0.05, { y: 1.72, z: 3.75, rx: -0.5 }, { color: 0x0b1a22, rough: 0.1, glow: 1.6 });
  b.rounded(0.9, 0.3, 0.42, 0.05, { y: 0.78, z: 4.95 }, F.gel);
  lifelines(b, h, 0.62, { t0: 0.09, t1: 0.93 });
  for (const m of [-1, 1]) b.tube([[m * 1.42, 1.02, 4.7], [m * 1.42, 1.66, 4.75], [m * 1.35, 1.66, 5.7], [m * 0.5, 1.66, 5.85], [m * 0.5, 1.02, 5.85]], 0.014, F.steel);
  b.prism([[-0.75, 0], [0.75, 0], [0.45, -1.55], [-0.4, -1.55]], -0.075, 0.075, { ry: -Math.PI / 2, y: -0.52, z: -0.35 }, { color: 0x22384e, rough: 0.8 });
  b.sphere(0.24, { y: -2.12, z: -0.3 }, { color: 0x22384e, rough: 0.8 }, 0.75, 0.6, 3.6);
  gunwale(b, h, 0.03, F.alu, { up: 0.02 });
  mastRig(b, { z: -1.35, foot: 1.55, top: 17.1, r: 0.1, spreaders: [0.34, 0.66], spread: 1.05, chain: [1.75, 1.05, -1.05], fore: [0, 1.3, -5.85], foreAt: 15.8, aft: [0, 1.05, 5.9] });
  b.rod([0, 1.25, -5.8], [0, 1.45, -5.7], 0.08, 0.08, F.black, 10);
  b.rod([0.85, 1.02, 5.85], [0.95, 2.95, 6.1], 0.014, 0.012, F.varnish).rod([0.3, 17.1, -1], [0.3, 17.6, -1], 0.006, 0.004, F.black);
  coil(b, 0.5, 0.65, 2.2, 0.17, { color: 0x2f64a0, rough: 0.95 });
  navLights(b, 0.24, sheerY(h, 0.98) + 0.55, -5.9, [0, 1.6, 5.95]);
  const boom = boomPart(0, [0, 2.3, -1.25], 4.9, 0.075, F.alu, (m) => { m.rod([0, 0.05, 2.2], [0, -1.05, 1.75], 0.011, 0.011, F.rope, 5).rod([0, 0, 1], [0, -0.75, 0.1], 0.02, 0.02, F.alu); });
  return { body: b, fenders, parts: [boom, wheelPart(0.5, [0, 1.42, 3.98], 0.22), foilPart('rudder', [[-0.1, -0.3], [0.42, -0.3], [0.34, -1.65], [0.02, -1.65]], 0.07, [0, 0, 4.95], { color: 0x22384e, rough: 0.8 }), propeller([0, -0.62, 3.7], 0.21)] };
};

const spec: BoatSpec = {
  hull: { length: 12, beam: 3.85, draft: 0.58, freeboard: 1.02, sheerBow: 0.3, sheerStern: 0.02, transom: 0.8, rake: 0.25, fullness: 2, section: 2.5, chine: 0, rocker: 0.85 },
  hulls: [0], thruster: { force: 850, t: 0.88, radius: 0.1 },
  sails: [main(-1.25, 2.35, 14.1, 4.9, 0.1), jib([0, 1.25, -5.75], [0, 15.6, -1.5], 5.3, 0.5)], crew: [{ pose: 'helm', at: [0, 0.62, 4.25] }, { pose: 'sit', at: [0.8, 1.04, 2.4], yaw: Math.PI / 2 }], flag: [0.9, 2.1, 5.85],
};

export default defineBoat({ id: 'yacht', order: 40, spec, model, cruise: { speed: 3.4, depth: 6, share: 1.6, sail: true }, moored: { quay: 1, wide: 2 } });
