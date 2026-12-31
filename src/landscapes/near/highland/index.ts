import { lerp, smoothstep } from '@/core/math';
import { alpine } from '../../common/palettes';
import { massif, rolling, valley } from '../../common/shapes';
import type { Landscape } from '../../types';

/** High mountains with glacial valleys, lakes and a tree line. */
const highland: Landscape = {
  id: 'highland',
  order: 10,
  palette: alpine,
  trees: [0.4, 0.3, 0.25, 0.05, 0],
  features: { rivers: 0.9, ponds: 0.6, roads: 0.35, rail: 0.6 },
  settlement: 0.25,
  create: ({ noise, noiseB }) => ({
    height(x, z) {
      const wall = valley(noiseB, x, z, 6200, 0.05, 0.34);
      const peaks = massif(noise, noiseB, x, z, 3600, 1650);
      return lerp(14 + rolling(noise, x, z, 900, 26), 170 + peaks, wall);
    },
    surface(x, z, h, slope, out) {
      const patch = noiseB.fbm(x / 420, z / 420, 3);
      out.forest = smoothstep(640, 430, h + patch * 160) * smoothstep(0.42, 0.28, slope) * smoothstep(-0.32, 0.1, patch);
      out.farm = smoothstep(70, 30, h) * smoothstep(0.045, 0.018, slope) * smoothstep(0.1, -0.15, patch);
      out.sand = 0;
      out.snowline = 1130 + patch * 180;
    },
  }),
};
export default highland;
