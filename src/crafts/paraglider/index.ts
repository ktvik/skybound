import { preloadPilot } from '../common/pilot/pilotAsset';
import { offers } from '../common/offers';
import type { CraftModule } from '../types';
import { controls } from './controls';
import { ParagliderCraft } from './craft';

/** Paraglider, optionally with a paramotor on the back. */
const paraglider: CraftModule = {
  id: 'paraglider',
  order: 10,
  launches: ['hillFoot'],
  cruise: { glide: [10.2, 1.1], agl: 600 },
  landscapes: ['hills', 'fjord', 'highland', 'coast', 'whaleCoast', 'farmland'],
  options: [
    { id: 'motor', type: 'choice', label: 'option.motor', default: 'none',
      choices: [{ value: 'none', label: 'option.motor.none' }, { value: 'paramotor', label: 'option.motor.paramotor' }] },
  ],
  controls: () => offers((free) => controls(free, true)),
  icon: 'M3 15C8 3 40 3 45 15C36 9 12 9 3 15ZM5 15L22.5 25M15 11.5L23 25M33 11.5L25 25M43 15L25.5 25M24 25a2.5 2.5 0 1 0 .01 0Z',
  create: async (options) => { await preloadPilot(); return new ParagliderCraft(options.motor === 'paramotor'); },
};
export default paraglider;
