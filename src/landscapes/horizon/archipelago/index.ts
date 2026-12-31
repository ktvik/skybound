import { smoothstep } from '@/core/math';
import { nordic } from '../../common/palettes';
import { islands, shelf } from '../../common/shapes';
import type { Landscape } from '../../types';

/** Coast that breaks up into islands and skerries. */
const archipelago: Landscape = {
  id: 'archipelago',
  order: 30,
  palette: nordic,
  trees: [0.4, 0.2, 0.3, 0.1, 0],
  settlement: 0.2,
  create: ({ noise, noiseB }) => ({
    height(x, z) {
      const land = islands(noise, x, z, 3600, -0.06);
      return shelf(land * (land > 0 ? 900 : 260) * (0.75 + 0.5 * noiseB.get(x / 9000, z / 9000)));
    },
    surface(x, z, h, slope, out) {
      const patch = noiseB.fbm(x / 500, z / 500, 3);
      out.forest = smoothstep(-0.1, 0.15, patch) * smoothstep(8, 26, h) * smoothstep(0.5, 0.35, slope);
      out.farm = 0;
      out.sand = 0;
      out.snowline = 4000;
    },
  }),
};
export default archipelago;
