/**
 * Time step for the next frame. Timestamps jitter by milliseconds although the display ticks evenly,
 * and a busy frame is reported late, so the difference is spread instead of passed on as a jerk.
 */
export class FrameClock {
  /** Typical frame time, and real time not yet passed on, s. */
  private beat = 1 / 60;
  private owed = 0;

  next(raw: number): number {
    if (raw >= 0.05) { this.beat = raw; this.owed = 0; return raw; }
    this.beat += (raw - this.beat) * 0.12;
    this.owed += raw - this.beat;
    const extra = this.owed * 0.12;
    this.owed -= extra;
    return Math.max(0.001, this.beat + extra);
  }
}
