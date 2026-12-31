import { TAU, lerp } from '@/core/math';
import { mulberry32, range } from '@/core/random';

export const SWELL_COUNT = 5, WIND_COUNT = 13, WAVE_COUNT = SWELL_COUNT + WIND_COUNT;
/** The longest waves feel the bed long before land, and turn towards it; see `refraction.ts`. The rest are under twenty metres long. */
export const FEELERS = 8;

/** Lengths of the swell in metres, from that of a storm to that of an old sea. */
const SWELL_LENGTHS = [230, 165, 118, 84, 60];
/** One wave of the spectrum: bearing away from the main one, wave number in deep water, and the phase it starts with. */
export interface Component { dir: number; k: number; phase: number }

export const COMPONENTS: readonly Component[] = ((): Component[] => {
  const rng = mulberry32(4711);
  return Array.from({ length: WAVE_COUNT }, (_, i) => {
    const swell = i < SWELL_COUNT, t = swell ? 0 : (i - SWELL_COUNT) / (WIND_COUNT - 1);
    const length = swell ? SWELL_LENGTHS[i]! * range(rng, 0.96, 1.04) : 46 * Math.pow(1.15 / 46, t) * range(rng, 0.92, 1.08);
    return { dir: (((i * 0.618034) % 1) - 0.5) * 2 * (swell ? 0.3 : lerp(0.55, 1.15, t)), k: TAU / length, phase: rng() * TAU };
  });
})();
