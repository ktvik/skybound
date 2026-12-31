import { createRegistry } from '@/core/registry';
import type { Rng } from '@/core/random';
import type { Berth, Vessel } from './kit/types';

/** Every boat and ship, by id. A new file in this folder is all it takes. */
export const vessels = createRegistry<Vessel>('vessel', import.meta.glob<{ default: Vessel }>(['./*.ts', '!./index.ts'], { eager: true }));

/** Draws a vessel, each as likely as its weight says. */
export function drawVessel(rng: Rng, weight: (v: Vessel) => number | undefined): Vessel {
  const all = vessels.list.filter((v) => weight(v));
  let r = rng() * all.reduce((sum, v) => sum + weight(v)!, 0);
  return all.find((v) => (r -= weight(v)!) <= 0) ?? all[0]!;
}
export const drawMoored = (rng: Rng, berth: Berth): Vessel => drawVessel(rng, (v) => v.moored?.[berth]);
