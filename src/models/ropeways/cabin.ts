import { DARK, GLASS, PAINT, STEEL } from './kit/finishes';
import type { Carrier } from './kit/types';

/** Glazed cabin with two bogies. */
const cabin: Carrier = {
  id: 'large', order: 10, drop: 8.2, tower: 'lattice',
  build(b) {
    // Running gear with two bogies, hanger, and a cabin glazed all round.
    b.box(0.5, 0.35, 4.4, { y: 0.25 }, DARK);
    for (const z of [-1.7, -0.6, 0.6, 1.7]) for (const x of [-0.42, 0.42]) b.rod([x - 0.06, 0.12, z], [x + 0.06, 0.12, z], 0.2, 0.2, STEEL, 10);
    b.box(0.42, 5, 0.55, { y: -2.4 }, STEEL).box(1.9, 0.25, 2.6, { y: -4.9 }, DARK);
    const w = 3.1, l = 5.6, top = -5.1, h = 3.05;
    b.rounded(w, 0.34, l, 0.16, { y: top - 0.1 }, PAINT).rounded(w, 0.85, l, 0.2, { y: top - h + 0.4 }, PAINT);
    b.box(w - 0.1, h - 1, l - 0.1, { y: top - 1.25 }, GLASS);
    for (const x of [-1, 1]) for (const z of [-1, -0.34, 0.34, 1]) b.box(0.1, h - 0.9, 0.12, { x: x * (w / 2 - 0.04), y: top - 1.25, z: z * (l / 2 - 0.06) }, PAINT);
    for (const z of [-1, 1]) b.box(0.1, h - 0.9, 0.1, { y: top - 1.25, z: z * (l / 2 - 0.03) }, PAINT);
  },
};
export default cabin;
