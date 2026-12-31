import { smoothstep } from '@/core/math';
import { lush } from '../../common/palettes';
import { rolling } from '../../common/shapes';
import type { Landscape } from '../../types';

/** Patchwork of fields, hedges, farmsteads and small woods. */
const farmland: Landscape = {
  id: 'farmland',
  order: 60,
  palette: lush,
  trees: [0.15, 0, 0.1, 0.7, 0.05],
  features: { rivers: 0.7, ponds: 0.8, roads: 1, rail: 0.85 },
  settlement: 1,
  create: ({ noise, noiseB }) => ({
    height: (x, z) => 48 + rolling(noise, x, z, 2600, 42, 3) + rolling(noiseB, x, z, 700, 7, 3),
    surface(x, z, h, slope, out) {
      const patch = noiseB.fbm(x / 640, z / 640, 3);
      out.forest = smoothstep(0.2, 0.3, patch);
      out.farm = smoothstep(0.24, 0.17, patch) * smoothstep(0.05, 0.02, slope);
      out.sand = 0;
      out.snowline = 4000;
    },
  }),
};
export default farmland;
