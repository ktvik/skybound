import { smoothstep } from '@/core/math';
import { rolling } from '../../common/shapes';
import { dry, lush } from '../../common/palettes';
import type { Landscape } from '../../types';

/** Wide open grassland with a few low swells and shallow ponds. */
const plains: Landscape = {
  id: 'plains',
  order: 50,
  palette: { ...lush, grass: 0x7a784c, soil: dry.soil },
  trees: [0, 0, 0.1, 0.75, 0.15],
  features: { rivers: 0.6, ponds: 0.8, roads: 0.6, rail: 0.8 },
  settlement: 0.2,
  create: ({ noise, noiseB }) => ({
    height: (x, z) => 26 + rolling(noise, x, z, 3400, 26, 4) + rolling(noiseB, x, z, 600, 4, 3),
    surface(x, z, h, slope, out) {
      const patch = noiseB.fbm(x / 700, z / 700, 4);
      out.forest = smoothstep(0.24, 0.38, patch) * 0.8;
      out.farm = smoothstep(0.1, -0.12, noise.fbm(x / 2400, z / 2400, 2)) * 0.9;
      out.sand = 0;
      out.snowline = 4000;
    },
  }),
};
export default plains;
