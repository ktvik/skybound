import { lattice } from '@/models/kit/parts';
import { Pattern, type Finish } from '@/models/kit/meshBuilder';
import type { Landmark } from '@/models/kit/landmark';

const WHITE: Finish = { color: 0xf2f1ec, rough: 0.6 };
const STONE: Finish = { color: 0x8c8a84, rough: 0.95, pattern: Pattern.concrete };
const PALE: Finish = { color: 0xe3e3dc, rough: 0.6 };
const DARK: Finish = { color: 0x4b5256, rough: 0.6 };
const RED: Finish = { color: 0xc23a26, rough: 0.5 };

/** The mast on Varberg, 70 m: a wide foot that narrows quickly into a slender red and white tower with aerials. */
const varbergMast: Landmark = {
  e: -24731, n: 6513690, rot: 12, reach: 16000, solid: [[0, 0, 7, 7, 14], [0, 0, 3, 3, 71]],
  lamps: [[0, 71.5, 0, 0xff2a18, 5, 3], [0, 36, 1.2, 0xff2a18, 3]],
  build(b) {
    lattice(b, (y) => 0.6 + 4.6 * Math.max(0, 1 - y / 44) ** 1.6, 64, 22, [RED, WHITE]);
    b.rod([0, 62, 0], [0, 70.6, 0], 0.24, 0.16, WHITE, 8);
    for (const [y, a, r] of [[34, 0.4, 0.9], [38, 2.6, 0.7], [41, 4.4, 1.1], [30, 5.4, 0.8]] as const) b.rod([Math.cos(a) * 1.4, y, Math.sin(a) * 1.4], [Math.cos(a) * 2, y, Math.sin(a) * 2], r, r, PALE, 16);
    for (let k = 0; k < 9; k++) for (const m of [-1, 1]) b.box(0.16, 1.9, 0.3, { x: m * 1, y: 46 + (k % 3) * 3.4, z: (Math.floor(k / 3) - 1) * 0.8 }, PALE);
    for (const y of [28, 45, 57]) b.box(3, 0.12, 3, { y }, DARK);
    b.box(6.5, 3.2, 5, { x: 9, y: 1.2, z: 2 }, PALE).box(7, 0.3, 5.5, { x: 9, y: 2.9, z: 2 }, DARK);
    for (const m of [-1, 1]) for (const k of [-1, 1]) b.box(1.6, 2.4, 1.6, { x: m * 5.2, y: -0.7, z: k * 5.2 }, STONE);
  },
};
export default varbergMast;
