import { lush } from '../../common/palettes';
import { rolling } from '../../common/shapes';
import type { Landscape } from '../../types';

/** Endless flat country. */
const plains: Landscape = {
  id: 'plains',
  order: 40,
  palette: { ...lush, grass: 0x7d7b50 },
  trees: [0, 0, 0.1, 0.9, 0],
  settlement: 0.1,
  create: ({ noise, noiseB }) => ({
    height: (x, z) => 24 + rolling(noise, x, z, 6000, 26, 3),
    surface(x, z, _h, slope, out) {
      const patch = noiseB.fbm(x / 1500, z / 1500, 3);
      out.forest = patch > 0.25 ? 0.8 : 0;
      out.farm = patch < 0.1 && slope < 0.03 ? 0.7 : 0;
      out.sand = 0;
      out.snowline = 4000;
    },
  }),
};
export default plains;
