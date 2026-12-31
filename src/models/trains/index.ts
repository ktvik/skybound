import { createRegistry } from '@/core/registry';
import type { TrainSet } from './kit/types';

export { lengthOf, type Car, type TrainSet } from './kit/types';
/** Every train, by id. A new file in this folder is all it takes. */
export const trainSets = createRegistry<TrainSet>('train', import.meta.glob<{ default: TrainSet }>(['./*.ts', '!./index.ts'], { eager: true }));
