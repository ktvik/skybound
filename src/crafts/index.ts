import { createRegistry } from '@/core/registry';
import type { CraftModule } from './types';

/** Every folder in `crafts/` with an `index.ts` default export becomes selectable. */
export const crafts = createRegistry<CraftModule>(
  'craft',
  import.meta.glob<{ default: CraftModule }>('./*/index.ts', { eager: true }),
);
export type { Craft, CraftModule } from './types';
