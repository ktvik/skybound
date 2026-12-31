import { preloadPilot } from '../common/pilot/pilotAsset';
import { offers } from '../common/offers';
import type { CraftModule } from '../types';
import { controls } from './controls';
import { ThreeAxisCraft } from './craft';

/** Three-axis microlight: a small high-wing aeroplane with a cabin. */
const threeaxis: CraftModule = {
  id: 'threeaxis',
  order: 40,
  launches: ['runway'],
  cruise: { glide: [31, 0], power: 0.62, agl: 400 },
  landscapes: ['farmland', 'plains', 'hills', 'fjord', 'coast', 'whaleCoast'],
  options: [],
  controls: () => offers(controls),
  icon: 'M2 8H46M24 8V10M17 10H31L33 18C33 23 29 25 24 25S15 23 15 18ZM17 22L13 28M31 22L35 28M24 25V29M7 17H15M33 17H41M8 8L17 20M40 8L31 20',
  create: async () => { await preloadPilot(); return new ThreeAxisCraft(); },
};
export default threeaxis;
