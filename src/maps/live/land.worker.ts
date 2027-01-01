/** Fetches and lays out the real country beside the game, so that flying never waits for it. */
import { fetchGroup, fetchSpot, fetchSquare, type Seed, type Square } from './land';
import { onNews, wake, type News } from './net';

export interface Job { id: number; kind: 'group' | 'square'; west: number; south: number; e0: number; n0: number; seed: Seed }
/** The finest ground round a spot. */
export interface SpotJob { id: number; kind: 'spot'; west: number; south: number }
export type Answer = { id: number; spot: Awaited<ReturnType<typeof fetchSpot>> } | { id: number; squares: Square[] } | { id: number; why: string } | { news: News };

const post = (m: Answer, move: Transferable[] = []): void => (self as unknown as { postMessage(m: Answer, move: Transferable[]): void }).postMessage(m, move);
onNews((news) => post({ news }));
self.onmessage = async ({ data: j }: MessageEvent<Job | SpotJob | 'wake'>): Promise<void> => {
  if (j === 'wake') { wake(); return; }
  try {
    if (j.kind === 'spot') { const spot = await fetchSpot(j.west, j.south); post({ id: j.id, spot }, [spot.h.buffer as ArrayBuffer, spot.dry.buffer as ArrayBuffer]); return; }
    const squares = j.kind === 'group' ? await fetchGroup(j.west, j.south, j.e0, j.n0, j.seed) : [await fetchSquare(j.west, j.south, j.e0, j.n0, j.seed)];
    post({ id: j.id, squares }, squares.flatMap((s) => Object.values(s.planes).flatMap((p) => (p ? [p.data.buffer as ArrayBuffer] : []))));
  } catch (e) { post({ id: j.id, why: String(e) }); }
};
