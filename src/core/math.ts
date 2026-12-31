/** Small numeric helpers shared by every module. */
export const TAU = Math.PI * 2;
export const DEG = Math.PI / 180;
export const clamp = (v: number, lo = 0, hi = 1): number => (v < lo ? lo : v > hi ? hi : v);
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const smoothstep = (e0: number, e1: number, v: number): number => {
  const t = clamp((v - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
};
/** Frame-rate independent exponential approach. `rate` is 1/seconds. */
export const damp = (a: number, b: number, rate: number, dt: number): number =>
  b + (a - b) * Math.exp(-rate * dt);
/** Smallest signed angle from a to b, rad. */
export const turnTo = (a: number, b: number): number => Math.atan2(Math.sin(b - a), Math.cos(b - a));
/** Index of the last entry not above `v` in a rising list, never the very last one. */
export function bracket(rising: ArrayLike<number>, v: number): number {
  let lo = 0, hi = rising.length - 1;
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (rising[mid]! <= v) lo = mid; else hi = mid; }
  return lo;
}
/** Critically damped follower: eases in as well as out, so its speed never jumps. `rate` is 1/seconds. */
export class Follower {
  constructor(public value = 0, private speed = 0) {}
  to(goal: number, rate: number, dt: number): number {
    const d = this.value - goal, t = (this.speed + rate * d) * dt, k = Math.exp(-rate * dt);
    this.speed = (this.speed - rate * t) * k;
    return (this.value = goal + (d + t) * k);
  }
  /** Same, for an angle: takes the short way round. */
  turn(goal: number, rate: number, dt: number): number {
    return this.to(this.value + turnTo(this.value, goal), rate, dt);
  }
  jump(value: number): number { this.speed = 0; return (this.value = value); }
}
/** Move linearly towards a target with a maximum step. */
export const approach = (a: number, b: number, step: number): number =>
  a < b ? Math.min(b, a + step) : Math.max(b, a - step);
/** Smooth union of two heights: rounds the crease where they meet. */
export const smoothMax = (a: number, b: number, k: number): number => {
  const h = clamp(0.5 + (0.5 * (a - b)) / k);
  return lerp(b, a, h) + k * h * (1 - h);
};
