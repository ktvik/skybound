import { smoothstep } from '@/core/math';
import { dry } from '../../common/palettes';
import { mesa, rolling } from '../../common/shapes';
import type { Landscape } from '../../types';

/** Table mountains above a red desert. */
const mesas: Landscape = {
  id: 'mesas',
  order: 80,
  palette: dry,
  trees: [0, 0, 0, 0, 1],
  settlement: 0,
  create: ({ noise, noiseB }) => ({
    height: (x, z) => 50 + mesa(noise, x, z, 5200, 900, 2) + rolling(noiseB, x, z, 900, 30, 4),
    surface(_x, _z, _h, slope, out) {
      out.forest = out.farm = 0;
      out.sand = smoothstep(0.3, 0.1, slope);
      out.snowline = 4000;
    },
  }),
};
export default mesas;
