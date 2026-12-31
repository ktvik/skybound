import { lerp, smoothstep } from '@/core/math';
import { nordic } from '../../common/palettes';
import { massif, rolling, shelf } from '../../common/shapes';
import type { Landscape } from '../../types';

/** Deep, winding sea inlets between steep walls. */
const fjord: Landscape = {
  id: 'fjord',
  order: 20,
  palette: nordic,
  trees: [0.35, 0.25, 0.15, 0.25, 0],
  features: { rivers: 0.8, ponds: 0.4, roads: 0.5, rail: 0.6 },
  whales: 1,
  settlement: 0.45,
  create: ({ noise, noiseB }) => ({
    height(x, z) {
      const line = Math.abs(noiseB.fbm(x / 7000 + 0.21, z / 7000, 3, 0.3));
      const water = smoothstep(0.025, 0.1, line);
      const wall = smoothstep(0.085, 0.27, line);
      const high = 260 + massif(noise, noiseB, x, z, 3800, 1250);
      const low = 24 + rolling(noise, x, z, 700, 20);
      return shelf(lerp(lerp(-90, low, water), high, wall));
    },
    surface(x, z, h, slope, out) {
      const patch = noiseB.fbm(x / 380, z / 380, 3);
      out.forest = smoothstep(560, 360, h + patch * 150) * smoothstep(0.5, 0.36, slope) * smoothstep(-0.25, 0.12, patch) * smoothstep(3, 14, h);
      out.farm = smoothstep(80, 40, h) * smoothstep(4, 9, h) * smoothstep(0.045, 0.018, slope) * smoothstep(0.12, -0.12, patch);
      out.sand = 0;
      out.snowline = 1010 + patch * 160;
    },
  }),
};
export default fjord;
