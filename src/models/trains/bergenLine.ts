import type { Finish } from '../kit/meshBuilder';
import { coach } from './kit/coach';
import { el18 } from './kit/el18';
import type { TrainSet } from './kit/types';

const GREY: Finish = { color: 0x565e64, rough: 0.45, metal: 0.25 }, SILVER: Finish = { color: 0xaeb5b9, rough: 0.35, metal: 0.4 }, RED: Finish = { color: 0xb3221d, rough: 0.3 }, DARK: Finish = { color: 0x3b4247, rough: 0.5 };
const loco = el18({ side: SILVER, skirt: GREY, roof: GREY }), car = coach({ side: RED, skirt: DARK, roof: GREY, door: { color: 0x8f1a16, rough: 0.35 }, line: SILVER });

/** The Bergen line: El 18 in silver and grey with seven red coaches of type 7. */
const set: TrainSet = { id: 'bergenLine', order: 40, speed: 38, roams: true, cars: [{ car: loco }, ...Array.from({ length: 7 }, () => ({ car }))] };
export default set;
