import type { Finish } from '../kit/meshBuilder';
import { coach } from './kit/coach';
import { el18 } from './kit/el18';
import type { TrainSet } from './kit/types';

const NIGHT: Finish = { color: 0x182750, rough: 0.24 }, DEEP: Finish = { color: 0x101b3c, rough: 0.35 }, SILVER: Finish = { color: 0xb9bfc4, rough: 0.35, metal: 0.35 }, GREY: Finish = { color: 0x7d858a, rough: 0.5 };
const loco = el18({ side: NIGHT, skirt: DEEP, roof: SILVER }), paint = { side: NIGHT, skirt: DEEP, roof: GREY, door: SILVER, line: { color: 0x5f9ce0, rough: 0.35 } }, seats = coach(paint), berths = coach(paint, 'berths');

/** Night train of the Sørland line: a blue El 18, coaches of type 5 and two sleepers. */
const set: TrainSet = { id: 'sleeperSouth', order: 50, speed: 36, cars: [{ car: loco }, { car: seats }, { car: seats }, { car: seats }, { car: berths }, { car: berths }] };
export default set;
