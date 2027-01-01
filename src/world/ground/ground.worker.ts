/** Builds chunks of terrain beside the game, from its own copy of the same ground. */
import { readWith } from '@/core/bytes';
import { whole } from '@/core/slices';
import { packs, type Pack } from '@/maps/common/pack';
import { BendWork } from '../sea/bendWork';
import { chunkData, fillChunk } from './chunk';
import { groundwork, type Groundwork } from './groundwork';
import type { FromWorker, ToWorker } from './messages';
import { laySquare, liftSquare } from './squareLines';

const post = (m: FromWorker, move: Transferable[] = []): void => (self as unknown as { postMessage(m: FromWorker, move: Transferable[]): void }).postMessage(m, move);

// Files are read by the page, which often has them at hand already.
const waiting = new Map<string, { done(b: ArrayBuffer): void; fail(e: Error): void }[]>();
readWith((url) => new Promise((done, fail) => {
  const all = waiting.get(url);
  if (all) all.push({ done, fail }); else { waiting.set(url, [{ done, fail }]); post({ kind: 'bytes', url }); }
}));

// Grown country is fetched as one flies, so there can only be one of it: the page's.
const bases = new Map<string, { done(p: Pack): void; fail(e: Error): void }>();
packs.elsewhere = {
  load: (id) => new Promise((done, fail) => { bases.set(id, { done, fail }); post({ kind: 'base', id }); }),
  piece: () => Promise.reject(new Error('Squares come with the order to lay them')),
};

let epoch = -1, ground: Groundwork | null = null, bends = new BendWork();

/** Waves are bent a few milliseconds at a time, so chunks that are asked for meanwhile do not have to wait. */
async function bend(m: Extract<ToWorker, { kind: 'bend' }>): Promise<void> {
  const { field } = ground!, job = bends.solve((x, z) => field.height(x, z), m.x, m.z, m.dirs);
  let ms = 0;
  while (epoch === m.epoch) {
    const t = performance.now();
    let step = job.next();
    while (!step.done && performance.now() - t < 6) step = job.next();
    ms += performance.now() - t;
    if (step.done) {
      const a = step.value;
      post({ kind: 'bend', epoch, answer: a, ms }, a ? [a.near, a.far].flatMap((p) => (p ? [p.grid.data.buffer as ArrayBuffer, p.half.buffer as ArrayBuffer] : [])) : []);
      return;
    }
    await new Promise((r) => setTimeout(r, 0));
  }
}

async function obey(m: ToWorker): Promise<void> {
  if (m.kind === 'bytes' || m.kind === 'base') return;
  if (m.kind === 'open') {
    ground = null; epoch = m.epoch; bends = new BendWork();
    const made = await groundwork(m.spec);
    if (epoch === m.epoch) { ground = made; post({ kind: 'ready', epoch }); }
    return;
  }
  if (m.epoch !== epoch || !ground) return;
  if (m.kind === 'bend') {
    // Never worth losing the ground for.
    void bend(m).catch((e: unknown) => { console.info('Waves go straight on:', e); bends = new BendWork(); post({ kind: 'bend', epoch: m.epoch, answer: null, ms: 0 }); });
    return;
  }
  const { field } = ground, { map } = field;
  if (m.kind === 'chunk') {
    const t = performance.now(), out = chunkData(m.spare), [lo, hi] = fillChunk(field, m.x, m.z, m.size, out);
    post({ kind: 'chunk', epoch, order: m.order, lo, hi, ms: performance.now() - t, data: out.buffer }, [out.buffer]);
  } else if (m.kind === 'patch') map!.patch(m.plane);
  else if (m.here) whole(laySquare(map!, field.features, m.square, m.pack ?? await packs.piece(map!.module.pack, map!.file(m.square))));
  else liftSquare(map!, field.features, m.square);
}

let last: Promise<void> = Promise.resolve();
self.onmessage = ({ data: m }: MessageEvent<ToWorker>): void => {
  if (m.kind === 'bytes') {
    const all = waiting.get(m.url) ?? [];
    waiting.delete(m.url);
    // Each gets what it can keep; there is hardly ever more than one.
    all.forEach((w, i) => (m.data ? w.done(i ? m.data.slice(0) : m.data) : w.fail(new Error(`${m.url} could not be read`))));
    return;
  }
  if (m.kind === 'base') {
    const w = bases.get(m.id);
    bases.delete(m.id);
    if (m.pack) w?.done(m.pack); else w?.fail(new Error(`${m.id} could not be grown`));
    return;
  }
  last = last.then(() => obey(m)).catch((e: unknown) => {
    // Whatever goes wrong, a ground that may differ from the game's own is never used.
    if (m.epoch === epoch) ground = null;
    post({ kind: 'failed', epoch: m.epoch, why: String(e) });
  });
};
