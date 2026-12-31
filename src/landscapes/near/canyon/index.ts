import { smoothstep } from '@/core/math';
import { dry } from '../../common/palettes';
import { mesa, rolling } from '../../common/shapes';
import type { Landscape } from '../../types';

/** Red desert with stepped mesas and dry riverbeds. Strong thermals. */
const canyon: Landscape = {
  id: 'canyon',
  order: 70,
  palette: dry,
  trees: [0, 0, 0.15, 0.05, 0.8],
  features: { rivers: 0.25, ponds: 0, roads: 0.25, rail: 0.55 },
  settlement: 0.05,
  create: ({ noise, noiseB }) => ({
    height: (x, z) => 60 + mesa(noise, x, z, 2700, 620, 3) + rolling(noiseB, x, z, 520, 22, 5),
    surface(x, z, h, slope, out) {
      const patch = noiseB.fbm(x / 300, z / 300, 3);
      out.forest = 0;
      out.farm = 0;
      out.sand = smoothstep(0.32, 0.12, slope) * smoothstep(0.3, -0.25, patch);
      out.snowline = 4000;
    },
  }),
};
export default canyon;
