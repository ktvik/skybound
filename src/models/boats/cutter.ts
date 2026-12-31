import { Vector3 } from 'three';
import { lerp } from '@/core/math';
import { type Finish, MeshBuilder, Pattern } from '../kit/meshBuilder';
import { defineBoat } from './kit/defineBoat';
import { hullPoint } from './kit/hull';
import { type BoatModel, boomPart, cabin, cleat, coil, deck, F, fender, type FenderSpec, foilPart, gunwale, mastRig, type MovingPart, navLights, paint, shell } from './kit/parts';
import { gaff, jib } from './kit/sails';
import type { BoatSpec } from './kit/types';

const model = ({ hull: h }: BoatSpec): BoatModel => {
  const b = new MeshBuilder(), fenders: FenderSpec[] = [];
  const white: Finish = { color: 0xe9e6dc, rough: 0.4, pattern: Pattern.cladding };
  shell(b, h, { side: white, bottom: { color: 0x7a2c1e, rough: 0.75 }, stripe: paint(0x24513a), stripeAt: 0.16 });
  deck(b, h, 0, 0.999, { ...F.teak, color: 0xb0926a }, { drop: 0.28, camber: 0.05 });
  for (const m of [-1, 1]) b.surface(30, 2, (u, v) => { const [x, y, z] = hullPoint(h, u * 0.995, 1); return [m * (x - 0.05), y - 0.3 + v * 0.3, z]; }, white, [14, 0.3]);
  gunwale(b, h, 0.055, F.spar, { out: -0.02 });
  gunwale(b, h, 0.035, { color: 0x24513a, rough: 0.4 }, { up: -0.32, out: 0.02 });
  b.prism([[-4.6, 0.1], [5.7, 0.15], [6.6, -0.95], [-2.2, -0.75]], -0.13, 0.13, { ry: -Math.PI / 2, y: -1.15 }, { color: 0x7a2c1e, rough: 0.75 });
  const house: Finish = { color: 0xa2622c, rough: 0.22, pattern: Pattern.timber };
  cabin(b, [{ z: 3.3, w: 0.95, y0: 0.7, y1: 1.62 }, { z: 0.4, w: 1.05, y0: 0.7, y1: 1.55 }], { ...F.gelMatte, color: 0xe6dfcb }, { crown: 0.1, tuck: 0.99 });
  for (const m of [-1, 1]) { b.box(0.05, 0.62, 2.92, { x: m * 1.04, y: 1.04, z: 1.85 }, house); for (const z of [0.95, 1.85, 2.75]) b.rod([m * 1.05, 1.15, z], [m * 1.08, 1.15, z], 0.12, 0.12, F.bronze, 14).rod([m * 1.06, 1.15, z], [m * 1.09, 1.15, z], 0.095, 0.095, F.glass, 14); }
  b.box(1.9, 0.62, 0.05, { y: 1.04, z: 0.38 }, house).box(1.95, 0.75, 0.05, { y: 1.08, z: 3.33 }, house).box(0.6, 0.7, 0.06, { y: 1.1, z: 3.36 }, F.oak);
  b.rounded(0.95, 0.35, 0.9, 0.04, { y: 0.95, z: -3.6 }, house).box(0.7, 0.03, 0.66, { y: 1.14, z: -3.6 }, F.glass);
  b.box(1.1, 0.3, 1.3, { y: 0.9, z: -0.5 }, house).box(1.2, 0.05, 1.4, { y: 1.07, z: -0.5 }, F.oak);
  b.box(1.5, 0.05, 1.5, { y: 0.72, z: 4.55 }, F.teak);
  for (const m of [-1, 1]) { b.box(0.4, 0.42, 1.5, { x: m * 0.85, y: 0.92, z: 4.65 }, house); b.box(0.12, 0.5, 0.12, { x: m * 0.5, y: 1.1, z: -5.2 }, F.oak); cleat(b, m * 1.8, 1.05, 3.8, 1.6); fender(fenders, m * 2.4, 0.15, 0.8, 1.1); }
  b.rod([-0.6, 1.15, -5.2], [0.6, 1.15, -5.2], 0.13, 0.13, F.oak, 12);
  b.rod([0, 1.65, -5.5], [0, 2.3, -10], 0.12, 0.07, F.spar, 10).rod([0, 2.25, -9.8], [0, 0.35, -6.9], 0.012, 0.012, F.wire);
  mastRig(b, { z: -1.95, foot: 0.7, top: 12.9, r: 0.17, chain: [2.3, 1.2, -1.3], fore: [0, 2.28, -9.8], foreAt: 11.6, f: F.spar, wire: 0.013 });
  mastRig(b, { z: 4.35, foot: 0.7, top: 9, r: 0.12, chain: [1.75, 1.2, 4.9], f: F.spar, wire: 0.011 });
  for (const m of [-1, 1]) {
    b.rod([m * 2.28, 1.2, -1.75], [0, 10.6, -1.8], 0.012, 0.012, F.tar, 4).rod([m * 2.2, 1.2, -2.2], [0, 10.6, -1.8], 0.012, 0.012, F.tar, 4);
    for (let i = 1; i < 14; i++) { const k = i / 17; b.rod([m * lerp(2.28, 0, k), lerp(1.2, 10.6, k), lerp(-1.3, -1.75, k)], [m * lerp(2.2, 0, k), lerp(1.2, 10.6, k), lerp(-2.2, -1.85, k)], 0.008, 0.008, F.tar, 4); }
  }
  b.rod([0, 2.0, -6.6], [0, 9.8, -2], 0.012, 0.012, F.wire);
  b.box(0.7, 0.35, 0.5, { x: -0.7, y: 0.9, z: 3.8 }, F.orange).rod([0, 1, 7], [0, 2.9, 7.6], 0.022, 0.016, F.varnish);
  coil(b, 1.2, 0.76, -2.2, 0.24); coil(b, -1.3, 0.76, -1, 0.24);
  navLights(b, 1.75, 2.6, -1.4, [0, 2, 7.1]);
  const tackle = (len: number, drop: number) => (m: MeshBuilder): void => { for (const x of [-0.04, 0.04]) m.rod([x, 0, len], [x * 3, -drop, len - 0.4], 0.01, 0.01, F.rope, 4); };
  const parts: MovingPart[] = [boomPart(0, [0, 2.12, -1.75], 7.4, 0.1, F.spar, tackle(6.8, 1.1)), boomPart(1, [0, 2.28, 4.55], 3.5, 0.07, F.spar, tackle(3.2, 1.1))];
  [[0, 7.2, 5.2, -1.75, 9.45], [1, 4.6, 2.8, 4.55, 6.98]].forEach(([i, , peak, z, y]) => { const g = new MeshBuilder(); g.rod([0, -0.1, -0.1], [0, peak! * 0.72, peak! * 0.66], 0.075, 0.05, F.spar, 9); parts.push({ name: `gaff${i as number}`, mesh: g, pivot: new Vector3(0, y!, z!) }); });
  parts.push(foilPart('rudder', [[0, 1.5], [0.12, 1.5], [0.72, 0], [0.8, -1.95], [-0.35, -2.05]], 0.09, [0, 0, 6.95], { color: 0x7a2c1e, rough: 0.7 }, (m) => { m.tube([[0, 1.45, 0.1], [0, 1.6, -0.6], [0, 1.52, -2.1]], 0.04, F.spar, 8); }));
  return { body: b, fenders, parts };
};

const spec: BoatSpec = {
  hull: { length: 14.2, beam: 4.65, draft: 1.25, freeboard: 1.0, sheerBow: 0.78, sheerStern: 0.42, transom: 0.03, rake: 0.5, fullness: 2.5, section: 2.1, chine: 0, rocker: 0.35 },
  hulls: [0],
  sails: [gaff(-1.75, 2.2, 7.2, 7.4, 5.2), gaff(4.55, 2.35, 4.6, 3.5, 2.8), jib([0, 1.9, -6.7], [0, 9.7, -2.1], 3.7, 0.4), jib([0, 2.3, -9.7], [0, 11.6, -2.2], 4.7, 0.8)].map((s) => ({ ...s, color: 0xd9c9a4 })),
  crew: [{ pose: 'tiller', at: [0.82, 1.14, 5.1] }, { pose: 'stand', at: [-1.35, 0.76, -2.9], yaw: 0.3 }, { pose: 'sit', at: [0.95, 1.6, 1.3], yaw: -Math.PI / 2 }], flag: [0, 2.2, 7.1],
};

export default defineBoat({ id: 'cutter', order: 50, spec, model, cruise: { speed: 3, depth: 7, share: 0.5, sail: true } });
