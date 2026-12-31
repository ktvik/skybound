import { createRegistry } from '@/core/registry';
import type { LaunchModule } from './types';

/** Every folder in `launches/` with an `index.ts` default export becomes available. */
export const launches = createRegistry<LaunchModule>(
  'launch',
  import.meta.glob<{ default: LaunchModule }>('./*/index.ts', { eager: true }),
);
export type { Launch, LaunchModule } from './types';
