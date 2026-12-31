import { clamp, lerp, smoothstep } from '@/core/math';
import type { Noise2D } from '@/core/noise';

/** Terrain building blocks. Landscapes are short recipes that combine these. */

/** Gentle undulation, `amp` metres either way, `size` metres between hills. */
export const rolling = (n: Noise2D, x: number, z: number, size: number, amp: number, octaves = 4): number =>
  n.fbm(x / size, z / size, octaves) * amp;

/** Eroded mountain massif, 0..`height`, with warped ridge lines. */
export function massif(n: Noise2D, w: Noise2D, x: number, z: number, size: number, height: number, octaves = 7): number {
  const wx = x + w.fbm(x / (size * 1.3), z / (size * 1.3), 2) * size * 0.35;
  const wz = z + w.fbm(z / (size * 1.3) + 40, x / (size * 1.3), 2) * size * 0.35;
  return n.ridged(wx / size, wz / size, octaves) * height;
}

/** 0 in the valley floor, 1 up the sides, for winding valleys `spacing` metres apart. */
export function valley(n: Noise2D, x: number, z: number, spacing: number, floor: number, wall: number): number {
  const d = Math.abs(n.fbm(x / spacing, z / spacing, 2, 0.35));
  return smoothstep(floor, wall, d);
}

/** Flat-topped tables with stepped cliffs, 0..`height`. */
export function mesa(n: Noise2D, x: number, z: number, size: number, height: number, steps = 3): number {
  const v = clamp(n.fbm(x / size, z / size, 4, 0.42) * 1.5 + 0.32) * steps;
  const i = Math.floor(v);
  return ((i + smoothstep(0.32, 0.62, v - i)) / steps) * height;
}

/** Scattered islands: positive inside, negative at sea. */
export const islands = (n: Noise2D, x: number, z: number, size: number, coverage: number): number =>
  n.fbm(x / size, z / size, 5, 0.48) + coverage;

/** Single symmetric cone with a crater, centred at (cx, cz). */
export function volcano(x: number, z: number, cx: number, cz: number, radius: number, height: number): number {
  const r = Math.hypot(x - cx, z - cz) / radius;
  if (r > 1) return 0;
  const cone = Math.pow(1 - r, 2.1) * height * 1.12;
  const rim = height * 0.88;
  return cone > rim ? lerp(rim, rim - height * 0.07, clamp((cone - rim) / (height * 0.12))) : cone;
}

/** Push land below sea level quickly offshore, which also avoids shoreline flicker. */
export const shelf = (h: number): number => (h < 0 ? h * 3 - 1.5 : h);
