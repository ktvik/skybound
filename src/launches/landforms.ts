import type { OptionValues } from '@/core/options';
import type { LandformFactory, Shaping } from './types';

/** How each launch shapes its ground, without everything else a launch is made of. */
const shapes = import.meta.glob<Shaping>('./*/landform.ts', { eager: true, import: 'default' });

export function landformOf(launch: string, options: OptionValues): LandformFactory {
  const shape = shapes[`./${launch}/landform.ts`];
  if (!shape) throw new Error(`Launch "${launch}" lacks a landform`);
  return shape(options);
}
