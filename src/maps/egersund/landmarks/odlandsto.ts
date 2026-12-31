import { gabled } from '@/models/kit/parts';
import { type Finish, Pattern } from '@/models/kit/meshBuilder';
import type { Landmark } from '@/models/kit/landmark';

const BOARD: Finish = { color: 0x4a2f22, rough: 0.85, pattern: Pattern.timber }, TURF: Finish = { color: 0x5b6b33, rough: 1 }, RED: Finish = { color: 0x7c1f1c, rough: 0.6 }, WHITE: Finish = { color: 0xe9e6dc, rough: 0.6 }, PANE: Finish = { color: 0x151c22, rough: 0.12 }, STONE: Finish = { color: 0x85827a, rough: 0.95, pattern: Pattern.stone };

/** The waiting house on the quay at Odlandstø: dark boards under a turf roof, beside M/K Ørsdølen. */
const house: Landmark = {
  e: -14930.8, n: 6529244, rot: 25, y: 64.1, reach: 5000,
  solid: [[0, 0, 6.6, 4.8, 3.6]],
  build(b) {
    b.box(7, 3.4, 5.2, { y: -1.65 }, STONE);
    gabled(b, -3.2, 3.2, 0, 4.6, 2.3, 3.6, BOARD, TURF);
    b.box(0.95, 1.95, 0.1, { x: -1.4, y: 1, z: 2.32 }, RED).box(1.1, 0.9, 0.08, { x: 1.2, y: 1.45, z: 2.32 }, WHITE).box(0.9, 0.7, 0.12, { x: 1.2, y: 1.45, z: 2.32 }, PANE);
    for (const m of [-1, 1]) b.box(0.08, 0.9, 1.1, { x: m * 3.22, y: 1.45 }, WHITE).box(0.12, 0.7, 0.9, { x: m * 3.22, y: 1.45 }, PANE);
    // A bench under the eaves, looking out over the lake.
    b.box(2.4, 0.07, 0.4, { x: 0.4, y: 0.48, z: -2.65 }, BOARD).box(0.1, 0.45, 0.35, { x: -0.6, y: 0.22, z: -2.65 }, BOARD).box(0.1, 0.45, 0.35, { x: 1.4, y: 0.22, z: -2.65 }, BOARD);
  },
};
export default house;
