import { DARK } from './kit/finishes';
import type { Carrier } from './kit/types';

/** T-bar. */
const tBar: Carrier = {
  id: 'bar', order: 40, drop: 3, tower: 0.17, winter: true, stored: true, spacing: 16,
  build(b) {
    b.rod([0, 0, 0], [0, -1.7, 0], 0.03, 0.03, DARK, 5).rod([-0.5, -1.7, 0], [0.5, -1.7, 0], 0.035, 0.035, DARK, 5);
  },
};
export default tBar;
