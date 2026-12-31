import { createRegistry } from '@/core/registry';
import type { Landscape } from './types';

/** Auto-discovered catalogues. Add a file/folder with a default export to extend. */
export const nearLandscapes = createRegistry<Landscape>(
  'near landscape',
  import.meta.glob<{ default: Landscape }>('./near/*/index.ts', { eager: true }),
);
export const horizonLandscapes = createRegistry<Landscape>(
  'horizon landscape',
  import.meta.glob<{ default: Landscape }>('./horizon/*/index.ts', { eager: true }),
);
export type { Landscape, LandscapeField, Palette, Surface } from './types';
