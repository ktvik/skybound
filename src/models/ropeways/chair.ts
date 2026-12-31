import { DARK, STEEL } from './kit/finishes';
import type { Carrier } from './kit/types';

/** Chair for four. */
const chair: Carrier = {
  id: 'chair', order: 30, drop: 4.6, tower: 0.42, winter: true, spacing: 24,
  build(b) {
    b.rod([0, 0, 0], [0, -2.5, 0.1], 0.04, 0.04, STEEL, 6).box(2.8, 0.09, 0.5, { y: -3.7, z: 0.1 }, DARK).box(2.8, 0.65, 0.07, { y: -3.3, z: 0.36, rx: -0.2 }, DARK);
    b.rod([-1.4, -2.5, 0.1], [1.4, -2.5, 0.1], 0.035, 0.035, STEEL, 5).rod([-1.4, -2.5, 0.1], [-1.4, -3.7, 0.1], 0.03, 0.03, STEEL, 5).rod([1.4, -2.5, 0.1], [1.4, -3.7, 0.1], 0.03, 0.03, STEEL, 5);
  },
};
export default chair;
