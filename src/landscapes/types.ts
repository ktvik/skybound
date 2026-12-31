import type { Noise2D } from '@/core/noise';
import type { Registered } from '@/core/registry';
import type { Rng } from '@/core/random';
import type { FeatureSpec } from '@/world/features';
import type { PlaceMap } from '@/maps/common/map';

/** Ground cover at one point. Rock is derived from slope in the shader. */
export interface Surface {
  forest: number;
  farm: number;
  sand: number;
  /** Altitude in metres where snow starts to settle. */
  snowline: number;
}

/** Base colours (sRGB hex) that tint the photographic detail textures. */
export interface Palette {
  grass: number;
  forest: number;
  rock: number;
  sand: number;
  soil: number;
}

export interface LandscapeContext {
  noise: Noise2D;
  /** A second, independent noise field. */
  noiseB: Noise2D;
  rng: Rng;
}

export interface LandscapeField {
  /** Terrain height in metres. Sea level is 0. */
  height(x: number, z: number): number;
  /** Fill `out` with ground cover. `slope` is 0 (flat) to 1 (vertical). */
  surface(x: number, z: number, h: number, slope: number, out: Surface): void;
}

/**
 * One landscape. The same contract serves the near ground (`near/`) and the
 * distant scenery (`horizon/`), so every horizon can also be flown into.
 */
export interface Landscape extends Registered {
  palette: Palette;
  /** Relative frequency of tree species: fir, slender fir, pine, broadleaf, gnarled. */
  trees: readonly [number, number, number, number, number];
  /** Rivers, ponds, roads and railway in the near area; horizons leave this out. */
  features?: FeatureSpec;
  /** Pods of whales off the coast. */
  whales?: number;
  /** Settlement density, 0..1. */
  settlement: number;
  /** A real place: covers near and far alike. */
  map?: PlaceMap;
  create(ctx: LandscapeContext): LandscapeField;
}
