import { lerp, smoothstep } from '@/core/math';
import type { LandformFactory, Shaping } from '../types';

/** Open field with a landing place some way downwind. */
const meadow: LandformFactory = ({ base }) => {
  const level = Math.max(6, base(0, 0));
  // Search downwind (+Z) for ground that is dry and even.
  let best = { x: 0, z: 1000 }, score = Infinity;
  for (let i = 0; i < 120; i++) {
    const d = 700 + 900 * ((i * 0.618) % 1), a = (((i * 0.7548) % 1) - 0.65) * 1.5, x = Math.sin(a) * d, z = Math.cos(a) * d, h = base(x, z);
    if (h < 6) continue;
    const s = Math.abs(base(x + 80, z) - h) + Math.abs(base(x, z + 80) - h) + Math.abs(base(x - 80, z - 80) - h) + Math.abs(d - 1000) * 0.01;
    if (s < score) { score = s; best = { x, z }; }
  }
  return {
    targetDistance: 0,
    targetAt: best,
    apply: (x, z, h) => lerp(level, h, smoothstep(45, 230, Math.hypot(x, z - 10))),
    mown: { x: 0, z: 9, radius: 24 },
    clearing: (x, z) => smoothstep(95, 60, Math.hypot(x, z - 10)),
  };
};

const landform: Shaping = () => meadow;
export default landform;
