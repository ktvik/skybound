import { villageChurch } from '@/models/buildings/villageChurch';
import type { PropModule } from '../types';

/** White village church with a slate spire; a handy landmark. */
const kind: PropModule = {
  id: 'church', order: 30, cell: 3200, window: 5, perCell: 1, solid: [4.8, 12, 13],
  geometry: villageChurch,
  place(c) {
    if (c.rng() > c.settlement * 1.2) return;
    for (let i = 0; i < 6; i++) {
      const x = c.x + c.rng() * c.size, z = c.z + c.rng() * c.size, yaw = c.rng() * 6.28;
      const p = c.probe(x, z);
      if (p.h < 6 || p.slope > 0.03 || p.clear > 0.01 || p.cover.forest > 0.3) continue;
      c.emit(x, p.h, z, yaw, 1.1);
      return;
    }
  },
};
export default kind;
