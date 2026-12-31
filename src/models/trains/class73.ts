import type { Finish } from '../kit/meshBuilder';
import { bellows, BLACK, Body, bogie, pantograph, roofGear, works, type Nose, type Section } from './kit/body';
import type { Car, TrainSet } from './kit/types';

/** Type 73, Adtranz 1999: tilting train of four cars, 108.5 m, with a long nose. Night blue with light stripes behind the cab, as Sørtoget. */
const SECTION: Section = [[1.36, 0.42], [1.47, 0.9], [1.5, 1.6], [1.47, 2.4], [1.36, 3.1], [1.12, 3.55], [0.75, 3.8], [0.35, 3.88], [0, 3.9]];
const NIGHT: Finish = { color: 0x182750, rough: 0.22 }, DEEP: Finish = { color: 0x101b3c, rough: 0.3 }, SILVER: Finish = { color: 0xb4bac0, rough: 0.35, metal: 0.4 }, SKY: Finish = { color: 0x5f9ce0, rough: 0.3 }, PALE: Finish = { color: 0x9cc3ee, rough: 0.3 }, WHITE: Finish = { color: 0xdfe4e8, rough: 0.35 };
const NOSE: Nose = { length: 4.6, narrow: 0.42, drop: 0.7, curve: 1.9, chin: 1.0 };
const BANDS = [{ to: 0.95, finish: { color: 0x6c7378, rough: 0.5, metal: 0.2 } }, { to: 1.7, finish: DEEP }, { to: 3.35, finish: NIGHT }, { to: 9, finish: SILVER }];

const end: Car = {
  length: 27.8, bogies: 9.2,
  build(b) {
    const l = 27.6, h = l / 2, body = new Body(b, { length: l, section: SECTION, front: NOSE }).hull([{ to: 0.95, finish: BANDS[0]!.finish }, { to: 9, finish: NIGHT }]);
    // Silver roof behind the cab.
    for (const m of [-1, 1]) b.surface(4, 1, (u, v) => { const p = SECTION[4 + Math.round(u * 4)]!; return [m * p[0] * 1.004, p[1] + 0.012, v < 0.5 ? -h + 5.1 : h]; }, SILVER);
    body.panel(-h + 4.9, -h + 5.75, 0.95, 3.1, SKY, 0.012, 1.5).panel(-h + 6.15, -h + 6.6, 0.95, 3.1, PALE, 0.012, 1.5).panel(-h + 7.1, -h + 7.4, 0.95, 3.1, SKY, 0.012, 1.5);
    body.door(-h + 7.4, 0.95, 1.0, 3.05, NIGHT).panel(-h + 8.4, h - 2.1, 1.95, 2.8, BLACK, 0.015).door(h - 1.3, 0.95, 1.0, 3.05, WHITE);
    body.screen(0.3, 0.66, 0.92).panel(-h + 3.1, -h + 4.0, 2.35, 2.9, BLACK, 0.02).lights(1.1, 1.2);
    b.box(1.9, 0.42, 0.7, { y: 0.55, z: -h + 0.25 }, { color: 0xb9a53a, rough: 0.6 });
    roofGear(b, [[-4, 4, 0.7], [5, 5, 0.7]], 3.82); bogie(b, -9.4); works(b, -7, 7, 1.2); bogie(b, 9.4); bellows(b, h, 1.15, 3.4);
  },
};
const middle: Car = {
  length: 26.44, bogies: 9,
  build(b) {
    const l = 26.24, h = l / 2, body = new Body(b, { length: l, section: SECTION }).hull(BANDS);
    body.door(-h + 1.4, 0.95, 1.0, 3.05, WHITE).panel(-h + 2.4, h - 2.4, 1.95, 2.8, BLACK, 0.015).door(h - 1.4, 0.95, 1.0, 3.05, WHITE);
    for (let i = 1; i < 11; i++) body.panel(-h + 2.4 + (i * (l - 4.8)) / 11 - 0.04, -h + 2.4 + (i * (l - 4.8)) / 11 + 0.04, 1.95, 2.8, DEEP, 0.02);
    roofGear(b, [[-7, 4, 0.7], [3, 4, 0.7]], 3.82); pantograph(b, 8.6, 3.82);
    bogie(b, -9.2); works(b, -7, 7, 1.2); bogie(b, 9.2); bellows(b, h, 1.15, 3.4);
  },
};

const set: TrainSet = { id: 'class73', order: 20, speed: 40, roams: true, cars: [{ car: end }, { car: middle }, { car: middle, turned: true }, { car: end, turned: true }] };
export default set;
