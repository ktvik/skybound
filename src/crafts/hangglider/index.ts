import { preloadPilot } from '../common/pilot/pilotAsset';
import { offers } from '../common/offers';
import type { CraftModule } from '../types';
import { controls } from './controls';
import { HangGliderCraft } from './craft';

/** Topless flex-wing flown by shifting weight under the wing. */
const hangglider: CraftModule = {
  id: 'hangglider',
  order: 20,
  launches: ['hillFoot'],
  cruise: { glide: [12.5, 1.1], agl: 600 },
  landscapes: ['highland', 'hills', 'canyon', 'coast', 'whaleCoast', 'plains'],
  options: [],
  controls: () => offers(controls),
  icon: 'M24 5L46 17L25 13.5L2 17ZM24 12L18.5 24H29.5ZM17 21.5L33 23.5',
  create: async () => { await preloadPilot(); return new HangGliderCraft(); },
};
export default hangglider;
