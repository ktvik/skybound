import { preloadPilot } from '../common/pilot/pilotAsset';
import { jumpOffers } from '../common/canopy/skydiveControls';
import type { CraftModule } from '../types';
import { controls } from './controls';
import { WingsuitCraft } from './craft';

/** Wingsuit: fly the body itself, then open a parachute to land. */
const wingsuit: CraftModule = {
  id: 'wingsuit',
  order: 40,
  launches: ['cliff', 'planeDrop'],
  cruise: { glide: [30, 16], agl: 2000 },
  landscapes: ['fjord', 'highland', 'canyon'],
  options: [],
  controls: () => jumpOffers(controls),
  icon: 'M24 3a3 3 0 1 0 .01 0ZM21 9.5L4 20L20 19L17 30L24 24L31 30L28 19L44 20L27 9.5Z',
  create: async () => { await preloadPilot(); return new WingsuitCraft(); },
};
export default wingsuit;
