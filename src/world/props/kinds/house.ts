import { farmHouse } from '@/models/buildings/farmHouse';
import { pick, range } from '@/core/random';
import type { PropModule } from '../types';

const WALLS = [0x9c3324, 0xe9e5da, 0xc79a45, 0xe9e5da, 0x8b2f22, 0x5d6f78];

/** Timber houses facing the road; beyond the road network, small loose clusters. */
const kind: PropModule = {
  id: 'house', order: 10, cell: 640, window: 13, perCell: 16, solid: [3.9, 7.6, 5.6],
  geometry: farmHouse,
  place(c) {
    const { hamlets } = c.field.features.plan;
    let roads = 0;
    c.roadside((p, dx, dz, road) => {
      roads++;
      let near = Infinity;
      for (const h of hamlets) near = Math.min(near, Math.hypot(h.x - p.x, h.z - p.z));
      for (const side of [-1, 1]) {
        const roll = c.rng(), gap = p.w + range(c.rng, 11, 19), color = pick(c.rng, WALLS), scale = range(c.rng, 0.9, 1.12), turn = c.rng() > 0.4 ? 1.571 : 0;
        // Dense in the hamlet, thinning out along the way.
        if (roll > c.settlement * (near < 230 ? 1 : near < 420 ? 0.45 : road === 'road' ? 0.05 : 0.035)) continue;
        const x = p.x - dz * side * gap, z = p.z + dx * side * gap, q = c.probe(x, z);
        if (q.h < 3 || q.slope > 0.035 || q.clear > 0.1 || Math.abs(q.h - p.y) > 4) continue;
        c.emit(x, q.h, z, Math.atan2(dx, dz) + turn, scale, color);
      }
    });
    if (roads || Math.max(Math.abs(c.x), Math.abs(c.z)) < 5400 || c.rng() > c.settlement * 0.75) return;
    const x0 = c.x + range(c.rng, 0.2, 0.8) * c.size, z0 = c.z + range(c.rng, 0.2, 0.8) * c.size;
    const n = 1 + Math.floor(c.rng() * c.rng() * 8), yaw = c.rng() * 3.14;
    for (let i = 0; i < n; i++) {
      const x = x0 + range(c.rng, -75, 75), z = z0 + range(c.rng, -75, 75);
      const color = pick(c.rng, WALLS), turn = c.rng() > 0.5 ? 1.57 : 0, s = range(c.rng, 0.9, 1.15);
      const p = c.probe(x, z);
      if (p.h < 4 || p.slope > 0.035 || p.clear > 0.02 || p.cover.forest > 0.45 || p.h > p.cover.snowline - 500) continue;
      c.emit(x, p.h, z, yaw + turn, s, color);
    }
  },
};
export default kind;
