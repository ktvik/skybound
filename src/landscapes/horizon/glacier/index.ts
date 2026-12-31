import { lerp, smoothstep } from '@/core/math';
import { alpine } from '../../common/palettes';
import { massif, rolling } from '../../common/shapes';
import type { Landscape } from '../../types';

/** A broad ice cap with dark peaks breaking through. */
const glacier: Landscape = {
  id: 'glacier',
  order: 70,
  palette: { ...alpine, rock: 0x55585c },
  trees: [1, 0, 0, 0, 0],
  settlement: 0,
  create: ({ noise, noiseB }) => ({
    height(x, z) {
      const dome = 900 + rolling(noiseB, x, z, 9000, 420, 3);
      const peaks = massif(noise, noiseB, x, z, 5200, 2500, 7);
      return lerp(dome, peaks, smoothstep(dome - 160, dome + 160, peaks));
    },
    surface(x, z, _h, slope, out) {
      out.forest = out.farm = out.sand = 0;
      out.snowline = 640 + slope * 300 + noiseB.fbm(x / 1200, z / 1200, 2) * 200;
    },
  }),
};
export default glacier;
