import { Vector3 } from 'three';
import { lerp } from '@/core/math';
import { MeshBuilder, Pattern } from '../kit/meshBuilder';
import { defineBoat } from './kit/defineBoat';
import { sheerY } from './kit/hull';
import { type BoatModel, boomPart, cabin, deck, F, fender, type FenderSpec, lifelines, mastRig, navLights, paint, shell, wheelPart, winch } from './kit/parts';
import { jib, main } from './kit/sails';
import type { BoatSpec } from './kit/types';

const model = ({ hull: h, hulls }: BoatSpec): BoatModel => {
  const b = new MeshBuilder(), fenders: FenderSpec[] = [];
  for (const off of hulls) {
    shell(b, h, { side: F.gel, off, bottom: { color: 0x2a2f34, rough: 0.8 }, stripe: paint(0x39434c), stripeAt: 0.12 });
    deck(b, h, 0, 0.999, F.nonskid, { off, camber: 0.05 });
    for (let i = 0; i < 4; i++) b.box(0.02, 0.24, 0.7, { x: off + Math.sign(off) * 0.86, y: 1.08, z: 1.6 - i * 1.3 }, F.glass);
    b.prism([[-1.3, 0], [1.3, 0], [0.9, -0.62], [-0.7, -0.62]], -0.07, 0.07, { ry: -Math.PI / 2, x: off, y: -0.6, z: 0.3 }, { color: 0x2a2f34, rough: 0.8 });
    lifelines(b, h, 0.65, { off, sides: [Math.sign(off)], t0: 0.18, t1: 0.95, pulpit: false });
    b.tube([[off - 0.3, sheerY(h, 0.95), -6.2], [off - 0.25, 2.4, -6.55], [off + 0.25, 2.4, -6.55], [off + 0.3, sheerY(h, 0.95), -6.2]], 0.016, F.steel);
  }
  b.rounded(5.6, 0.7, 6.8, 0.12, { y: 1.15, z: 1.1 }, F.gel);
  b.box(5.4, 0.03, 3.4, { y: 1.52, z: 3.6 }, F.teak);
  for (const m of [-1, 1]) b.surface(6, 8, (u, v) => [m * (0.1 + u * 2.25), 1.52 - 0.05 * Math.sin(u * 3.14) * Math.sin(v * 3.14), -2.3 - v * 3.7], { color: 0x2c3237, rough: 0.95, pattern: Pattern.canvas }, [2, 4]);
  b.rod([-3, 1.55, -6.1], [3, 1.55, -6.1], 0.11, 0.11, F.alu, 12).box(0.4, 0.12, 3.9, { y: 1.52, z: -4.2 }, F.gel);
  cabin(b, [{ z: 1.7, w: 2.55, y0: 1.5, y1: 3.05 }, { z: 0, w: 2.6, y0: 1.5, y1: 3.05 }, { z: -1.6, w: 2.25, y0: 1.5, y1: 2.85 }, { z: -2.6, w: 1.7, y0: 1.5, y1: 1.95 }], F.gel, { crown: 0.12, tuck: 0.93 });
  for (const m of [-1, 1]) b.surface(12, 3, (u, v) => { const z = lerp(1.5, -1.5, u), w = lerp(2.56, 2.28, u); return [m * (w - 0.02 - v * 0.115 + 0.02), lerp(1.98, 2.62, v), z]; }, F.glass);
  b.surface(12, 3, (u, v) => { const x = (u * 2 - 1) * 1.75; return [x * (1 + v * 0.12), lerp(2.08, 2.7, v), -2.42 + v * 0.72 + Math.abs(u * 2 - 1) ** 3 * 0.25 - 0.06]; }, F.glass);
  b.box(3.4, 1.35, 0.04, { y: 2.2, z: 1.74 }, F.glass);
  b.rounded(5.1, 0.12, 3.6, 0.05, { y: 3.66, z: 3.3 }, F.gel);
  for (const m of [-1, 1]) for (const z of [1.9, 4.9]) b.rod([m * 2.4, 1.52, z], [m * 2.4, 3.64, z], 0.035, 0.035, F.steel);
  b.rounded(3.2, 0.45, 0.65, 0.05, { x: -0.9, y: 1.74, z: 4.75 }, F.gel).rounded(3.2, 0.12, 0.65, 0.04, { x: -0.9, y: 2.0, z: 4.75 }, F.cushion).rounded(3.2, 0.5, 0.12, 0.05, { x: -0.9, y: 2.3, z: 5.05 }, F.cushion);
  b.box(1.5, 0.05, 0.8, { x: -1, y: 2.22, z: 3.7 }, F.teak).rod([-1, 1.5, 3.7], [-1, 2.2, 3.7], 0.05, 0.05, F.steel);
  b.rounded(0.95, 1, 0.3, 0.05, { x: 2.05, y: 2.3, z: 1.9 }, F.gel).box(0.5, 0.3, 0.05, { x: 2.05, y: 2.88, z: 1.96, rx: -0.4 }, { color: 0x0b1a22, rough: 0.1, glow: 1.6 }).rounded(0.9, 0.12, 0.45, 0.04, { x: 2.05, y: 2.1, z: 3.35 }, F.cushion).box(1.1, 0.1, 1.4, { x: 2.05, y: 1.56, z: 2.7 }, F.gel);
  mastRig(b, { z: -1.6, foot: 3, top: 19.4, r: 0.13, spreaders: [0.5], spread: 1.2, chain: [2.95, 1.7, -0.3], fore: [0, 1.75, -6.15], foreAt: 16.9 });
  winch(b, 2.5, 3.72, 2.2); winch(b, 1.6, 3.72, 2.2);
  navLights(b, 3.2, 2.35, -6.4, [0, 3.5, 5.1]);
  b.rod([-2.6, 1.5, 6.1], [-2.6, 3.2, 6.5], 0.018, 0.014, F.varnish);
  const rudder = new MeshBuilder();
  for (const x of hulls) rudder.prism([[-0.12, -0.3], [0.38, -0.3], [0.3, -1.3], [0, -1.3]], -0.03, 0.03, { ry: -Math.PI / 2, x }, { color: 0x2a2f34, rough: 0.8 });
  for (const m of [-1, 1]) for (const z of [-1.5, 2.2]) fender(fenders, m * 4.02, 0.3, z, 1.1);
  return { body: b, fenders, parts: [boomPart(0, [0, 4.25, -1.5], 6.1, 0.1, F.alu, (m) => { m.rod([0, 0, 5.4], [0, -0.75, 5.3], 0.012, 0.012, F.rope); }), wheelPart(0.42, [2.05, 2.62, 2.2], 0.2), { name: 'rudder', mesh: rudder, pivot: new Vector3(0, 0, 5.9) }] };
};

const spec: BoatSpec = {
  hull: { length: 13.7, beam: 1.72, draft: 0.68, freeboard: 1.55, sheerBow: 0.2, sheerStern: -0.75, transom: 0.72, rake: 0.05, fullness: 2.5, section: 2.7, chine: 0, rocker: 0.6 },
  hulls: [-3.05, 3.05], thruster: { force: 1300, t: 0.89, radius: 0.11 },
  sails: [main(-1.5, 4.3, 14.2, 6.1, 0.34), jib([0, 1.9, -6.2], [0, 16.6, -1.7], 5, 0.9)], crew: [{ pose: 'helm', at: [2.05, 1.62, 2.62] }, { pose: 'sit', at: [-1.6, 2.06, 4.7], yaw: 2.6 }], flag: [-2.6, 2.4, 6.4],
};

export default defineBoat({ id: 'catamaran', order: 60, spec, model, cruise: { speed: 3.8, depth: 6, share: 0.4, sail: true } });
