import type { Finish, MeshBuilder } from '../kit/meshBuilder';
import { bellows, BLACK, Body, bogie, pantograph, roofGear, works, type Nose, type Section } from './kit/body';
import type { Car, TrainSet } from './kit/types';

/** Type 72, AnsaldoBreda 2002: four cars, 85.57 m, with steep cabs. Silver over petrol blue, orange doors, as on the Jæren line. */
const SECTION: Section = [[1.46, 0.45], [1.55, 0.95], [1.55, 2.6], [1.5, 3.1], [1.3, 3.55], [0.95, 3.82], [0.5, 3.94], [0, 3.97]];
const SILVER: Finish = { color: 0xb9bfc3, rough: 0.32, metal: 0.35 }, PETROL: Finish = { color: 0x1d4a63, rough: 0.35 }, LINE: Finish = { color: 0xb8cf3c, rough: 0.4 }, GREY: Finish = { color: 0x7d8488, rough: 0.5, metal: 0.2 }, ORANGE: Finish = { color: 0xe2601c, rough: 0.4 };
const CAB: Nose = { length: 2.1, narrow: 0.12, drop: 0.56, curve: 1.15, chin: 1.35 };
const BANDS = [{ to: 1.18, finish: PETROL }, { to: 1.25, finish: LINE }, { to: 3.2, finish: SILVER }, { to: 9, finish: GREY }];

const end: Car = {
  length: 21.975, bogies: 7.4,
  build(b: MeshBuilder) {
    const l = 21.8, h = l / 2, body = new Body(b, { length: l, section: SECTION, front: CAB }).hull(BANDS);
    body.panel(-h + 0.35, -h + 2.6, 1.3, 3.2, PETROL, 0.01, 0.5).panel(-h + 2.1, -h + 2.9, 1.15, 3.05, SILVER, 0.02).panel(-h + 2.3, -h + 2.7, 2.05, 2.85, BLACK, 0.026);
    body.windows(-h + 3.6, -h + 7.1, 2, 1.85, 2.75).windows(-h + 9.6, -h + 14.6, 3, 1.85, 2.75).windows(-h + 17, h - 0.6, 3, 1.85, 2.75);
    body.door(-h + 8.3, 1.5, 0.78, 2.95, ORANGE).door(-h + 15.8, 1.5, 0.78, 2.95, ORANGE);
    body.screen(0.2, 0.93, 1.15).lights(1.05, 1.28, -1, 0.02);
    b.box(2.6, 0.5, 0.5, { y: 0.72, z: -h - 0.02 }, BLACK).rod([0, 0.95, -h], [0, 0.95, -h - 0.42], 0.17, 0.17, BLACK, 10);
    roofGear(b, [[-h + 6, 5, 0.8], [2, 4.5, 0.8], [h - 3.2, 3, 0.75]], 3.9, GREY);
    bogie(b, -7.4); works(b, -5, 5.2, 1.25); bogie(b, 7.6); bellows(b, h, 1.2, 3.5);
  },
};
const middle: Car = {
  length: 20.81, bogies: 7.2,
  build(b) {
    const l = 20.6, h = l / 2, body = new Body(b, { length: l, section: SECTION }).hull(BANDS);
    body.windows(-h + 0.6, -h + 4.4, 2, 1.85, 2.75).windows(-h + 6.9, h - 6.9, 4, 1.85, 2.75).windows(h - 4.4, h - 0.6, 2, 1.85, 2.75);
    body.door(-h + 5.65, 1.5, 0.78, 2.95, ORANGE).door(h - 5.65, 1.5, 0.78, 2.95, ORANGE);
    roofGear(b, [[-h + 3, 3.6, 0.8], [h - 5, 6, 0.8]], 3.9, GREY); pantograph(b, -1.4, 3.9);
    bogie(b, -7.4); works(b, -5, 5, 1.25); bogie(b, 7.4); bellows(b, h, 1.2, 3.5);
  },
};

const set: TrainSet = { id: 'class72', order: 10, speed: 36, roams: true, cars: [{ car: end }, { car: middle }, { car: middle, turned: true }, { car: end, turned: true }] };
export default set;
