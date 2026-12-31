import { range } from '@/core/random';
import { smoothstep, TAU } from '@/core/math';
import { volcanic } from '../../common/palettes';
import { rolling, volcano } from '../../common/shapes';
import type { Landscape } from '../../types';

/** Lonely snow-topped cones rising from low country. */
const volcanoes: Landscape = {
  id: 'volcanoes',
  order: 90,
  palette: volcanic,
  trees: [0.2, 0, 0.5, 0.3, 0],
  settlement: 0,
  create({ noise, noiseB, rng }) {
    const start = rng() * TAU;
    const cones = Array.from({ length: 6 }, (_, i) => {
      const a = start + (i / 6) * TAU + range(rng, -0.35, 0.35);
      const d = range(rng, 15000, 25000);
      return { x: Math.cos(a) * d, z: Math.sin(a) * d, r: range(rng, 5500, 9000), h: range(rng, 1500, 2900) };
    });
    return {
      height(x, z) {
        let h = 70 + rolling(noise, x, z, 3200, 60, 4);
        for (const c of cones) h += volcano(x, z, c.x, c.z, c.r, c.h) * (1 + 0.1 * noiseB.fbm(x / 900, z / 900, 4));
        return h;
      },
      surface(x, z, h, slope, out) {
        const patch = noiseB.fbm(x / 800, z / 800, 3);
        out.forest = smoothstep(700, 380, h + patch * 200) * smoothstep(-0.2, 0.1, patch) * smoothstep(0.5, 0.35, slope);
        out.farm = 0;
        out.sand = smoothstep(600, 900, h);
        out.snowline = 1550 + patch * 300;
      },
    };
  },
};
export default volcanoes;
