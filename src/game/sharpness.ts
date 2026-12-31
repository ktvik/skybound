import { clamp } from '@/core/math';

/** How much sharpness is given up, step by step: the clouds first, as they are soft anyway, then the whole picture. */
export interface Sharpness { clouds: number; picture: number }

const CLOUDS = 0.85, CLOUDS_LEAST = 0.75, PICTURE = 0.88, PICTURE_LEAST = 0.6;
/** Even running before a step up is tried, how long it is then on trial, and the longest it can come to wait, s. */
const WAIT = 20, TRIAL = 8, LONGEST = 640;

/**
 * Trades sharpness for smoothness, and takes it back when there is time for it. The screen waits for its next refresh either way, so
 * nobody can tell how much time is to spare without trying. A step up that does not hold is taken back at once, and the next try waits twice
 * as long, so the picture never goes to and fro.
 */
export class Balance {
  private readonly given: Sharpness[] = [];
  private slow = 0;
  private even = 0;
  private wait = WAIT;
  /** Time left of a trial, s. */
  private trial = 0;
  now: Sharpness = { clouds: 1, picture: 1 };

  reset(): void { this.given.length = 0; this.now = { clouds: 1, picture: 1 }; this.slow = this.even = this.trial = 0; this.wait = WAIT; }

  /** @returns whether the sharpness has changed */
  frame(dt: number, clouds: boolean): boolean {
    this.slow = clamp(this.slow + (dt > 1 / 32 ? 1 : dt < 1 / 50 ? -0.5 : -0.1), 0, 90);
    // Hitches come one at a time; a machine that is too slow is so in frame after frame.
    this.even = this.slow > 12 ? 0 : this.even + dt;
    if (this.trial > 0) {
      this.trial -= dt;
      if (this.slow > 30) { this.wait = Math.min(LONGEST, this.wait * 2); return this.down(clouds); }
    }
    if (this.slow >= 90) return this.down(clouds);
    if (this.even < this.wait || !this.given.length) return false;
    this.now = this.given.pop()!;
    this.even = 0; this.trial = TRIAL;
    return true;
  }
  private down(clouds: boolean): boolean {
    this.slow = this.even = this.trial = 0;
    const { now } = this;
    if (clouds && now.clouds > CLOUDS_LEAST) this.now = { ...now, clouds: now.clouds * CLOUDS };
    else if (now.picture > PICTURE_LEAST) this.now = { ...now, picture: Math.max(PICTURE_LEAST, now.picture * PICTURE) };
    else return false;
    this.given.push(now);
    return true;
  }
}
