import { barn } from '@/models/buildings/barn';
import { range } from '@/core/random';
import type { PropModule } from '../types';

/** Big red barns beside the fields. */
const kind: PropModule = {
  id: 'barn', order: 20, cell: 900, window: 11, perCell: 4, solid: [6.2, 10, 13.2],
  geometry: barn,
  place(c) {
    let roads = 0;
    c.roadside((p, dx, dz) => {
      roads++;
      const roll = c.rng(), side = c.rng() < 0.5 ? -1 : 1, gap = p.w + range(c.rng, 24, 38), scale = range(c.rng, 0.85, 1.1), turn = c.rng() * 0.5 - 0.25;
      if (roll > c.settlement * 0.11) return;
      const x = p.x - dz * side * gap, z = p.z + dx * side * gap, q = c.probe(x, z);
      if (q.h < 4 || q.slope > 0.03 || q.clear > 0.02 || q.cover.farm < 0.3) return;
      c.emit(x, q.h, z, Math.atan2(dx, dz) + turn, scale, 0x8e2c20);
    });
    if (roads || Math.max(Math.abs(c.x), Math.abs(c.z)) < 5400) return;
    for (let i = 0; i < 2; i++) {
      if (c.rng() > c.settlement * 0.7) continue;
      const x = c.x + c.rng() * c.size, z = c.z + c.rng() * c.size, yaw = c.rng() * 3.14;
      const p = c.probe(x, z);
      if (p.h < 5 || p.slope > 0.025 || p.clear > 0.02 || p.cover.farm < 0.4) continue;
      c.emit(x, p.h, z, yaw, range(c.rng, 0.85, 1.1), 0x8e2c20);
    }
  },
};
export default kind;
