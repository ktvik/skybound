import { smoothstep } from '@/core/math';
import { lush } from '../../common/palettes';
import { rolling } from '../../common/shapes';
import type { Landscape } from '../../types';

/** Layer upon layer of blue-green wooded hills. */
const hills: Landscape = {
  id: 'hills',
  order: 50,
  palette: lush,
  trees: [0.3, 0.1, 0.1, 0.5, 0],
  settlement: 0.1,
  create: ({ noise, noiseB }) => ({
    height: (x, z) => 210 + rolling(noise, x, z, 3600, 330, 5),
    surface(x, z, _h, slope, out) {
      const patch = noiseB.fbm(x / 900, z / 900, 3);
      out.forest = smoothstep(-0.12, 0.1, patch + slope * 0.5);
      out.farm = smoothstep(-0.05, -0.2, patch) * smoothstep(0.05, 0.02, slope);
      out.sand = 0;
      out.snowline = 4000;
    },
  }),
};
export default hills;
