import { preloadPilot } from '../common/pilot/pilotAsset';
import { jumpOffers } from '../common/canopy/skydiveControls';
import type { CraftModule } from '../types';
import { controls } from './controls';
import { ParachuteCraft } from './craft';

/** Skydiving: free fall on the belly, tracking, then a square canopy. */
const parachute: CraftModule = {
  id: 'parachute',
  order: 50,
  launches: ['planeDrop', 'cliff'],
  cruise: { glide: [8, 12], agl: 2000 },
  landscapes: ['farmland', 'plains', 'coast', 'whaleCoast', 'hills', 'fjord'],
  options: [],
  controls: () => jumpOffers(controls),
  icon: 'M6 13C8 4 40 4 42 13C37 10.5 34 10.5 30.5 13C27 10.5 21 10.5 17.5 13C14 10.5 11 10.5 6 13ZM7 14L23 26M17.5 14L23.5 26M30.5 14L24.5 26M41 14L25 26M24 26.5v4',
  create: async () => { await preloadPilot(); return new ParachuteCraft(); },
};
export default parachute;
