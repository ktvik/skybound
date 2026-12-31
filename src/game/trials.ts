/** How long each trial runs, and how much of its start is left out while the machine settles, ms. */
const LENGTH = 3000, SETTLE = 800;

/**
 * Finds out what the pictures wait for: leaves out one thing at a time while the flight goes on, and times the frames. What is gone when
 * they get quicker is what they waited for. With nothing drawn at all, the pace is that of the screen or the browser.
 */
export class Trials {
  private at = -1;
  private spent = 0;
  private gaps: number[] = [];
  private lines: string[] = [];
  /** @param names what to leave out, one after the other; '' leaves out nothing
   *  @param leave tells the game what is left out from now on */
  constructor(private readonly names: readonly string[], private readonly leave: (name: string) => void) {}

  get running(): boolean { return this.at >= 0; }
  /** What has come out so far, with a line for the one that runs. */
  get text(): string { return [...this.lines, ...(this.running ? [`${this.at + 1}/${this.names.length} ...`] : [])].join('\n'); }

  start(): void { this.lines = []; this.go(0); }
  stop(): void { if (this.running) this.go(this.names.length); this.lines = []; }
  private go(i: number): void {
    this.spent = 0; this.gaps = [];
    this.at = i < this.names.length ? i : -1;
    this.leave(this.names[i] ?? '');
  }
  /** @param gap real time since the frame before, ms */
  frame(gap: number): void {
    if (!this.running) return;
    this.spent += gap;
    if (this.spent > SETTLE) this.gaps.push(gap);
    if (this.spent < LENGTH) return;
    const s = this.gaps.sort((a, b) => a - b), mean = s.reduce((a, b) => a + b, 0) / Math.max(1, s.length);
    this.lines.push(`  ${(this.names[this.at] || 'all').padEnd(10)} ${mean.toFixed(1)}  mid ${(s[s.length >> 1] ?? 0).toFixed(1)}`);
    this.go(this.at + 1);
  }
}
