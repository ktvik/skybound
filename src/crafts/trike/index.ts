import { preloadPilot } from '../common/pilot/pilotAsset';
import { offers } from '../common/offers';
import type { CraftModule } from '../types';
import { controls } from './controls';
import { TrikeCraft } from './craft';

/** Weight-shift microlight: hang glider wing, three wheels and an engine. */
const trike: CraftModule = {
  id: 'trike',
  order: 38,
  launches: ['runway'],
  cruise: { glide: [21, 0], power: 0.62, agl: 300 },
  landscapes: ['plains', 'farmland', 'coast', 'whaleCoast', 'hills', 'fjord'],
  options: [],
  controls: () => offers(controls),
  icon: 'M24 2L46 11L25 8.5L2 11ZM24 7V20M24 9L16 17H32ZM17 20H31L29 25H19ZM24 25V29M19 25L13 29M29 25L35 29',
  create: async () => { await preloadPilot(); return new TrikeCraft(); },
};
export default trike;
