import { lerp, smoothstep } from '@/core/math';
import type { Landform, LandformFactory } from '@/launches/types';
import type { Frame } from './frame';

const STEP = 12;

/** The ground as it is, evened out only where feet and wheels need it. */
export const siteLandform = (frame: Frame, launch: string): LandformFactory => ({ base }): Landform => {
  const { site } = frame, landing = site.landing ? frame.point(site.landing) : undefined;
  const common = { targetDistance: 0, real: true };
  if (site.strip) {
    const half = site.strip.length / 2, cz = 120 - half, w = site.strip.width / 2, n = Math.ceil(site.strip.length / STEP);
    // The runway follows the lie of the land without its bumps: a running mean over some seventy metres.
    const raw = Array.from({ length: n + 7 }, (_, i) => base(0, 120 - (i - 3) * STEP)), profile = Array.from({ length: n + 1 }, (_, i) => raw.slice(i, i + 7).reduce((s, v) => s + v, 0) / 7);
    const level = (z: number): number => { const t = Math.min(n - 1e-3, Math.max(0, (120 - z) / STEP)), i = Math.floor(t); return lerp(profile[i]!, profile[i + 1]!, t - i); };
    return {
      ...common, targetAt: { x: 0, z: cz }, strip: { x: 0, z: cz, halfWidth: w, halfLength: half },
      apply(x, z, h) { const d = Math.hypot(Math.max(0, Math.abs(x) - w - 14), Math.max(0, Math.abs(z - cz) - half - 25)); return d < 70 ? lerp(level(z), h, smoothstep(0, 70, d)) : h; },
      clearing: (x, z) => smoothstep(w + 45, w + 20, Math.abs(x)) * smoothstep(half + 260, half + 120, Math.abs(z - cz)),
    };
  }
  if (launch === 'planeDrop') return { ...common, asFound: !landing, targetAt: landing ?? { x: 0, z: 0 }, apply: (_x, _z, h) => h, clearing: () => 0 };
  if (launch === 'meadow') {
    const level = base(0, 0);
    return { ...common, targetAt: landing ?? { x: 0, z: 900 }, apply: (x, z, h) => lerp(level, h, smoothstep(34, 110, Math.hypot(x, z - 10))), mown: { x: 0, z: 9, radius: 24 }, clearing: (x, z) => smoothstep(80, 55, Math.hypot(x, z - 10)) };
  }
  if (launch === 'cliff') {
    // Firm ground to stand on, and air straight ahead.
    const y = base(0, 1);
    return {
      ...common, targetAt: landing!,
      apply(x, z, h) {
        const side = smoothstep(9, 3.5, Math.abs(x));
        if (side <= 0 || Math.abs(z) > 40) return h;
        if (z > -4.5) return lerp(h, y, side * smoothstep(9, 3, z));
        return lerp(h, Math.min(h, y - (-z - 4.5) * 9), side);
      },
      clearing: (x, z) => smoothstep(26, 14, Math.abs(x)) * smoothstep(-90, -60, z) * smoothstep(26, 14, z),
    };
  }
  // A slope to run down: the same tilt as the hill, without its bumps.
  const tilt = Math.min(0.42, (base(0, 9) - base(0, -30)) / 39), mid = base(0, 4) - tilt * 4;
  return {
    ...common, targetAt: landing!,
    apply(x, z, h) { const d = Math.hypot(x, Math.max(0, Math.abs(z + 10) - 16)); return d < 26 ? lerp(mid + tilt * z, h, smoothstep(9, 26, d)) : h; },
    clearing: (x, z) => smoothstep(48, 30, Math.abs(x)) * smoothstep(-170, -110, z) * smoothstep(40, 25, z),
  };
};

/** The same take-off seen from an origin that lies at `by` in its own coordinates. */
export const moved = (factory: LandformFactory, by: { x: number; z: number }): LandformFactory => (ground): Landform => {
  const l = factory({ ...ground, base: (x, z) => ground.base(x - by.x, z - by.z) }), shift = <T extends { x: number; z: number }>(p: T | undefined): T | undefined => p && { ...p, x: p.x - by.x, z: p.z - by.z };
  return { ...l, targetAt: shift(l.targetAt), strip: shift(l.strip), mown: shift(l.mown), apply: (x, z, h) => l.apply(x + by.x, z + by.z, h), clearing: (x, z) => l.clearing(x + by.x, z + by.z) };
};
