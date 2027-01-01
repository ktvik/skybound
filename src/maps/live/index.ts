import { fetchGroup, fetchSpot, fetchSquare, probe, type Seed, type Square } from './land';
import type { Answer, Job, SpotJob } from './land.worker';
import LandWorker from './land.worker?worker&inline';
import { onNews, wake, type Contact, type News, type SourceId } from './net';

export { GROUP, SIDE, SPOT, type Seed, type Square } from './land';
export type { Contact, SourceId } from './net';

/** What the player can be told about a source. */
export interface Source { id: SourceId; contact: Contact; why: string; /** It has failed, and has not answered since. */ down: boolean; /** Answers so far, their size in all, and how long the last one took, ms. */ answers: number; bytes: number; ms: number }

/** Contact with those who send us the country while we fly. */
class Sources {
  readonly list: Source[] = (['heights', 'map', 'roads', 'rivers', 'rail', 'weather', 'places'] as const).map((id) => ({ id, contact: 'unknown', why: '', down: false, answers: 0, bytes: 0, ms: 0 }));
  private readonly ears = new Set<() => void>();
  /** Goes up each time a source that was lost is back. */
  returns = 0;
  get(id: SourceId): Source { return this.list.find((s) => s.id === id)!; }
  hear(n: News): void {
    const s = this.get(n.source), was = s.contact;
    // A source that answers well stays so while the next question is under way.
    if (n.state !== 'trying' || n.why || was !== 'ok') s.contact = n.state;
    s.why = n.why ?? '';
    if (n.state === 'ok') { s.answers++; s.bytes += n.bytes ?? 0; s.ms = n.ms ?? 0; if (s.down) { s.down = false; this.returns++; wake(); land.wake(); } }
    if (n.state === 'lost') s.down = true;
    this.ears.forEach((f) => f());
  }
  /** Tells of every change until the answer is called. */
  watch(f: () => void): () => void { this.ears.add(f); return () => this.ears.delete(f); }
  /** Asks all of them, or those that do not answer, for a sign of life. */
  check(all = false): void { for (const s of this.list) if (all || s.down || s.contact === 'unknown') void probe(s.id).catch(() => undefined); }
  /** Ground and map can be had as far as is known. */
  get usable(): boolean { return !this.get('heights').down && !this.get('map').down; }
}
export const sources = new Sources();
onNews((n) => sources.hear(n));

type Asked = Omit<Job, 'id'> | Omit<SpotJob, 'id'>;

/** Longest wait for an answer from the worker, ms. */
const SILENCE = 150000;

/** The page's end of the worker that fetches the country. Without a worker the page does it itself. */
class Land {
  private worker: Worker | null = null;
  private tried = false;
  private last = 0;
  private worked = false;
  private falls = 0;
  /** It fell over again and again: the coarse map has to do. */
  private dead = false;
  private readonly waiting = new Map<number, { done(a: Answer): void; fail(e: Error): void; job: Asked }>();
  /** Off for made-up country, tests and comparisons. */
  on = true;

  private open(): Worker | null {
    if (this.tried) return this.worker;
    this.tried = true;
    try {
      const w = new LandWorker();
      w.onmessage = ({ data: m }: MessageEvent<Answer>) => {
        this.worked = true;
        if ('news' in m) { sources.hear(m.news); return; }
        const o = this.waiting.get(m.id);
        this.waiting.delete(m.id);
        if ('why' in m) o?.fail(new Error(m.why)); else o?.done(m);
      };
      w.onerror = (e) => {
        console.info('No land worker:', e.message);
        w.terminate(); this.worker = null;
        const all = [...this.waiting.values()];
        this.waiting.clear();
        // One that has worked and then fell over, for want of memory perhaps, is replaced; the page must not take over what brought it down.
        if (this.worked) { this.tried = this.falls++ > 2; this.dead = this.tried; all.forEach((o) => o.fail(new Error('The land worker fell over'))); } else all.forEach((o) => this.here(o.job).then(o.done, o.fail));
      };
      this.worker = w;
    } catch (e) { console.info('No land worker:', e); }
    return this.worker;
  }
  private async here(j: Asked): Promise<Answer> {
    if (j.kind === 'spot') return { id: 0, spot: await fetchSpot(j.west, j.south) };
    return { id: 0, squares: j.kind === 'group' ? await fetchGroup(j.west, j.south, j.e0, j.n0, j.seed) : [await fetchSquare(j.west, j.south, j.e0, j.n0, j.seed)] };
  }
  wake(): void { this.worker?.postMessage('wake'); }
  private ask(job: Asked): Promise<Answer> {
    const w = this.open();
    if (this.dead) return Promise.reject(new Error('No land worker'));
    if (!w) return this.here(job);
    return new Promise((done, fail) => {
      const id = ++this.last;
      this.waiting.set(id, { done, fail, job });
      // Should it never say a word again.
      setTimeout(() => { if (this.waiting.delete(id)) fail(new Error('The land worker does not answer')); }, SILENCE);
      w.postMessage({ id, ...job });
    });
  }
  private async fetch(job: Omit<Job, 'id'>): Promise<Square[]> { return (await this.ask(job) as Extract<Answer, { squares: unknown }>).squares; }
  async spot(west: number, south: number): Promise<Awaited<ReturnType<typeof fetchSpot>>> { return (await this.ask({ kind: 'spot', west, south }) as Extract<Answer, { spot: unknown }>).spot; }
  group(west: number, south: number, e0: number, n0: number, seed: Seed): Promise<Square[]> { return this.fetch({ kind: 'group', west, south, e0, n0, seed }); }
  async square(west: number, south: number, e0: number, n0: number, seed: Seed): Promise<Square> { return (await this.fetch({ kind: 'square', west, south, e0, n0, seed }))[0]!; }
}
export const land = new Land();
