import { Vector3 } from 'three';
import { MeshBuilder, Pattern } from '../kit/meshBuilder';
import { defineBoat } from './kit/defineBoat';
import { type BoatModel, boomPart, deck, F, mastRig, paint, shell } from './kit/parts';
import { jib, main } from './kit/sails';
import type { BoatSpec } from './kit/types';

const model = ({ hull: h, hulls }: BoatSpec): BoatModel => {
  const b = new MeshBuilder();
  for (const off of hulls) {
    shell(b, h, { side: F.gel, off, stripe: paint(0xd4402a), stripeAt: 0.1 });
    deck(b, h, 0, 0.999, F.gelMatte, { off, camber: 0.12 });
  }
  const W = 1.12;
  for (const z of [-0.6, 1.75]) b.rod([-W - 0.1, 0.4, z], [W + 0.1, 0.4, z], 0.045, 0.045, F.alu, 12);
  b.surface(10, 10, (u, v) => { const x = (u * 2 - 1) * (W - 0.12), z = -0.55 + v * 2.25; return [x, 0.4 - 0.05 * Math.sin(u * Math.PI) * Math.sin(v * Math.PI), z]; }, { color: 0x23282e, rough: 0.95, pattern: Pattern.canvas }, [2, 2.2]);
  for (const m of [-1, 1]) b.tube([[m * 0.18, 0.44, -0.4], [m * 0.18, 0.47, 0.6], [m * 0.18, 0.44, 1.6]], 0.02, { color: 0xd4402a, rough: 0.9 }, 5);
  b.rod([-W, 0.42, -2.35], [W, 0.42, -2.35], 0.03, 0.03, F.alu);
  mastRig(b, { z: -0.6, foot: 0.45, top: 8.9, r: 0.05, chain: [W + 0.12, 0.4, 0.1], fore: [0, 0.45, -2.5], foreAt: 6.3, wire: 0.005 });
  const rudder = new MeshBuilder();
  for (const m of [-1, 1]) rudder.prism([[0, 0.35], [0.18, 0.35], [0.2, -0.62], [0.05, -0.62]], -0.01, 0.01, { ry: -Math.PI / 2, x: m * W }, F.black).rod([m * W, 0.36, 0.08], [m * W * 0.9, 0.42, -0.7], 0.016, 0.014, F.alu);
  rudder.rod([-W * 0.9, 0.42, -0.7], [W * 0.9, 0.42, -0.7], 0.014, 0.014, F.alu).rod([0, 0.42, -0.7], [0.75, 0.62, -1.9], 0.011, 0.01, F.black);
  return { body: b, parts: [{ name: 'rudder', mesh: rudder, pivot: new Vector3(0, 0, 2.68) }, boomPart(0, [0, 0.93, -0.55], 2.25, 0.03)] };
};

const spec: BoatSpec = {
  hull: { length: 5.5, beam: 0.44, draft: 0.17, freeboard: 0.36, sheerBow: 0.2, sheerStern: -0.05, transom: 0.55, rake: 0.05, fullness: 2.2, section: 2.6, chine: 0, rocker: 0.55 },
  hulls: [-1.12, 1.12],
  sails: [main(-0.55, 0.95, 7.7, 2.3, 0.22), jib([0, 0.62, -2.55], [0, 5.9, -0.72], 1.75)], crew: [{ pose: 'hike', at: [1.12, 0.42, 0.9], jacket: 0x1f6fae }, { pose: 'hike', at: [1.12, 0.42, 0.1], jacket: 0xe08a1e }], flag: null,
};

export default defineBoat({ id: 'beachcat', order: 30, spec, model, cruise: { speed: 5, depth: 3, share: 0.35, sail: true, lake: 1 } });
