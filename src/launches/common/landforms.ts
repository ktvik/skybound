import { clamp, lerp, smoothMax, smoothstep, DEG } from '@/core/math';
import type { Landform, LandformFactory } from '../types';

type Base = (x: number, z: number) => number;

/** Typical valley height ahead of take-off (lower quartile, above water). */
function valleyFloor(base: Base): number {
  const h: number[] = [];
  for (let i = -3; i <= 3; i++) for (let j = 1; j <= 7; j++) h.push(base(i * 260, -j * 480));
  h.sort((a, b) => a - b);
  return Math.max(10, h[Math.floor(h.length * 0.25)]!);
}

/** Lowers terrain that would block the view and flight path ahead. */
const openCorridor = (x: number, z: number, h: number, floor: number): number => {
  const m = smoothstep(2700, 1300, Math.abs(x)) * smoothstep(-6500, -4600, z) * smoothstep(1500, 300, z);
  return h > floor ? floor + (h - floor) * lerp(1, 0.16, m) : h;
};

export interface RidgeSpec { height: number; angle: number; roughness: number; targetDistance: number }

/** A long hill with its steep, open face towards -Z and the crest at the origin. */
export const ridge = (spec: RidgeSpec): LandformFactory => ({ base, noise }): Landform => {
  const floor = valleyFloor(base);
  const tan = Math.tan(spec.angle * DEG);
  const top = floor + spec.height;
  return {
    targetDistance: spec.targetDistance,
    apply(x, z, h) {
      const ax = Math.abs(x);
      if (ax > 4200 || z > 4200) return openCorridor(x, z, h, floor);
      const wild = smoothstep(35, 320, ax);
      const d = -z + wild * (noise.fbm(x / 420, 3, 3) * 240 + noise.fbm(x / 130, z / 210, 3) * 60) * spec.roughness;
      const crest = top - (ax / 2600) ** 2 * spec.height * 0.6 + wild * noise.fbm(x / 700, 9, 3) * spec.height * 0.35;
      let y: number;
      if (d > 0) y = crest - tan * (d - 14 * (1 - Math.exp(-d / 14)));
      else y = crest + 1.2 * (1 - Math.exp(d / 60)) + d * lerp(0.04, 0.26, smoothstep(0, -500, d));
      const rough = noise.fbm(x / 90, z / 90, 4) * 9 * spec.roughness * smoothstep(20, 150, Math.hypot(x, Math.min(0, Math.max(z, 0) + 0)) + Math.max(0, d - 120) * 0.4);
      return smoothMax(openCorridor(x, z, h, floor), y + rough, 34);
    },
    clearing: (x, z) => smoothstep(150, 95, Math.abs(x)) * smoothstep(-1400, -1150, z) * smoothstep(120, 70, z),
  };
};

/** A sheer wall for BASE jumps. The edge lies a few metres in front of the origin. */
export const cliff = (height: number): LandformFactory => ({ base, noise }): Landform => {
  const floor = valleyFloor(base);
  const top = floor + height;
  return {
    targetDistance: clamp(height * 1.9, 1200, 3600),
    apply(x, z, h) {
      const ax = Math.abs(x);
      const low = openCorridor(x, z, h, floor);
      if (ax > 4200 || z > 4200) return low;
      const wild = smoothstep(9, 110, ax);
      const edge = wild * (noise.fbm(x / 520, 2, 3) * 420 + noise.fbm(x / 95, 5, 3) * 55);
      const d = -z - 4.5 + edge;
      const crest = top - (ax / 2900) ** 2 * height * 0.5 + wild * noise.fbm(x / 600, 7, 3) * height * 0.16;
      let y: number;
      if (d <= 0) y = crest + d * 0.05 + noise.fbm(x / 60, z / 60, 3) * 5 * smoothstep(12, 70, Math.hypot(x, z));
      else {
        // Buttresses and gullies on the face, scree below.
        const rib = noise.fbm(x / 55, z / 130, 3) * 14 * smoothstep(14, 60, ax);
        const wall = smoothstep(0, 46, d + rib);
        y = crest - height * 0.7 * wall - Math.max(0, d - 26) * 0.82;
      }
      return smoothMax(low, y, 26);
    },
    clearing: (x, z) => smoothstep(60, 35, Math.abs(x)) * smoothstep(-900, -700, z) * smoothstep(60, 30, z),
  };
};

/** Level grass runway along Z, starting behind the origin. */
export const airstrip = (length: number): LandformFactory => ({ base }): Landform => {
  const floor = valleyFloor(base);
  const cz = -length / 2 + 120;
  return {
    targetDistance: 0,
    targetAt: { x: 0, z: cz },
    strip: { x: 0, z: cz, halfWidth: 21, halfLength: length / 2 },
    apply(x, z, h) {
      const low = openCorridor(x, z, h, floor);
      const dx = Math.max(0, Math.abs(x) - 45), dz = Math.max(0, Math.abs(z - cz) - length / 2 - 60);
      return lerp(floor, low, smoothstep(0, 420, Math.hypot(dx, dz)));
    },
    clearing: (x, z) => smoothstep(150, 90, Math.abs(x)) * smoothstep(length / 2 + 520, length / 2 + 300, Math.abs(z - cz)),
  };
};

/** Untouched terrain; only the view ahead is opened a little. */
export const untouched = (targetDistance: number): LandformFactory => (): Landform => ({
  targetDistance, apply: (_x, _z, h) => h, clearing: () => 0,
});
