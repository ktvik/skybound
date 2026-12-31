import { DEG, clamp } from '@/core/math';

/** Where the pilot looks, relative to straight ahead, rad. Positive yaw is left, positive pitch is down. */
export interface Gaze { yaw: number; pitch: number }

/** The neck alone turns this far in comfort, and this far at most. */
const EASY = 48 * DEG;
export const NECK = 78 * DEG;

/**
 * Share of a sideways look taken by the shoulders. Nothing for a glance; past that the upper body
 * joins in more and more, so that neck and torso reach their limits together.
 */
export function shoulders(yaw: number, reach: number): number {
  const u = clamp((Math.abs(yaw) - EASY) / (NECK + reach - EASY));
  return Math.sign(yaw) * reach * Math.pow(u, 1.35);
}
