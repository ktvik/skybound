import type { Noise2D } from '@/core/noise';
import { lerp, smoothstep } from '@/core/math';
import { lush } from '../../common/palettes';
import { rolling, shelf } from '../../common/shapes';
import type { Landscape } from '../../types';

/** Where the coast is rock rather than beach, 0..1. */
const headland = (noise: Noise2D, x: number, z: number): number => smoothstep(0, 0.16, noise.fbm(x / 1500 + 11, z / 1500, 2));

/** Grassy sea cliffs, long beaches and skerries. The sea lies ahead of take-off. */
const coast: Landscape = {
  id: 'coast',
  order: 30,
  palette: { ...lush, sand: 0xcbb892 },
  trees: [0.1, 0, 0.35, 0.4, 0.15],
  features: { rivers: 0.6, ponds: 0.5, roads: 0.7, rail: 0.5 },
  whales: 1,
  settlement: 0.4,
  create: ({ noise, noiseB }) => ({
    height(x, z) {
      const shore = z + 2300 + rolling(noiseB, x, z, 2600, 900, 4);
      const land = 7 + smoothstep(0, 2400, shore) * 110 + rolling(noise, x, z, 1100, 34) * smoothstep(0, 900, shore);
      const bed = noise.fbm(x / 900, z / 900, 4) * 60 - 26;
      // Knolls and gullies break skerries and headlands up into slabs, islets and shoals.
      const knolls = noiseB.fbm(x / 210 + 5, z / 210, 3) * 15 + noise.fbm(x / 62, z / 62 + 9, 2) * 4.5;
      const skerry = bed + knolls * smoothstep(-20, -4, bed);
      // Rocky headlands rise straight out of the sea between the beaches.
      const head = headland(noiseB, x, z) * smoothstep(-190, 40, shore) * smoothstep(1500, 500, shore);
      return shelf(lerp(Math.max(-60, skerry), land + head * (34 + knolls), smoothstep(-260, 120, shore)));
    },
    surface(x, z, h, slope, out) {
      const patch = noiseB.fbm(x / 420, z / 420, 3);
      out.forest = smoothstep(0.02, 0.22, patch) * smoothstep(9, 24, h) * smoothstep(0.4, 0.25, slope);
      out.farm = smoothstep(0.03, -0.1, patch) * smoothstep(12, 24, h) * smoothstep(0.05, 0.02, slope);
      const shore = z + 2300 + rolling(noiseB, x, z, 2600, 900, 4);
      out.sand = smoothstep(9, 4, h) * smoothstep(-330, -200, shore) * smoothstep(0.35, 0.1, headland(noiseB, x, z)) * smoothstep(0.3, 0.12, slope);
      out.snowline = 4000;
    },
  }),
};
export default coast;
