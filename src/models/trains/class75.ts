import type { Finish } from '../kit/meshBuilder';
import { bellows, BLACK, Body, bogie, pantograph, roofGear, works, type Nose, type Section } from './kit/body';
import type { Car, TrainSet } from './kit/types';

/** Type 75, Stadler FLIRT 2012: five cars that share bogies, 105.5 m, 3.2 m wide. Dark green with a black face, as Vy on the Voss line. */
const SECTION: Section = [[1.5, 0.4], [1.6, 0.85], [1.6, 2.5], [1.56, 3.0], [1.4, 3.55], [1.1, 3.95], [0.6, 4.12], [0, 4.16]];
const GREEN: Finish = { color: 0x08382f, rough: 0.24 }, DARK: Finish = { color: 0x062a26, rough: 0.3 }, GREY: Finish = { color: 0x525b60, rough: 0.5, metal: 0.2 }, DOOR: Finish = { color: 0x9fb5b1, rough: 0.35 }, MINT: Finish = { color: 0x63c7a8, rough: 0.35 };
const NOSE: Nose = { length: 3.1, narrow: 0.3, drop: 0.62, curve: 1.75, chin: 1.25 };
const BANDS = [{ to: 0.8, finish: GREY }, { to: 1.45, finish: DARK }, { to: 3.5, finish: GREEN }, { to: 9, finish: GREY }];

const end: Car = {
  length: 22.6, bogies: 8.6,
  build(b) {
    const l = 22.5, h = l / 2, body = new Body(b, { length: l, section: SECTION, front: NOSE }).hull(BANDS);
    body.panel(-h + 0.5, -h + 3.0, 1.5, 3.4, BLACK, 0.012, 0.35).screen(0.06, 0.985, 1.12).lights(1.15, 1.42);
    body.panel(-h + 3.6, -h + 4.35, 0.95, 3.1, DARK, 0.014).panel(-h + 3.75, -h + 4.2, 2.1, 2.95, BLACK, 0.02);
    // The mark: a V in mint on the side.
    body.panel(-h + 5.75, -h + 6.05, 1.55, 3.3, MINT, 0.013, -0.7).panel(-h + 5.95, -h + 6.25, 1.55, 3.3, MINT, 0.013, 0.7);
    body.door(-h + 9.2, 1.3, 0.8, 2.95, DOOR).door(h - 5.6, 1.3, 0.8, 2.95, DOOR).panel(-h + 10.3, h - 6.6, 1.75, 2.75, BLACK, 0.015).panel(h - 4.6, h - 0.5, 1.75, 2.75, BLACK, 0.015);
    b.box(2.2, 0.45, 0.4, { y: 0.62, z: -h + 0.12 }, BLACK).rod([0, 0.98, -h + 0.2], [0, 0.98, -h - 0.32], 0.17, 0.17, BLACK, 10);
    roofGear(b, [[-h + 7, 5.5, 1], [4.5, 7, 1]], 4.04, GREY); bogie(b, -h + 4.6, 2.7); works(b, -4, h - 2.4, 1.3); bogie(b, h, 2.7); bellows(b, h, 1.3, 3.8);
  },
};
const middle = (wire: boolean): Car => ({
  length: 20.1, bogies: 10.05,
  build(b) {
    const l = 19.6, h = l / 2, body = new Body(b, { length: l, section: SECTION }).hull(BANDS);
    body.panel(-h + 0.5, -h + 4.4, 1.75, 2.75, BLACK, 0.015).panel(-h + 6.4, h - 6.4, 1.75, 2.75, BLACK, 0.015).panel(h - 4.4, h - 0.5, 1.75, 2.75, BLACK, 0.015);
    body.door(-h + 5.4, 1.3, 0.8, 2.95, DOOR).door(h - 5.4, 1.3, 0.8, 2.95, DOOR);
    roofGear(b, wire ? [[-5, 5, 1], [6, 4, 1]] : [[-4.6, 6, 1], [4.6, 6, 1]], 4.04, GREY);
    if (wire) pantograph(b, 0.6, 4.1);
    works(b, -h + 2.2, h - 2.2, 1.3); bogie(b, 10.05, 2.7); bellows(b, 10.05, 1.3, 3.8);
  },
});
const plain = middle(false), powered = middle(true);

const set: TrainSet = { id: 'class75', order: 30, speed: 40, roams: true, cars: [{ car: end }, { car: powered }, { car: plain }, { car: powered }, { car: end, turned: true }] };
export default set;
