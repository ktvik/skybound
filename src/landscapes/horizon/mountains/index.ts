import { smoothstep } from '@/core/math';
import { alpine } from '../../common/palettes';
import { massif } from '../../common/shapes';
import type { Landscape } from '../../types';

/** A wall of snow-capped peaks. */
const mountains: Landscape = {
  id: 'mountains',
  order: 10,
  palette: alpine,
  trees: [0.5, 0.3, 0.2, 0, 0],
  settlement: 0,
  create: ({ noise, noiseB }) => ({
    height: (x, z) => 60 + massif(noise, noiseB, x, z, 6800, 2700, 7),
    surface(x, z, h, slope, out) {
      const patch = noiseB.fbm(x / 900, z / 900, 3);
      out.forest = smoothstep(760, 480, h + patch * 200) * smoothstep(0.5, 0.35, slope);
      out.farm = 0;
      out.sand = 0;
      out.snowline = 1180 + patch * 260;
    },
  }),
};
export default mountains;
