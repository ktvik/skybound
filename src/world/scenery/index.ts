import { createRegistry } from '@/core/registry';
import type { LayerModule } from '../layer';

/** What a real place has that made-up country lacks: its own houses, ropeways, power lines, quays. One file per kind in `kinds/`. */
export const sceneryModules = createRegistry<LayerModule>('scenery', import.meta.glob<{ default: LayerModule }>('./kinds/*.ts', { eager: true }));
