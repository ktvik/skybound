import { borrow, lend } from '@/core/bytes';
import { packs, type Pack, type Plane } from '@/maps/common/pack';
import type { BendAnswer, BendSolver } from '../sea/bendField';
import type { GroundSpec } from './groundwork';
import type { FromWorker, ToWorker } from './messages';
import GroundWorker from './ground.worker?worker&inline';

export interface Built { lo: number; hi: number; data: ArrayBuffer }

/** The game's end of the worker that builds chunks. Where there is no worker, or it gives up, `ready` stays false and the terrain builds its own. */
export class GroundBuilder {
  private worker: Worker | null = null;
  private epoch = 0;
  private order = 0;
  private readonly orders = new Map<number, (b: Built | null) => void>();
  private spares: ArrayBuffer[] = [];
  private current = false;
  /** Set to do without it for a while, to compare. */
  muted = false;
  get ready(): boolean { return this.current && !this.muted; }
  /** Time the worker has spent, ms, and chunks it has made. */
  spent = 0;
  made = 0;

  constructor(allowed = true) {
    if (!allowed) return;
    try {
      const w = new GroundWorker();
      w.onmessage = ({ data }: MessageEvent<FromWorker>) => this.hear(data);
      w.onerror = (e) => { console.info('No ground worker:', e.message); this.stop(); };
      this.worker = w;
      lend();
    } catch (e) { console.info('No ground worker:', e); }
  }

  private send(m: ToWorker, move: Transferable[] = []): void { this.worker?.postMessage(m, move); }

  open(spec: GroundSpec): void { this.drop(); this.send({ kind: 'open', epoch: this.epoch, spec }); }
  lay(square: number, here: boolean, pack?: Pack): void { this.send({ kind: 'lay', epoch: this.epoch, square, here, pack }); }

  patch(plane: Plane): void { this.send({ kind: 'patch', epoch: this.epoch, plane }); }

  /** Orders a chunk. `done` gets null if it will not come after all. */
  chunk(x: number, z: number, size: number, done: (b: Built | null) => void): void {
    const order = ++this.order, spare = this.spares.pop();
    this.orders.set(order, done);
    this.send({ kind: 'chunk', epoch: this.epoch, order, x, z, size, spare }, spare ? [spare] : []);
  }
  /** Has the waves bent over the bed round a spot; one at a time. */
  readonly bend: BendSolver = (x, z, dirs) => new Promise((done) => {
    if (!this.ready) { done(undefined); return; }
    this.bent?.(undefined);
    this.bent = done;
    this.send({ kind: 'bend', epoch: this.epoch, x, z, dirs });
  });
  private bent: ((a: BendAnswer | null | undefined) => void) | null = null;
  /** Time spent on waves, ms, and maps made. */
  bending = 0;
  bends = 0;
  get busy(): number { return this.orders.size; }
  /** Takes back a buffer nobody draws from any more. */
  reuse(b: ArrayBuffer): void { if (this.spares.length < 8) this.spares.push(b); }

  private drop(): void {
    this.epoch++; this.current = false;
    const all = [...this.orders.values()];
    this.orders.clear();
    all.forEach((done) => done(null));
    this.bent?.(undefined);
    this.bent = null;
  }
  private stop(): void { this.worker?.terminate(); this.worker = null; this.spares = []; this.drop(); }

  private hear(m: FromWorker): void {
    if (m.kind === 'bytes') {
      void borrow(m.url).then((data) => this.send({ kind: 'bytes', url: m.url, data }, [data]), () => this.send({ kind: 'bytes', url: m.url, data: null }));
      return;
    }
    if (m.kind === 'base') { void packs.load(m.id).then((pack) => this.send({ kind: 'base', id: m.id, pack }), () => this.send({ kind: 'base', id: m.id, pack: null })); return; }
    if (m.kind === 'chunk') {
      this.spent += m.ms; this.made++;
      const done = this.orders.get(m.order);
      this.orders.delete(m.order);
      if (done) done(m); else this.reuse(m.data);
      return;
    }
    if (m.epoch !== this.epoch) return;
    if (m.kind === 'bend') {
      this.bending += m.ms; this.bends++;
      this.bent?.(m.answer);
      this.bent = null;
    } else if (m.kind === 'ready') this.current = true;
    else { console.info('Ground worker gave up:', m.why); this.drop(); }
  }
}
