import * as THREE from 'three';
import { smoothstep } from '@/core/math';

/**
 * The one rule for cloth and rope: rigidity = 1 - gain. Gain is what there is to see: how slack the part is, times how
 * large it looks from here. A taut or distant part follows the rigid body it belongs to and costs nothing; a slack one
 * close by is left to the simulation. In between it is held by a hand that tightens with the rigidity.
 */
export const detail = {
  /** Where the picture was last seen from, world. */
  eye: new THREE.Vector3(),
  /** Off for comparison: everything is rigid. */
  on: true,
  /** Points simulated in this frame and the last, for the measuring panel. */
  points: 0, last: 0,
  frame(eye: THREE.Vector3): void { detail.eye.copy(eye); detail.last = detail.points; detail.points = 0; },
};

/** Below this gain a part is wholly rigid. */
export const ASLEEP = 0.02;

/** How much of something `size` metres across can be made out at a point, 0..1. */
export const seen = (at: THREE.Vector3, size: number): number => (detail.on ? smoothstep(0.015, 0.08, size / Math.max(1, detail.eye.distanceTo(at))) : 0);

/** How firmly a part is held to its rigid shape over one step, for a given gain. Rises steeply, so half loose is loose. */
export const grip = (gain: number): number => (1 - gain) ** 3;

/** Seconds per step, and the most of them in one frame. */
export const STEP = 1 / 90;
const MOST = 5;
export const stepsFor = (dt: number, step = STEP): number => (dt < 1e-4 ? 0 : Math.min(MOST, Math.max(1, Math.round(dt / step))));
