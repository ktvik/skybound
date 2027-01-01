import { clamp, lerp, smoothstep } from '@/core/math';
import { Noise2D } from '@/core/noise';
import { hash2, mulberry32, pick } from '@/core/random';
import { Atlas } from './atlas';
import { GROUP as TILE, land, sources, type Seed, type Square } from '../live';
import { crop, fetchRail } from '../live/lines';
import { openPack, type Pack, type PackedBuilding, type PackHeader, type Plane } from './pack';

/**
 * Country grown on the spot, anywhere in Norway where there is no detailed map. The seed is the coarse map of the whole
 * land (tools/maps/norway.py): heights every 128 m, kinds of land every 64 m, and shores, streams, roads, railways and
 * houses as N250 draws them. The lie of the land is therefore right; what happens between the known points is made up,
 * but always the same way. The result is a `Pack` in squares like any other, so the rest of the game cannot tell.
 */
export const BLOCK = 65536;
/** Side of a square and squares along the side; cells of ground and of land in a square, and how many of them overlap the next. */
const SIDE = 3840, COUNT = 16, FINE = 160, LAND = 80, APRON = 3, GROUP = 4;
export const REACH = (SIDE * COUNT) / 2;
const WIDE = 98304;
/** Cells of the heights and of the land in the seed, m, and how much of it is laid out round the middle. */
const H = 128, L = 64, SPAN = 100352;
/** The ground takes notice of a shore this far away, m. */
const BANK = 72;

type Steps = [e: number[], n: number[]];
/** As the file has it: each point as the step from the one before. */
interface Stored {
  water?: { k: 0 | 1 | 2; y?: number; r: Steps[]; /** Edges shared with other water: no shore. */ i?: number[][] }[];
  brooks?: { w: number; p: Steps }[];
  roads?: { id: number; k: 0 | 1; c: string; m?: number; p: Steps }[];
  rail?: { id: number; m?: number; p: Steps }[];
  stations?: [string, number, number][];
  power?: Steps[];
  turbines?: [number, number][];
  houses?: [number[], number[], number[]];
  names?: [string, string, number, number][];
}
export interface Body { kind: 0 | 1 | 2; y: number; rings: Float64Array[]; inner: (Set<number> | null)[]; box: [number, number, number, number] }
/** East and north in turn. */
export interface Line { id: number; p: Float64Array; box: [number, number, number, number] }
export interface Road extends Line { track: boolean; c: string; m: number }

/** One block of the map of Norway, in metres of UTM zone 33. `m` is 1 on a bridge and -1 in a tunnel. */
export interface Block { water: Body[]; brooks: (Line & { w: number })[]; roads: Road[]; rail: Road[]; stations: [string, number, number][]; power: Line[]; turbines: [number, number][]; houses: [number, number, number][]; names: [string, string, number, number][] }

export function readBlock(p: Pack, i: number, j: number): Block {
  const W = i * BLOCK, S = j * BLOCK, b = p.header as unknown as Stored;
  const path = ([e, n]: Steps): Float64Array => { const o = new Float64Array(e.length * 2); let x = W, y = S; e.forEach((d, k) => { x += d; y += n[k]!; o[k * 2] = x; o[k * 2 + 1] = y; }); return o; };
  const line = (id: number, s: Steps): Line => { const q = path(s); return { id: id || hash2(Math.round(q[0]!), Math.round(q[1]!), q.length), p: q, box: boxOf(q) }; }, houses: [number, number, number][] = [];
  if (b.houses) { let x = W, y = S; b.houses[0].forEach((d, k) => { x += d; y += b.houses![1][k]!; houses.push([x, y, b.houses![2][k]!]); }); }
  return {
    water: (b.water ?? []).map((w) => { const rings = w.r.map(path); return { kind: w.k, y: w.y ?? 0, rings, inner: rings.map((_, k) => (w.i?.[k]?.length ? new Set(w.i[k]) : null)), box: boxOf(rings[0]!) }; }),
    brooks: (b.brooks ?? []).map((q) => ({ ...line(0, q.p), w: q.w })),
    roads: (b.roads ?? []).map((q) => ({ ...line(q.id, q.p), track: q.k === 1, c: q.c, m: q.m ?? 0 })),
    rail: (b.rail ?? []).map((q) => ({ ...line(q.id, q.p), track: false, c: '', m: q.m ?? 0 })),
    stations: (b.stations ?? []).map(([name, x, y]) => [name, W + x, S + y]), power: (b.power ?? []).map((q) => line(0, q)), turbines: (b.turbines ?? []).map(([x, y]) => [W + x, S + y]),
    houses, names: (b.names ?? []).map(([name, kind, x, y]) => [name, kind, W + x, S + y]),
  };
}

const breath = (): Promise<void> => new Promise((r) => setTimeout(r, 0));
/** Lets the game have a turn whenever a few milliseconds are gone. */
class Pause {
  private until = performance.now() + 4;
  async take(): Promise<void> { if (performance.now() > this.until) { await breath(); this.until = performance.now() + 4; } }
}

const boxOf = (p: Float64Array): [number, number, number, number] => {
  const b: [number, number, number, number] = [Infinity, Infinity, -Infinity, -Infinity];
  for (let i = 0; i < p.length; i += 2) { b[0] = Math.min(b[0], p[i]!); b[1] = Math.min(b[1], p[i + 1]!); b[2] = Math.max(b[2], p[i]!); b[3] = Math.max(b[3], p[i + 1]!); }
  return b;
};
const meets = (a: readonly number[], b: readonly number[]): boolean => a[0]! < b[2]! && a[2]! > b[0]! && a[1]! < b[3]! && a[3]! > b[1]!;
const cubic = (a: number, b: number, c: number, d: number, t: number): number => b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));

/** Fills the cells whose middles lie inside a shape. */
export function fill(rings: readonly Float64Array[], west: number, north: number, cell: number, n: number, set: (k: number) => void): void {
  let top = -Infinity, low = Infinity;
  for (const r of rings) for (let i = 1; i < r.length; i += 2) { top = Math.max(top, r[i]!); low = Math.min(low, r[i]!); }
  const j0 = Math.max(0, Math.ceil((north - top) / cell - 0.5)), j1 = Math.min(n - 1, Math.floor((north - low) / cell - 0.5));
  if (j1 < j0) return;
  const rows: number[][] = Array.from({ length: j1 - j0 + 1 }, () => []);
  for (const r of rings) for (let i = 0; i + 3 < r.length; i += 2) {
    const ax = r[i]!, ay = r[i + 1]!, bx = r[i + 2]!, by = r[i + 3]!;
    if (ay === by) continue;
    const a = Math.max(j0, Math.ceil((north - Math.max(ay, by)) / cell - 0.5)), b = Math.min(j1, Math.ceil((north - Math.min(ay, by)) / cell - 0.5) - 1);
    for (let j = a; j <= b; j++) { const y = north - (j + 0.5) * cell; rows[j - j0]!.push(ax + ((y - ay) / (by - ay)) * (bx - ax)); }
  }
  rows.forEach((x, q) => {
    x.sort((a, b) => a - b);
    for (let i = 0; i + 1 < x.length; i += 2) {
      const a = Math.max(0, Math.ceil((x[i]! - west) / cell - 0.5)), b = Math.min(n - 1, Math.ceil((x[i + 1]! - west) / cell - 0.5) - 1);
      for (let k = a; k <= b; k++) set((j0 + q) * n + k);
    }
  });
}

const EMPTY = { version: 1, id: 'norge', buildings: [], routes: [], rail: [], stations: [], rivers: [], ropes: [], power: [], ferrata: [], moor: [], ferries: [], ships: [], mirrors: [], pistes: [], piers: [], turbines: [] };

/** Longest wait for the real ground, ms: for a start, and on the way. After that the coarse map does until it has come. */
const START = 13000, WAIT = 15000;
/** What has come in time, else null. `late` is told when it may still come. */
async function inTime<T>(p: Promise<T>, ms: number, what: string, late: () => void = () => undefined): Promise<T | null> {
  const LATE = Symbol(), r = await Promise.race([p.catch((e: unknown) => { console.info(`${what}:`, String(e)); return null; }), new Promise<typeof LATE>((done) => setTimeout(() => done(LATE), Math.max(1000, ms)))]);
  if (r !== LATE) return r as T | null;
  console.info(`${what}: late`);
  late();
  return null;
}

export class Country {
  private readonly opened = performance.now();
  private readonly nh = SPAN / H;
  private readonly nl = SPAN / L;
  private readonly heights = new Float32Array(this.nh * this.nh).fill(-60);
  /** The surface of rivers, and what the ground is without the peaks beside them. */
  private low!: Float32Array;
  private readonly land = new Uint8Array(this.nl * this.nl);
  /** 0 dry, 1 sea, 2 lake, 3 river, and the level of lakes. */
  private readonly wet = new Uint8Array(this.nl * this.nl);
  private readonly level = new Float32Array(this.nl * this.nl).fill(NaN);
  private readonly bodies: Body[] = [];
  private readonly brooks: (Line & { w: number })[] = [];
  private readonly roads: Road[] = [];
  private readonly rail: Road[] = [];
  private readonly houses: [number, number, number][] = [];
  private readonly stations: [string, number, number][] = [];
  private readonly power: Line[] = [];
  private readonly turbines: [number, number][] = [];
  private readonly names: [string, string, number, number][] = [];
  private readonly noise = new Noise2D(7321);
  private readonly rough = new Noise2D(911);
  private readonly routes = new Map<number, PackHeader['routes'][number]>();
  /** Railways as surveyed, if they could be had. */
  private tracks: Awaited<ReturnType<typeof fetchRail>> | null = null;
  private readonly west: number;
  private readonly north: number;

  /** @param e,n middle of the country to grow, UTM zone 33. */
  constructor(readonly e: number, readonly n: number) { this.west = e - SPAN / 2; this.north = n + SPAN / 2; }

  /** Fetches the seed round a point and lays it out. */
  static async open(e: number, n: number): Promise<Country> {
    const c = new Country(e, n), at = (v: number): number => Math.floor(v / BLOCK), wanted: [number, number][] = [];
    for (let j = at(n - SPAN / 2); j <= at(n + SPAN / 2); j++) for (let i = at(e - SPAN / 2); i <= at(e + SPAN / 2); i++) wanted.push([i, j]);
    const { known } = await Atlas.open(), packs = await Promise.all(wanted.map(([i, j]) => (known.has(`${i},${j}`) ? openPack(`./maps/norge/b${i}_${j}.bin`) : null))), pause = new Pause();
    if (!packs.some(Boolean)) throw new Error('No map of Norway here');
    for (const [q, p] of packs.entries()) if (p) { c.take(p, wanted[q]![0], wanted[q]![1]); await pause.take(); }
    await c.wash(pause);
    if (land.on) c.ahead();
    if (land.on && c.rail.length) c.tracks = await Promise.race([fetchRail([e - REACH, n - REACH, e + REACH, n + REACH], e, n, c.rail).catch((x: unknown) => { console.info('Railways from the coarse map:', String(x)); return null; }), new Promise<null>((r) => setTimeout(() => r(null), 9000))]);
    return c;
  }

  private take(p: Pack, i: number, j: number): void {
    const { nh, nl } = this, W = i * BLOCK, N = (j + 1) * BLOCK, b = readBlock(p, i, j);
    const copy = (from: Plane, to: Float32Array | Uint8Array, n: number, cell: number): void => {
      const di = Math.round((W - this.west) / cell), dj = Math.round((this.north - N) / cell), m = from.n;
      for (let y = Math.max(0, -dj); y < Math.min(m, n - dj); y++) { const a = Math.max(0, -di), z = Math.min(m, n - di); if (z > a) to.set(from.data.subarray(y * m + a, y * m + z), (y + dj) * n + a + di); }
    };
    copy(p.planes.get('height')!, this.heights, nh, H); copy(p.planes.get('land')!, this.land, nl, L);
    const all = [this.west, this.north - SPAN, this.west + SPAN, this.north];
    for (const w of b.water) if (meets(w.box, all)) this.bodies.push(w);
    // Lines on the border of two blocks come with both of them.
    const join = <T extends { id: number }>(list: T[], more: T[]): void => { const known = new Set(list.map((l) => l.id)); for (const l of more) if (!known.has(l.id)) list.push(l); };
    join(this.brooks, b.brooks); join(this.roads, b.roads); join(this.rail, b.rail); join(this.power, b.power);
    this.stations.push(...b.stations); this.turbines.push(...b.turbines); this.names.push(...b.names);
    for (const h of b.houses) this.houses.push(h);
  }

  /** Marks the water on the land, and works out how high the rivers run. */
  private async wash(pause: Pause): Promise<void> {
    const { nh, nl, heights: h, wet, level } = this;
    for (const b of this.bodies) { fill(b.rings, this.west, this.north, L, nl, (k) => { wet[k] = b.kind + 1; if (b.kind === 1) level[k] = b.y; }); await pause.take(); }
    // Rivers run on the lowest ground nearby, evened out along the way.
    const min = new Float32Array(nh * nh), mid = new Float32Array(nh * nh);
    for (let j = 0; j < nh; j++) {
      for (let i = 0; i < nh; i++) { let v = Infinity; for (let q = Math.max(0, j - 1); q <= Math.min(nh - 1, j + 1); q++) for (let p = Math.max(0, i - 1); p <= Math.min(nh - 1, i + 1); p++) v = Math.min(v, h[q * nh + p]!); min[j * nh + i] = Math.max(0, v); }
      if (j % 16 === 0) await pause.take();
    }
    for (let j = 0; j < nh; j++) {
      for (let i = 0; i < nh; i++) { let v = 0, c = 0; for (let q = Math.max(0, j - 1); q <= Math.min(nh - 1, j + 1); q++) for (let p = Math.max(0, i - 1); p <= Math.min(nh - 1, i + 1); p++) { v += min[q * nh + p]!; c++; } mid[j * nh + i] = v / c; }
      if (j % 16 === 0) await pause.take();
    }
    this.low = mid;
  }

  // ---------------------------------------------------------------- the ground

  private seed(a: Float32Array, e: number, n: number): number {
    const w = this.nh, u = clamp((e - this.west) / H - 0.5, 1, w - 3), v = clamp((this.north - n) / H - 0.5, 1, w - 3), i = Math.floor(u), j = Math.floor(v), s = u - i, t = v - j;
    const row = (q: number): number => { const o = q * w + i; return cubic(a[o - 1]!, a[o]!, a[o + 1]!, a[o + 2]!, s); };
    return cubic(row(j - 1), row(j), row(j + 1), row(j + 2), t);
  }
  private cell(e: number, n: number): number {
    const i = Math.floor((e - this.west) / L), j = Math.floor((this.north - n) / L);
    return i < 0 || j < 0 || i >= this.nl || j >= this.nl ? -1 : j * this.nl + i;
  }
  /** Kind of land, with borders that wander a little. */
  private kind(e: number, n: number): number {
    const k = this.cell(e + this.rough.get(e / 90, n / 90) * 34, n + this.rough.get(n / 90 + 40, e / 90) * 34);
    return k < 0 ? 0 : this.land[k]!;
  }

  /** Dry ground: the seed, with the knolls and gullies that belong to such country. */
  private dry(e: number, n: number): number {
    const h = this.seed(this.heights, e, n), k = this.cell(e, n), kind = k < 0 ? 0 : this.land[k]! & 127;
    const w = this.nh, i = clamp(Math.floor((e - this.west) / H), 1, w - 2), j = clamp(Math.floor((this.north - n) / H), 1, w - 2), o = j * w + i, a = this.heights;
    const steep = Math.min(1.2, Math.hypot(a[o + 1]! - a[o - 1]!, a[o + w]! - a[o - w]!) / (2 * H)), tame = kind === 1 || kind === 2 || kind >= 6 ? 0.16 : kind === 3 ? 0.35 : 1;
    const { noise } = this, soft = noise.fbm(e / 210, n / 210, 3, 0.55), ridge = 1 - 2 * Math.abs(noise.get(e / 130 + 31, n / 130 - 17)), bump = this.rough.fbm(e / 46, n / 46, 2);
    return h + tame * (soft * (3.5 + steep * 22) + ridge * steep * 12 + bump * (0.9 + steep * 5));
  }

  /** Ground for lines and houses: never lower than the water beside it. */
  private firm(e: number, n: number): number {
    let y = this.dry(e, n);
    for (const [u, v] of NEAR) { const k = this.cell(e + u!, n + v!); if (k < 0 || !this.wet[k]) continue; y = Math.max(y, (this.wet[k] === 1 ? 0 : this.wet[k] === 2 ? this.level[k]! : this.seed(this.low, e, n)) + 1.6); }
    return y;
  }

  /** The `Pack` for the whole of it: the coarse ground, and all that there is little of. */
  base(): Promise<Pack> { return (this.whole ??= this.grow()); }
  private whole: Promise<Pack> | null = null;
  private async grow(): Promise<Pack> {
    const pause = new Pause(), planes = new Map<string, Plane>(), n = 640, w = WIDE / H;
    const plane = (id: string, side: number, count: number, data: Float32Array | Uint8Array): void => { planes.set(id, { side, n: count, e: 0, north: 0, data }); };
    const lay = async (g: string, l: string, side: number, count: number, sample: (e: number, m: number) => number): Promise<void> => {
      const ground = new Float32Array(count * count), level = new Float32Array(count * count), cell = side / count;
      for (let j = 0, k = 0; j < count; j++, await pause.take()) for (let i = 0; i < count; i++, k++) {
        const e = this.e - side / 2 + (i + 0.5) * cell, m = this.n + side / 2 - (j + 0.5) * cell, q = this.cell(e, m), wet = this.wet[q] ?? 0, y = wet === 2 ? this.level[q]! : NaN;
        let h = sample(e, m), near = NaN;
        if (wet !== 2) for (const [u, v] of [[cell, 0], [-cell, 0], [0, cell], [0, -cell]] as const) { const o = this.cell(e + u, m + v); if (this.wet[o] === 2) near = this.level[o]!; }
        if (wet === 2) h = y - 4; else if (near === near) h = Math.max(h, near + 1.5); else if (wet === 1) h = Math.min(h, -1.5); else h = Math.max(h, 0.6);
        ground[k] = h; level[k] = wet === 2 ? y : near;
      }
      plane(g, side, count, ground); plane(l, side, count, level);
    };
    await lay('mid', 'midLevel', REACH * 2, n, (e, m) => this.seed(this.heights, e, m));
    await lay('wide', 'wideLevel', WIDE, w, (e, m) => this.heights[Math.floor((this.north - m) / H) * this.nh + Math.floor((e - this.west) / H)] ?? -60);
    const over = (side: number, count: number, of: (land: number) => number): Uint8Array => {
      const a = new Uint8Array(count * count), cell = side / count;
      for (let j = 0, k = 0; j < count; j++) for (let i = 0; i < count; i++, k++) { const q = this.cell(this.e - side / 2 + (i + 0.5) * cell, this.n + side / 2 - (j + 0.5) * cell); a[k] = of(q < 0 || this.wet[q] ? 0 : this.land[q]!); }
      return a;
    };
    plane('midLand', REACH * 2, n, over(REACH * 2, n, (v) => v & 127)); plane('midCover', REACH * 2, n, over(REACH * 2, n, (v) => (v >= 128 ? 200 : 8))); plane('wideCover', WIDE, w, over(WIDE, w, (v) => (v >= 128 ? 200 : 0)));
    const box = [this.e - REACH, this.n - REACH, this.e + REACH, this.n + REACH], inside = (e: number, m: number): boolean => Math.abs(e - this.e) < REACH - 800 && Math.abs(m - this.n) < REACH - 800, dm = (v: number, o: number): number => Math.round((v - o) * 10);
    const header = {
      ...EMPTY, planes: [], tiles: { side: SIDE, count: COUNT, group: GROUP },
      rail: this.tracks?.rail ?? this.rail.filter((r) => meets(r.box, box)).map((r) => ({ name: '', live: true, p: this.run(r, 14) })),
      stations: (!this.tracks?.coarse && this.tracks?.stations) || this.stations.filter(([, e, m]) => inside(e, m)).map(([name, e, m]) => [name, 'S', dm(e, this.e), dm(m, this.n)]),
      power: this.power.filter((l) => meets(l.box, box)).map((l) => { const p = spread(l.p, 260); return [pluck(p, 0).map((v) => dm(v, this.e)), pluck(p, 1).map((v) => dm(v, this.n))]; }),
      turbines: this.turbines.filter(([e, m]) => inside(e, m)).map(([e, m]) => [dm(e, this.e), dm(m, this.n), 95, 125]),
      names: this.names.filter(([, , e, m]) => inside(e, m)).map(([name, kind, e, m]) => [name, kind, dm(e, this.e), dm(m, this.n)]),
      pois: this.names.filter(([, kind, e, m]) => kind === 'town' && inside(e, m)).map(([name, , e, m]) => [name, dm(e, this.e), dm(m, this.n), 40, 'hamlet']),
    } as unknown as PackHeader;
    return { header, planes, patches: [] };
  }

  /** A line with a point every so often, laid on the ground and evened out: `over` points each way. */
  private run(l: Pick<Road, 'p' | 'm'>, over: number, ground = (e: number, n: number): number => this.firm(e, n)): [number[], number[], number[], number[]] {
    const p = spread(l.p, 24), n = p.length / 2, y = new Float64Array(n), out = new Float64Array(n);
    for (let i = 0; i < n; i++) y[i] = ground(p[i * 2]!, p[i * 2 + 1]!);
    // Bridges and tunnels go straight from end to end.
    if (l.m) for (let i = 0; i < n; i++) out[i] = lerp(y[0]!, y[n - 1]!, i / Math.max(1, n - 1));
    else for (let i = 0; i < n; i++) { const r = Math.min(over, i, n - 1 - i); let s = 0; for (let k = i - r; k <= i + r; k++) s += y[k]!; out[i] = s / (2 * r + 1); }
    const dm = (v: number): number => Math.round(v * 10);
    return [pluck(p, 0).map((v) => dm(v - this.e)), pluck(p, 1).map((v) => dm(v - this.n)), Array.from(out, (v) => dm(v + 0.35)), Array.from(out, (_, i) => (l.m === 0 ? 1 : l.m < 0 ? (i === 0 || i === n - 1 ? 1 : -1) : 0))];
  }

  private route(r: Road): PackHeader['routes'][number] {
    let out = this.routes.get(r.id);
    if (!out) {
      const [w, v, q] = r.track ? [3, 20, 0] : ROAD[r.c] ?? ROAD.P!;
      this.routes.set(r.id, (out = { id: r.id, k: r.track ? 'track' : 'road', c: r.track ? 'S' : r.c, w, v, q, one: false, p: this.run(r, r.c === 'E' || r.c === 'R' ? 6 : 3) }));
    }
    return out;
  }

  /** One square, as `t<i>_<j>`, or the houses of several, as `h<i>_<j>`; `lines` for the overview map. */
  async piece(name: string): Promise<Pack> {
    const pause = new Pause(), pack = (h: object, planes = new Map<string, Plane>()): Pack => ({ header: { ...EMPTY, planes: [], ...h } as unknown as PackHeader, planes, patches: [] });
    if (name === 'lines') {
      const box = [this.e - REACH, this.n - REACH, this.e + REACH, this.n + REACH], routes = [];
      for (const r of this.roads) if (meets(r.box, box)) { routes.push(this.route(r)); await pause.take(); }
      return pack({ routes, rivers: this.brooks.filter((b) => meets(b.box, box)).map((b) => this.brook(b)) });
    }
    const fine = name.endsWith('+'), [i, j] = name.slice(1).split('_').map(parseFloat) as [number, number];
    if (name[0] === 'h') return pack({ buildings: await this.settle(i, j, pause) });
    const e0 = this.e - REACH + i * SIDE, n0 = this.n - REACH + j * SIDE, near = [e0 - 160, n0 - 160, e0 + SIDE + 160, n0 + SIDE + 160], real = land.on ? await this.real(i, j, e0, n0, fine, pause) : null;
    if (real) return pack(real.header, real.planes);
    const planes = await this.square(e0, n0, pause), routes = [], rivers = [];
    for (const r of this.roads) if (meets(r.box, near)) { routes.push(this.route(r)); await pause.take(); }
    for (const b of this.brooks) if (meets(b.box, near)) { rivers.push(this.brook(b)); await pause.take(); }
    return pack({ routes, rivers, park: [], graves: [], lamps: [], ...(land.on && { live: { grade: 0, short: true, houses: false } }) }, planes);
  }

  // ---------------------------------------------------------------- the real thing

  private readonly groups = new Map<string, Promise<Square[]>>();
  private readonly early = new Map<string, Promise<Square>>();
  /** A flight begins over the four squares round the middle, so they can be on their way while the rest is made ready. */
  private ahead(): void {
    const m = COUNT / 2;
    for (const j of [m - 1, m]) for (const i of [m - 1, m]) {
      const w = this.e - REACH + i * SIDE, q = this.n - REACH + j * SIDE, s = land.square(w, q, this.e, this.n, this.around(w, q, SIDE));
      s.catch(() => undefined);
      this.early.set(`${i},${j}`, s);
      void this.group(i, j).catch(() => undefined);
    }
  }
  /** Groups lie on a grid of their own for the whole of Norway, so that country grown round another point asks for the very same ones. */
  private async group(i: number, j: number): Promise<Square> {
    const side = SIDE * TILE, x = this.e - REACH + (i + 0.5) * SIDE, y = this.n - REACH + (j + 0.5) * SIDE, w = Math.floor(x / side) * side, q = Math.floor(y / side) * side, key = `${w},${q}`;
    let g = this.groups.get(key);
    if (!g) { this.groups.set(key, (g = land.group(w, q, this.e, this.n, this.around(w, q, side)))); g.catch(() => this.groups.delete(key)); if (this.groups.size > 9) this.groups.delete(this.groups.keys().next().value!); }
    return (await g)[Math.floor((y - q) / SIDE) * TILE + Math.floor((x - w) / SIDE)]!;
  }

  /** The seed round a part of the land, for where the services have nothing. */
  private around(west: number, south: number, size: number): Seed {
    const { nh, heights } = this, i0 = clamp(Math.floor((west - this.west) / H) - 2, 0, nh - 1), j0 = clamp(Math.floor((this.north - south - size) / H) - 2, 0, nh - 1), n = Math.min(Math.ceil(size / H) + 5, nh - Math.max(i0, j0)), h = new Float32Array(n * n);
    for (let j = 0; j < n; j++) h.set(heights.subarray((j0 + j) * nh + i0, (j0 + j) * nh + i0 + n), j * n);
    return { h, west: this.west + i0 * H, north: this.north - j0 * H, cell: H, n };
  }

  /** A square as measured: coarse out towards the horizon, which comes many squares at a time, or fine close by. Null when there is no contact. */
  private async real(i: number, j: number, e0: number, n0: number, fine: boolean, pause: Pause): Promise<{ header: object; planes: Map<string, Plane> } | null> {
    // While something is out of order nobody waits for it, and least of all at the start.
    const now = performance.now(), until = !sources.usable ? now + 1200 : now - this.opened < 30000 ? this.opened + START : now + WAIT;
    let s: Square | null = null, close = fine;
    if (fine) {
      const key = `${i},${j}`, early = this.early.get(key);
      this.early.delete(key);
      const asked = early ?? land.square(e0, n0, this.e, this.n, this.around(e0, n0, SIDE));
      s = await inTime(asked, until - performance.now(), 'No fine ground', () => {
        // Whoever asks again takes what has come meanwhile.
        this.early.set(key, asked);
        if (this.early.size > 6) this.early.delete(this.early.keys().next().value!);
      });
    }
    if (!s) {
      close = false;
      s = await inTime(this.group(i, j), until - performance.now(), 'No ground from afar');
      if (!s) return null;
    }
    const planes = new Map(Object.entries(s.planes).filter((p): p is [string, Plane] => !!p[1])), g = planes.get('ground')!, box = [e0 - 24, n0 - 24, e0 + SIDE + 24, n0 + SIDE + 24] as const;
    const at = (e: number, n: number): number => { const u = clamp(((e - this.e - g.e) / g.side + 0.5) * g.n - 0.5, 0, g.n - 1.001), v = clamp((0.5 - (n - this.n - g.north) / g.side) * g.n - 0.5, 0, g.n - 1.001), a = Math.floor(u), b = Math.floor(v), o = b * g.n + a, d = g.data; return Math.max(0.6, lerp(lerp(d[o]!, d[o + 1]!, u - a), lerp(d[o + g.n]!, d[o + g.n + 1]!, u - a), v - b)); };
    /** Lines of the coarse map inside the square, on the real ground. */
    const inside = (p: Float64Array): Float64Array[] => crop(Array.from({ length: p.length / 2 }, (_, k) => [p[k * 2]!, p[k * 2 + 1]!] as const), box).map((q) => Float64Array.from(q.flat()));
    const routes = s.routes ?? [], rivers = s.rivers ?? [];
    if (!s.routes) for (const r of this.roads) if (meets(r.box, box)) {
      for (const [k, p] of inside(r.p).entries()) { const [w, v, q] = r.track ? [3, 20, 0] : ROAD[r.c] ?? ROAD.P!; routes.push({ id: hash2(r.id, i * 64 + j, k), k: r.track ? 'track' : 'road', c: r.track ? 'S' : r.c, w, v, q, one: false, p: this.run({ p, m: r.m }, 2, at) }); }
      await pause.take();
    }
    if (!s.rivers) for (const b of this.brooks) if (meets(b.box, box)) {
      for (const [k, l] of inside(b.p).entries()) { const p = spread(l, 30), dm = (v: number): number => Math.round(v * 10); rivers.push({ id: hash2(b.id, i * 64 + j, k), w: b.w >= 3 ? 2.6 : b.w >= 2 ? 1.5 : 0.8, p: [pluck(p, 0).map((v) => dm(v - this.e)), pluck(p, 1).map((v) => dm(v - this.n)), Array.from({ length: p.length / 2 }, (_, k) => dm(at(p[k * 2]!, p[k * 2 + 1]!) - 0.3))] }); }
      await pause.take();
    }
    // Which of the houses is the church only the coarse map tells.
    for (const [e, n, sort] of this.houses) {
      if (!s.buildings || SORT[sort] !== 'church' || e < e0 || n < n0 || e > e0 + SIDE || n > n0 + SIDE) continue;
      let best = 60, it: PackedBuilding | null = null;
      for (const b of s.buildings) { const d = Math.hypot(b[0] / 10 - e + this.e, b[1] / 10 - n + this.n); if (d < best && b[2] * b[3] > 7000 && b[2] * b[3] < 90000) { best = d; it = b; } }
      if (it) { it.length = 10; it[9] = HOUSE.church[4]; it[8] = Math.max(it[8], 90); it[7] = Math.min(it[7], Math.round(it[8] * 0.6)); }
    }
    return { header: { routes, rivers, park: [], graves: [], lamps: [], ...(s.buildings && { buildings: s.buildings }), live: { grade: close ? 2 : 1, short: fine && (!close || !s.routes || !s.rivers || !s.buildings || !s.planes.tall), houses: !!s.buildings } }, planes };
  }

  private brook(b: Line & { w: number }): PackHeader['rivers'][number] {
    const p = spread(b.p, 30), dm = (v: number): number => Math.round(v * 10);
    return { id: b.id, w: b.w >= 3 ? 2.6 : b.w >= 2 ? 1.5 : 0.8, p: [pluck(p, 0).map((v) => dm(v - this.e)), pluck(p, 1).map((v) => dm(v - this.n)), Array.from({ length: p.length / 2 }, (_, i) => dm(this.dry(p[i * 2]!, p[i * 2 + 1]!) - 0.3))] };
  }

  private async square(e0: number, n0: number, pause: Pause): Promise<Map<string, Plane>> {
    const c = SIDE / FINE, m = FINE + 2 * APRON, west = e0 - APRON * c, north = n0 + SIDE + APRON * c, box = [west - BANK, north - m * c - BANK, west + m * c + BANK, north + BANK];
    const inside = new Int32Array(m * m).fill(-1), dist = new Float32Array(m * m).fill(BANK), whose = new Int32Array(m * m).fill(-1);
    for (const [q, b] of this.bodies.entries()) {
      if (!meets(b.box, box)) continue;
      fill(b.rings, west, north, c, m, (k) => { inside[k] = q; });
      b.rings.forEach((r, o) => {
        for (let s = 0; s + 3 < r.length; s += 2) {
          if (b.inner[o]?.has(s / 2)) continue;
          const ax = r[s]!, ay = r[s + 1]!, bx = r[s + 2]!, by = r[s + 3]!;
          if (Math.max(ax, bx) < box[0]! || Math.min(ax, bx) > box[2]! || Math.max(ay, by) < box[1]! || Math.min(ay, by) > box[3]!) continue;
          const dx = bx - ax, dy = by - ay, ll = dx * dx + dy * dy || 1;
          const u0 = Math.max(0, Math.floor((Math.min(ax, bx) - BANK - west) / c)), u1 = Math.min(m - 1, Math.ceil((Math.max(ax, bx) + BANK - west) / c)), v0 = Math.max(0, Math.floor((north - Math.max(ay, by) - BANK) / c)), v1 = Math.min(m - 1, Math.ceil((north - Math.min(ay, by) + BANK) / c));
          for (let v = v0; v <= v1; v++) for (let u = u0; u <= u1; u++) {
            const x = west + (u + 0.5) * c, y = north - (v + 0.5) * c, t = clamp(((x - ax) * dx + (y - ay) * dy) / ll, 0, 1), d = Math.hypot(x - ax - dx * t, y - ay - dy * t), k = v * m + u;
            if (d < dist[k]!) { dist[k] = d; whose[k] = q; }
          }
        }
      });
      await pause.take();
    }
    const ground = new Float32Array(m * m), level = new Float32Array(m * m).fill(NaN);
    for (let v = 0, k = 0; v < m; v++, await pause.take()) for (let u = 0; u < m; u++, k++) {
      const e = west + (u + 0.5) * c, n = north - (v + 0.5) * c, own = inside[k]!, by = own >= 0 ? own : whose[k]!, d = dist[k]!, b = by >= 0 ? this.bodies[by]! : null;
      const y = !b || b.kind === 0 ? 0 : b.kind === 1 ? b.y : this.seed(this.low, e, n);
      if (own >= 0) {
        const kind = b!.kind;
        ground[k] = kind === 0 ? (d < BANK ? -0.12 * d - 0.05 : Math.min(-0.12 * BANK, this.seed(this.heights, e, n))) : y - Math.min(kind === 1 ? 0.14 * d + 0.05 : 0.2 * d + 0.05, kind === 1 ? 24 : 2.4);
        if (kind) level[k] = y;
      } else {
        const h = Math.max(this.dry(e, n), 0.5);
        // The bank rises from the water line to the ground as it is further in.
        ground[k] = b ? y + 0.1 * d + Math.max(0, h - y - 0.1 * d) * smoothstep(0, BANK, d) ** 0.8 : h;
        if (b?.kind && d < c * 1.6) level[k] = y;
      }
    }
    const lc = SIDE / LAND, lm = LAND + 2 * APRON, land = new Uint8Array(lm * lm), cover = new Uint8Array(lm * lm);
    for (let v = 0, k = 0; v < lm; v++, await pause.take()) for (let u = 0; u < lm; u++, k++) {
      const e = e0 + (u - APRON + 0.5) * lc, n = n0 + SIDE - (v - APRON + 0.5) * lc, a = this.kind(e, n), q = this.cell(e, n);
      land[k] = a & 127;
      const thick = a >= 128 ? 0.72 + this.noise.fbm(e / 260, n / 260, 2) * 0.55 : (a & 127) === 0 || (a & 127) === 2 ? Math.max(0, this.noise.fbm(e / 180 + 9, n / 180, 2) * 0.5 - 0.06) : 0;
      cover[k] = q >= 0 && this.wet[q] ? 0 : Math.round(clamp(thick, 0, 1) * 31) * 8;
    }
    const e = e0 + SIDE / 2 - this.e, n = n0 + SIDE / 2 - this.n, plane = (data: Float32Array | Uint8Array, count: number, cell: number): Plane => ({ side: count * cell, n: count, e, north: n, data });
    return new Map([['ground', plane(ground, m, c)], ['level', plane(level, m, c)], ['land', plane(land, lm, lc)], ['cover', plane(cover, lm, lc)]]);
  }

  /** Houses: the ones on the map, and streets of them where it only says that people live there. */
  private async settle(i: number, j: number, pause: Pause): Promise<PackedBuilding[]> {
    const side = SIDE * GROUP, e0 = this.e - REACH + i * side, n0 = this.n - REACH + j * side, out: PackedBuilding[] = [];
    const add = (e: number, n: number, sort: keyof typeof HOUSE, turn: number, seed: number): void => {
      const [w, d, eaves, ridge, kind] = HOUSE[sort], rng = mulberry32(seed), k = 0.85 + rng() * 0.35, y = this.firm(e, n), slope = Math.abs(this.dry(e + 6, n) - this.dry(e - 6, n)) + Math.abs(this.dry(e, n + 6) - this.dry(e, n - 6));
      const tall = sort === 'block' ? 0.7 + rng() * 1.1 : 1;
      out.push([Math.round((e - this.e) * 10), Math.round((n - this.n) * 10), Math.round(w * k * 10), Math.round(d * k * 10), Math.round((((turn % Math.PI) + Math.PI) % Math.PI) * 1000), Math.round(y * 10), Math.round((0.6 + slope) * 10), Math.round(eaves * tall * 10), Math.round(ridge * tall * 10), kind]);
    };
    /** Houses lie along the slope. */
    const along = (e: number, n: number): number => Math.atan2(this.seed(this.heights, e, n + 60) - this.seed(this.heights, e, n - 60), this.seed(this.heights, e + 60, n) - this.seed(this.heights, e - 60, n));
    for (const [e, n, sort] of this.houses) {
      if (e < e0 || n < n0 || e >= e0 + side || n >= n0 + side) continue;
      const seed = hash2(Math.round(e), Math.round(n), 5), rng = mulberry32(seed), turn = along(e, n), k = this.cell(e, n), farm = k >= 0 && (this.land[k]! & 127) === 1;
      if (k >= 0 && this.wet[k]) continue;
      add(e, n, SORT[sort] ?? 'house', turn, seed);
      // A farm is a house and a barn at right angles.
      if (farm && sort === 1 && rng() < 0.6) add(e + Math.cos(turn) * 24, n + Math.sin(turn) * 24, 'barn', turn + Math.PI / 2, seed + 1);
      await pause.take();
    }
    const streets: [number, number, boolean][] = [];
    for (let n = n0 + 20; n < n0 + side; n += 40) for (let e = e0 + 20; e < e0 + side; e += 40) {
      const k = this.cell(e, n);
      if (k < 0 || this.wet[k]) continue;
      const kind = this.land[k]! & 127;
      if (kind === 2 || kind === 7) streets.push([e, n, kind === 7]);
    }
    // More than this cannot be drawn; large towns are thinned out evenly.
    const share = Math.min(0.74, MOST / Math.max(1, streets.length));
    for (const [e, n, city] of streets) {
      const seed = hash2(Math.round(e), Math.round(n), 17), rng = mulberry32(seed);
      if (rng() > share) continue;
      const block = this.noise.get(e / 700, n / 700) * 3, x = e + (rng() - 0.5) * 14, y = n + (rng() - 0.5) * 14;
      add(x, y, city ? pick(rng, ['block', 'town', 'hall'] as const) : rng() < 0.05 ? 'block' : 'house', Math.round(block) * 0.5 + (rng() < 0.3 ? Math.PI / 2 : 0), seed);
      await pause.take();
    }
    return out;
  }
}

const NEAR = [[0, 0], [50, 0], [-50, 0], [0, 50], [0, -50]];
/** Most houses in one file. */
const MOST = 5200;
/** Width, m, speed limit and vehicles a day by class of road. */
const ROAD: Record<string, [number, number, number]> = { E: [8.5, 80, 6500], R: [7.8, 80, 3800], F: [6.4, 80, 1100], K: [5.6, 50, 350], P: [3.6, 30, 40], S: [3.2, 30, 0] };
/** Width, length, eaves and ridge, m, and the kind as in `PackedBuilding`. */
const HOUSE = { house: [8.4, 11, 4.6, 7.4, 0], barn: [11, 21, 5, 9.4, 1], cabin: [6.6, 9, 2.6, 4.6, 2], block: [15, 34, 9, 9.2, 3], church: [10, 24, 6.5, 13, 4], hall: [24, 42, 7.5, 7.7, 7], town: [10, 14, 6, 9, 8] } as const;
const SORT: Record<number, keyof typeof HOUSE> = { 1: 'house', 90: 'cabin', 56: 'house', 64: 'church', 11: 'town', 50: 'town', 62: 'block', 63: 'block' };

/** The same line with a point at least every `step` metres. */
function spread(p: Float64Array, step: number): number[] {
  const out: number[] = [];
  for (let i = 0; i + 3 < p.length; i += 2) {
    const ax = p[i]!, ay = p[i + 1]!, bx = p[i + 2]!, by = p[i + 3]!, k = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / step));
    for (let q = 0; q < k; q++) out.push(ax + ((bx - ax) * q) / k, ay + ((by - ay) * q) / k);
  }
  out.push(p[p.length - 2]!, p[p.length - 1]!);
  return out;
}
const pluck = (p: readonly number[], o: 0 | 1): number[] => { const a: number[] = []; for (let i = o; i < p.length; i += 2) a.push(p[i]!); return a; };
