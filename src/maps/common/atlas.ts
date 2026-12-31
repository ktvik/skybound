import { clamp } from '@/core/math';
import { BLOCK, fill, readBlock, type Block } from './country';
import { openPack, type Plane } from './pack';

/** The coarse map of all of Norway as one looks at it: an overview that is always there, and blocks in full where one zooms in. */
interface Overview { e: number; n: number; wide: number; high: number; block: number; blocks: [number, number][]; main: [string, number, number[], number[]][]; rail: [number, number[], number[]][]; names: [string, string, number, number][] }
export interface Sheet extends Block { i: number; j: number; height: Plane; land: Plane; /** Lakes and the sea, by the cells of `land`. */ wet: Uint8Array }

const KEEP = 14;
/** What the overview calls the sea and lakes. */
const WATER = 9, UNKNOWN = 10;

export class Atlas {
  private static whole: Promise<Atlas> | null = null;
  static open(): Promise<Atlas> {
    this.whole ??= openPack('./maps/norge.bin').then((p) => new Atlas(p.header as unknown as Overview, p.planes.get('height')!, p.planes.get('land')!));
    this.whole.catch(() => { this.whole = null; });
    return this.whole;
  }
  /** Blocks there are, as `i,j`; elsewhere is open sea. */
  readonly known: Set<string>;
  private readonly sheets = new Map<string, Sheet | 'coming'>();
  private constructor(readonly over: Overview, private readonly height: Plane, private readonly land: Plane) { this.known = new Set(over.blocks.map((b) => b.join())); }

  /** Corners of the map: west, south, east, north. */
  get box(): [number, number, number, number] { const { e, n, wide, high } = this.over; return [e - wide / 2, n - high / 2, e + wide / 2, n + high / 2]; }
  get open(): Sheet[] { return [...this.sheets.values()].filter((s): s is Sheet => s !== 'coming'); }

  /** Fetches the blocks a view takes in. `done` is told of each as it comes, and of those that go. */
  look(box: readonly number[], done: (s: Sheet, gone: boolean) => void): void {
    for (let j = Math.floor(box[1]! / BLOCK); j <= Math.floor(box[3]! / BLOCK); j++) for (let i = Math.floor(box[0]! / BLOCK); i <= Math.floor(box[2]! / BLOCK); i++) {
      const key = `${i},${j}`;
      if (!this.known.has(key) || this.sheets.has(key)) continue;
      this.sheets.set(key, 'coming');
      void openPack(`./maps/norge/b${i}_${j}.bin`).then((p) => {
        const b = readBlock(p, i, j), land = p.planes.get('land')!, wet = new Uint8Array(land.n * land.n);
        for (const w of b.water) fill(w.rings, i * BLOCK, (j + 1) * BLOCK, BLOCK / land.n, land.n, (k) => { wet[k] = 1; });
        const s: Sheet = { ...b, i, j, height: p.planes.get('height')!, land, wet };
        for (const [k, old] of this.sheets) { if (this.sheets.size <= KEEP) break; if (old !== 'coming') { this.sheets.delete(k); done(old, true); } }
        this.sheets.set(key, s);
        done(s, false);
      }, () => this.sheets.delete(key));
    }
  }

  /** Height, kind of land and whether there is water at a point, as well as it is known just now. */
  at(e: number, n: number): { height: number; land: number; water: boolean; unknown?: boolean } {
    const s = this.sheets.get(`${Math.floor(e / BLOCK)},${Math.floor(n / BLOCK)}`);
    if (s && s !== 'coming') {
      const x = (e - s.i * BLOCK) / BLOCK, y = ((s.j + 1) * BLOCK - n) / BLOCK, k = Math.floor(y * s.land.n) * s.land.n + Math.floor(x * s.land.n);
      return { height: straight(s.height, x, y), land: s.land.data[k] ?? 0, water: s.wet[k] === 1 };
    }
    const { height: h, over } = this, high = h.data.length / h.n, u = (e - over.e) / over.wide + 0.5, v = 0.5 - (n - over.n) / over.high;
    const k = clamp(Math.floor(v * high), 0, high - 1) * h.n + clamp(Math.floor(u * h.n), 0, h.n - 1), land = this.land.data[k]!;
    if (u < 0 || v < 0 || u > 1 || v > 1) return { height: 1, land: 0, water: false, unknown: true };
    return { height: h.data[k]!, land: land >= WATER && land < 128 ? 0 : land, water: land === WATER, unknown: land === UNKNOWN };
  }
}

function straight(m: Plane, x: number, y: number): number {
  const w = m.n, u = clamp(x * w - 0.5, 0, w - 1.001), v = clamp(y * w - 0.5, 0, w - 1.001), i = Math.floor(u), j = Math.floor(v), s = u - i, t = v - j, o = j * w + i, a = m.data;
  return (a[o]! * (1 - s) + a[o + 1]! * s) * (1 - t) + (a[o + w]! * (1 - s) + a[o + w + 1]! * s) * t;
}
