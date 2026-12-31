import { type Finish, Pattern } from '@/models/kit/meshBuilder';
import type { Landmark } from '@/models/kit/landmark';

const CONCRETE: Finish = { color: 0x9a968c, rough: 0.92, pattern: Pattern.concrete }, DARK: Finish = { color: 0x23241f, rough: 0.9 };

/** The tall silo from the sixties that stands by itself where the road from the lake comes up to Kleppali. The place is judged from photographs. */
const silo: Landmark = {
  e: -13183, n: 6530584, reach: 7000,
  solid: [[0, 0, 4.2, 4.2, 10.4]],
  build(b) {
    b.rod([0, -1.5, 0], [0, 10.2, 0], 2.2, 2.2, CONCRETE, 24).rod([0, 10.2, 0], [0, 10.4, 0], 2.3, 2.3, CONCRETE, 24).rod([0, 10.38, 0], [0, 10.42, 0], 1.95, 1.95, DARK, 24);
    for (let y = 1.4; y < 10; y += 1.45) b.rod([0, y, 0], [0, y + 0.07, 0], 2.23, 2.23, { ...CONCRETE, color: 0x7f7c74 }, 24);
    // The shaft where the feed was thrown out, open towards the farm.
    b.box(0.9, 9.4, 0.8, { x: 2.3, y: 4.9 }, CONCRETE);
    for (let y = 1.2; y < 9.4; y += 1.45) b.box(0.05, 0.8, 0.5, { x: 2.76, y }, DARK);
  },
};
export default silo;
