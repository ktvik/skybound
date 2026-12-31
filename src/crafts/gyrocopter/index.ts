import { preloadPilot } from '../common/pilot/pilotAsset';
import { offers } from '../common/offers';
import type { CraftModule } from '../types';
import { controls } from './controls';
import { GyrocopterCraft } from './craft';

/** Autogyro: an unpowered rotor for lift, a propeller for speed. */
const gyrocopter: CraftModule = {
  id: 'gyrocopter',
  order: 42,
  launches: ['runway'],
  cruise: { glide: [27, 0], power: 0.62, agl: 300 },
  landscapes: ['farmland', 'plains', 'fjord', 'coast', 'whaleCoast', 'hills', 'canyon'],
  options: [],
  controls: () => offers(controls),
  icon: 'M3 4H45M26 4V14M12 18C12 14 17 13 22 14H29C31 14 32 16 32 19S30 23 27 23H18C14 23 12 21 12 18ZM32 19L44 16M44 10V22M34 14V24M18 23L15 28M27 23L30 28',
  create: async () => { await preloadPilot(); return new GyrocopterCraft(); },
};
export default gyrocopter;
