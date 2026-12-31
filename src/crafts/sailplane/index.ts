import { offers } from '../common/offers';
import type { CraftModule } from '../types';
import { controls } from './controls';
import { SailplaneCraft } from './craft';

/** 15 m sailplane with full three-axis controls, flaps, airbrakes and gear. */
const sailplane: CraftModule = {
  id: 'sailplane',
  order: 30,
  launches: ['aerotow', 'hillRoll'],
  cruise: { glide: [27, 0.7], agl: 800 },
  landscapes: ['farmland', 'plains', 'hills', 'highland'],
  options: [],
  controls: () => offers(controls),
  icon: 'M2 13.5L22 12.5C22 7.5 26 7.5 26 12.5L46 13.5V15L26 16.5L25 27L29.5 28V29.5H18.5V28L23 27L22 16.5L2 15Z',
  create: () => SailplaneCraft.load(),
};
export default sailplane;
