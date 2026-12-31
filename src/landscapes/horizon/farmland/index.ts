import { smoothstep } from '@/core/math';
import { lush } from '../../common/palettes';
import { rolling } from '../../common/shapes';
import type { Landscape } from '../../types';

/** Farm country with a patchwork that fades into the haze. */
const farmland: Landscape = {
  id: 'farmland',
  order: 60,
  palette: lush,
  trees: [0.1, 0, 0.1, 0.8, 0],
  settlement: 0.3,
  create: ({ noise, noiseB }) => ({
    height: (x, z) => 60 + rolling(noise, x, z, 5200, 75, 4),
    surface(x, z, _h, slope, out) {
      const patch = noiseB.fbm(x / 1100, z / 1100, 3);
      out.forest = smoothstep(0.16, 0.26, patch);
      out.farm = (1 - out.forest) * smoothstep(0.05, 0.02, slope);
      out.sand = 0;
      out.snowline = 4000;
    },
  }),
};
export default farmland;
