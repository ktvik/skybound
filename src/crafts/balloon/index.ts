import { preloadPilot } from '../common/pilot/pilotAsset';
import { offers } from '../common/offers';
import type { CraftModule } from '../types';
import { controls } from './controls';
import { BalloonCraft } from './craft';

/** Hot-air balloon: burner, vent and whatever the wind is doing at each height. */
const balloon: CraftModule = {
  id: 'balloon',
  order: 45,
  launches: ['meadow'],
  cruise: { glide: [0, 0], agl: 300 },
  landscapes: ['farmland', 'hills', 'plains', 'fjord'],
  options: [
    { id: 'motor', type: 'choice', label: 'option.motor', default: 'none',
      choices: [{ value: 'none', label: 'option.motor.none' }, { value: 'electric', label: 'option.motor.electric' }] },
    { id: 'company', type: 'choice', label: 'option.company', default: 'jumper',
      choices: [{ value: 'jumper', label: 'option.company.jumper' }, { value: 'none', label: 'option.company.none' }] },
  ],
  controls: () => offers(() => controls(true, true)),
  icon: 'M24 2C31 2 35 7 35 12C35 17 30 20 28 23H20C18 20 13 17 13 12C13 7 17 2 24 2ZM24 2C20 7 20 17 22.5 23M24 2C28 7 28 17 25.5 23M21 23L21.5 26M27 23L26.5 26M20.5 26H27.5V30H20.5Z',
  create: async (options) => { await preloadPilot(); return new BalloonCraft(options.motor === 'electric', options.company !== 'none'); },
};
export default balloon;
