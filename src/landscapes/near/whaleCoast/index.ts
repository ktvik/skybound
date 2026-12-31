import type { Noise2D } from '@/core/noise';
import { lerp, smoothstep } from '@/core/math';
import { nordic } from '../../common/palettes';
import { massif, rolling } from '../../common/shapes';
import type { Landscape } from '../../types';

/** Metres inland from the shoreline. The land reaches out on the left; the open sea lies ahead and to the right. */
const inland = (noise: Noise2D, x: number, z: number): number =>
  z + 1250 + (x < 0 ? -x * 0.7 : -x * 0.12) + rolling(noise, x, z, 2100, 820, 4);

/** Pointed peaks straight out of the sea, a green shelf at their feet, white beaches and deep water close to land. Made for whales. */
const whaleCoast: Landscape = {
  id: 'whaleCoast',
  order: 25,
  palette: { ...nordic, grass: 0x616b3c, rock: 0x6f6d69, sand: 0xe0d8c4 },
  trees: [0.05, 0, 0.1, 0.75, 0.1],
  features: { rivers: 0.5, ponds: 0.6, roads: 0.7, rail: 0, harbour: 'fishing' },
  whales: 3,
  settlement: 0.5,
  create: ({ noise, noiseB }) => ({
    height(x, z) {
      const s = inland(noiseB, x, z);
      // Peaks stand back from the beach and leave the ground around take-off free.
      const room = smoothstep(900, 2300, Math.hypot(x, z + 300)), alps = (massif(noise, noiseB, x, z, 2500, 1) ** 1.35) * 1500;
      const shelf = 5 + smoothstep(0, 700, s) * 16 + rolling(noise, x, z, 420, 9, 3) * smoothstep(0, 260, s);
      const land = shelf + alps * smoothstep(320, 1300, s) * room;
      // Beaches slope gently, then the bed drops into the deep sound.
      const bed = -Math.min(-s * 0.055, 5) - smoothstep(-90, -900, s) * 95;
      // Islands and skerries, but not in the deep water off the mouth.
      const isle = noise.fbm(x / 1500 + 7, z / 1500, 4) - 0.13 - smoothstep(-1500, -700, s) * 0.3 - smoothstep(1700, 700, Math.hypot(x - 900, z + 3300)) * 0.5;
      const rock = isle > 0 ? isle * 900 + noiseB.fbm(x / 90, z / 90, 3) * 8 : isle * 420;
      return lerp(Math.max(bed, Math.min(rock, 420) - 2), land, smoothstep(-12, 12, s));
    },
    surface(x, z, h, slope, out) {
      const patch = noiseB.fbm(x / 340, z / 340, 3), s = inland(noiseB, x, z);
      out.forest = smoothstep(0.02, 0.24, patch) * smoothstep(12, 26, h) * smoothstep(260, 140, h + patch * 80) * smoothstep(0.5, 0.36, slope) * 0.9;
      out.farm = smoothstep(0.06, -0.1, patch) * smoothstep(9, 16, h) * smoothstep(90, 45, h) * smoothstep(0.05, 0.02, slope);
      out.sand = smoothstep(7.5, 4.5, h) * smoothstep(0.3, 0.14, slope) * (s > -900 ? 1 : 0.35);
      out.snowline = 760 + patch * 170;
    },
  }),
};
export default whaleCoast;
