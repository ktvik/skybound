import { boulder } from '@/models/nature/boulder';
import type { PropModule } from '../types';

/** Loose rocks near cliffs and above the tree line. */
const kind: PropModule = {
  id: 'boulder', order: 50, cell: 170, window: 11, perCell: 7,
  geometry: boulder,
  place(c) {
    for (let i = 0; i < 7; i++) {
      const x = c.x + c.rng() * c.size, z = c.z + c.rng() * c.size, s = 0.5 + c.rng() ** 5 * 4, k = c.rng(), yaw = c.rng() * 6.28;
      const p = c.probe(x, z);
      const wild = Math.min(1, p.slope * 3) + (p.h > p.cover.snowline - 450 ? 0.35 : 0);
      if (k > wild || p.h < 1 || p.clear > 0.3 || p.slope > 0.45) continue;
      c.emit(x, p.h + s * 0.15, z, yaw, s, 0x6f6c66);
    }
  },
};
export default kind;
