import type { OptionValues } from '@/core/options';
import { hash2, mulberry32, pick, type Rng } from '@/core/random';
import { horizonLandscapes, nearLandscapes, type Landscape } from '@/landscapes';
import { landformOf } from '@/launches/landforms';
import { openPlace, places } from '@/maps';
import type { Pivot } from '@/maps/types';
import { HeightField } from '../heightField';

/** All that decides the shape of the ground. Plain data, so it can be sent to a worker. */
export interface GroundSpec { seed: number; near: string; site: string; launch: string; launchOptions: OptionValues; horizon: string; /** Where the origin lies, when it is not the take-off. */ pivot?: Pivot }

export interface Groundwork {
  place: Awaited<ReturnType<typeof openPlace>> | null;
  landscapes: [near: Landscape, a: Landscape, b: Landscape];
  field: HeightField;
  /** Goes on where the choice of landscapes left off. */
  rng: Rng;
}

/** Makes the ground. The game and the worker that builds its chunks both do this, and get the very same. */
export async function groundwork(spec: GroundSpec): Promise<Groundwork> {
  const rng = mulberry32(hash2(spec.seed, 3));
  const place = places.has(spec.near) ? await openPlace(spec.near, spec.site, spec.launch, spec.pivot) : null;
  const near = place?.landscape ?? nearLandscapes.get(spec.near);
  const fixed = horizonLandscapes.has(spec.horizon) && !place;
  const a = place ? near : fixed ? horizonLandscapes.get(spec.horizon) : pick(rng, horizonLandscapes.list);
  const b = place || fixed ? a : pick(rng, horizonLandscapes.list.filter((h) => h !== a));
  const field = new HeightField(near, a, b, spec.seed, place?.landform ?? landformOf(spec.launch, spec.launchOptions));
  return { place, landscapes: [near, a, b], field, rng };
}
