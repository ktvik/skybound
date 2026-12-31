import { DARK, GLASS, PAINT } from './kit/finishes';
import type { Carrier } from './kit/types';

/** Riveted cabin of 1928. */
const oldCabin: Carrier = {
  id: 'old', order: 20, drop: 6.4, tower: 'lattice',
  build(b) {
    // Riveted cabin of 1928 with a curved roof and rows of small windows.
    b.box(0.3, 0.3, 2.6, { y: 0.2 }, DARK).box(0.22, 3.4, 0.3, { y: -1.7 }, DARK);
    for (const z of [-1, 1]) b.rod([0, 0.1, z], [0, -0.4, 0], 0.07, 0.07, DARK);
    b.rounded(2.2, 0.35, 3.7, 0.16, { y: -3.55 }, { color: 0xd8d4c6, rough: 0.6 }).box(2.1, 1.25, 3.5, { y: -5.75 }, PAINT);
    b.box(2, 1.2, 3.4, { y: -4.5 }, GLASS).box(2.16, 0.1, 3.56, { y: -5.1 }, { color: 0xe6dfcc, rough: 0.6 });
    for (const x of [-1, 1]) for (const z of [-1.7, -0.85, 0, 0.85, 1.7]) b.box(0.1, 1.25, 0.12, { x: x * 1.02, y: -4.5, z }, PAINT);
    for (const z of [-1, 1]) for (const x of [-0.5, 0.5]) b.box(0.12, 1.25, 0.1, { x, y: -4.5, z: z * 1.72 }, PAINT);
  },
};
export default oldCabin;
