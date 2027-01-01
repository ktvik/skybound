/** Work that is done a little at a time: it yields wherever it can be put aside. */
export type Slices = Generator<void, void, void>;

/** Long jobs taken in turn, a few milliseconds per frame, so that flying never stalls. */
export class Worklist {
  private readonly jobs: { run: Slices; rank: number }[] = [];
  /** @param rank lower goes first. */
  add(run: Slices, rank = 0): void {
    let i = this.jobs.length;
    while (i > 0 && this.jobs[i - 1]!.rank > rank) i--;
    // Whatever has been begun is finished first.
    this.jobs.splice(Math.max(i, this.jobs.length ? 1 : 0), 0, { run, rank });
  }
  get pending(): number { return this.jobs.length; }
  clear(): void { this.jobs.length = 0; }
  work(ms: number): void {
    const until = performance.now() + ms;
    while (this.jobs.length && performance.now() < until) {
      const job = this.jobs[0]!;
      // One that fails is dropped, and those behind it go on.
      try { if (!job.run.next().done) continue; } catch (e) { console.warn('A job was given up:', e); }
      const i = this.jobs.indexOf(job);
      if (i >= 0) this.jobs.splice(i, 1);
    }
  }
}

/** Does all of it at once. */
export function finish(run: Slices): void { while (!run.next().done); }

/** Does all of it at once, and tells what came of it. */
export function whole<T>(run: Generator<void, T, void>): T {
  for (;;) { const r = run.next(); if (r.done) return r.value; }
}
