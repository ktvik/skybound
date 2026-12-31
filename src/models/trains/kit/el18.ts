import type { Finish } from '../../kit/meshBuilder';
import { BLACK, Body, bogie, pantograph, ROOF, RUBBER, works, type Nose, type Section } from './body';
import type { Car } from './types';

/** El 18, SLM and Adtranz 1996: 18.5 m, a Swiss Re 460 for Norway, with ribbed sides and a cab at each end. */
const SECTION: Section = [[1.42, 0.55], [1.5, 0.95], [1.5, 2.9], [1.42, 3.2], [1.12, 3.7], [0.8, 3.95], [0, 4.05]];
const CAB: Nose = { length: 2.7, narrow: 0.2, drop: 0.6, curve: 1.35, chin: 1.5 };

export const el18 = (paint: { side: Finish; skirt: Finish; roof: Finish }): Car => ({
  length: 18.5, bogies: 5.5,
  build(b) {
    const l = 17.6, h = l / 2, body = new Body(b, { length: l, section: SECTION, front: CAB, back: CAB }).hull([{ to: 0.95, finish: paint.skirt }, { to: 3.25, finish: paint.side }, { to: 9, finish: paint.roof }]);
    // Pressed ribs along the machine room.
    for (let y = 1.35; y < 3; y += 0.17) for (const m of [-1, 1]) b.box(0.05, 0.05, l - 7.2, { x: m * 1.51, y }, paint.side);
    for (const e of [-1, 1] as const) {
      body.screen(0.3, 0.94, 1.02, BLACK, e).lights(0.95, 1.55, e, 0.03);
      const z = (d: number): number => e * (h - d), pair = (a: number, c: number): [number, number] => (a < c ? [a, c] : [c, a]);
      body.panel(...pair(z(2.95), z(3.6)), 1.1, 3.05, ROOF, 0.016).panel(...pair(z(1.75), z(2.6)), 2.35, 3.0, BLACK, 0.02);
      for (const m of [-1, 1]) b.rod([m * 0.88, 1.06, z(0)], [m * 0.88, 1.06, z(-0.5)], 0.11, 0.11, RUBBER, 8).rod([m * 0.88, 1.06, z(-0.5)], [m * 0.88, 1.06, z(-0.56)], 0.24, 0.24, RUBBER, 12);
      b.box(2.7, 0.55, 0.4, { y: 0.45, z: z(0.15), rx: e * 0.3 }, ROOF);
    }
    for (let k = 0; k < 7; k++) for (const m of [-1, 1]) b.box(0.42, 0.3, 1.1, { x: m * 1.12, y: 3.62, z: -4.2 + k * 1.4, rz: m * -0.95 }, RUBBER);
    pantograph(b, -4.4, 3.98); b.box(1.5, 0.12, 1.7, { y: 4.1, z: 4.4 }, RUBBER);
    bogie(b, -5.5, 2.8, 0.56); works(b, -3.4, 3.4, 1.2); bogie(b, 5.5, 2.8, 0.56);
  },
});
