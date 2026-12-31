import { smoothstep } from '@/core/math';
import { lush } from '../../common/palettes';
import { rolling } from '../../common/shapes';
import type { Landscape } from '../../types';

/** Rounded green hills with woods and scattered farms. */
const hills: Landscape = {
  id: 'hills',
  order: 40,
  palette: lush,
  trees: [0.15, 0.05, 0.1, 0.65, 0.05],
  features: { rivers: 0.7, ponds: 0.8, roads: 0.8, rail: 0.75 },
  settlement: 0.5,
  create: ({ noise, noiseB }) => ({
    height: (x, z) =>
      95 + rolling(noise, x, z, 2100, 150, 3) + rolling(noiseB, x, z, 560, 26, 4) + rolling(noise, x + 900, z, 5200, 70, 2),
    surface(x, z, h, slope, out) {
      const patch = noiseB.fbm(x / 520, z / 520, 3);
      out.forest = smoothstep(0.0, 0.16, patch + slope * 0.7 - 0.08) * smoothstep(0.55, 0.4, slope);
      out.farm = smoothstep(0.08, -0.08, patch) * smoothstep(0.045, 0.018, slope);
      out.sand = 0;
      out.snowline = 4000;
    },
  }),
};
export default hills;
