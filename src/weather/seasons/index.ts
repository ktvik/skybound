import { createRegistry } from '@/core/registry';
import type { Season } from '../types';

const seasons = createRegistry<Season>('season', import.meta.glob<{ default: Season }>(['./*.ts', '!./index.ts'], { eager: true }));

/** Season of a month, 1..12. */
export const seasonOf = (month: number): Season => seasons.get(month < 3 || month > 11 ? 'winter' : month < 6 ? 'spring' : month < 9 ? 'summer' : 'autumn');
