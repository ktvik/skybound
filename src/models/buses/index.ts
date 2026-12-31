import { createRegistry } from '@/core/registry';
import type { BusModel } from './kit/bus';

export { busShape, BUS_LENGTH, type BusModel } from './kit/bus';
/** Every bus, by id. A new file in this folder is all it takes. */
export const buses = createRegistry<BusModel>('bus', import.meta.glob<{ default: BusModel }>(['./*.ts', '!./index.ts'], { eager: true }));
