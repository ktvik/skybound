import { nordic } from '../../common/palettes';
import type { Landscape } from '../../types';

/** Open ocean all the way to the sky. */
const sea: Landscape = {
  id: 'sea',
  order: 20,
  palette: nordic,
  trees: [1, 0, 0, 0, 0],
  settlement: 0,
  create: () => ({
    height: () => -160,
    surface(_x, _z, _h, _slope, out) {
      out.forest = out.farm = out.sand = 0;
      out.snowline = 4000;
    },
  }),
};
export default sea;
