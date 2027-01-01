import { clamp, smoothstep } from '@/core/math';
import { finish, type Slices } from '@/core/slices';
import type { Pack, PackHeader, Plane } from './pack';
import type { Frame } from './frame';
import type { PlaceModule } from '../types';

const cubic = (a: number, b: number, c: number, d: number, t: number): number => b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));

/** Smooth height at a point; straight interpolation leaves visible creases. */
function height(m: Plane, e: number, n: number): number {
  const w = m.n, a = m.data, u = clamp(((e - m.e) / m.side + 0.5) * w - 0.5, 0, w - 1.001), v = clamp((0.5 - (n - m.north) / m.side) * w - 0.5, 0, w - 1.001);
  const i = Math.floor(u), j = Math.floor(v), s = u - i, t = v - j;
  const i0 = i > 0 ? i - 1 : 0, i2 = i + 1 < w ? i + 1 : w - 1, i3 = i + 2 < w ? i + 2 : w - 1;
  const row = (q: number): number => { const o = (q < 0 ? 0 : q >= w ? w - 1 : q) * w; return cubic(a[o + i0]!, a[o + i]!, a[o + i2]!, a[o + i3]!, s); };
  return cubic(row(j - 1), row(j), row(j + 1), row(j + 2), t);
}

/** Straight interpolation of `value(cell)`. */
function mix(m: Plane, e: number, n: number, value: (v: number) => number): number {
  const w = m.n, a = m.data, u = clamp(((e - m.e) / m.side + 0.5) * w - 0.5, 0, w - 1.001), v = clamp((0.5 - (n - m.north) / m.side) * w - 0.5, 0, w - 1.001);
  const i = Math.floor(u), j = Math.floor(v), s = u - i, t = v - j, o = j * w + i;
  return (value(a[o]!) * (1 - s) + value(a[o + 1]!) * s) * (1 - t) + (value(a[o + w]!) * (1 - s) + value(a[o + w + 1]!) * s) * t;
}

/** Built-up ground, sports grounds and churchyards. */
const isGarden = (v: number): number => (v === 2 || v === 6 ? 1 : 0);
const isPaved = (v: number): number => (v === 8 ? 1 : 0), isFarm = (v: number): number => (v === 1 ? 1 : 0), isIce = (v: number): number => (v === 5 ? 1 : 0), isLawn = (v: number): number => (v === 1 || v === 6 ? 1 : 0), share = (v: number): number => v / 248;

/** The ground of the whole detailed area, of one square of it, or a coarse version of it all. */
export interface Ground { ground: Plane; level: Plane; land: Plane; cover: Plane; /** Height of the trees, where it is known. */ tall: Plane | null }
/** Takes a convex patch of water: east, north and level of each corner, counter-clockwise from above. */
export type WaterVisit = (corners: readonly WaterPoint[]) => void;
/** `sea` is how near the open sea is, 0..1: there the river gives way to it. */
export type WaterPoint = readonly [e: number, n: number, y: number, sea?: number];

/** Everything known about a place, asked for in the game's own coordinates. */
export class PlaceMap {
  readonly header: PackHeader;
  private readonly wide: Plane;
  private readonly wideLevel: Plane;
  /** What holds wherever no square has been fetched. */
  private readonly whole: Ground;
  private readonly squares: (Ground | undefined)[] = [];
  private readonly wideCover: Plane;
  private readonly rim: number;
  /** Half the side of the detailed map, m. */
  get reach(): number { return this.rim; }

  constructor(private readonly pack: Pack, readonly frame: Frame, readonly module: PlaceModule) {
    this.header = pack.header;
    const plane = (id: string): Plane => { const p = pack.planes.get(id); if (!p) throw new Error(`Map lacks "${id}"`); return p; };
    this.wide = plane('wide'); this.wideLevel = plane('wideLevel'); this.wideCover = plane('wideCover');
    this.whole = pack.header.tiles ? { ground: plane('mid'), level: plane('midLevel'), land: plane('midLand'), cover: plane('midCover'), tall: null }
      : { ground: plane('ground'), level: plane('level'), land: plane('land'), cover: plane('cover'), tall: plane('tall') };
    this.rim = this.whole.ground.side / 2;
  }

  /** Number of the square of the map that holds a point; -1 outside, 0 throughout when the map is in one piece. */
  square(e: number, n: number): number {
    const t = this.header.tiles;
    if (!t) return 0;
    const i = Math.floor((e + this.rim) / t.side), j = Math.floor((n + this.rim) / t.side);
    return i < 0 || j < 0 || i >= t.count || j >= t.count ? -1 : j * t.count + i;
  }
  /** Lays a fetched square into the map, or takes it out again. */
  lay(square: number, pack: Pack | undefined): void {
    const plane = (id: string): Plane => pack!.planes.get(id)!, tall = pack?.planes.get('tall') ?? null;
    this.squares[square] = pack && { ground: plane('ground'), level: plane('level'), land: plane('land'), cover: plane('cover'), tall };
  }
  /** Lays the finest ground there is round the player over the rest, in place of what was there before. */
  patch(p: Plane | null): void { this.pack.patches.splice(0, this.pack.patches.length, ...(p ? [p] : [])); }
  /** Name of the file with a square. */
  file(square: number): string { const { count } = this.header.tiles!; return `t${square % count}_${Math.floor(square / count)}`; }
  private near(e: number, n: number): Ground { return this.header.tiles ? this.squares[this.square(e, n)] ?? this.whole : this.whole; }

  height(x: number, z: number): number {
    const e = this.frame.east(x, z), n = this.frame.north(x, z), out = Math.max(Math.abs(e), Math.abs(n)), w = smoothstep(this.rim - 60, this.rim - 700, out);
    if (w <= 0) return height(this.wide, e, n);
    let h = height(this.near(e, n).ground, e, n);
    for (const p of this.pack.patches) {
      const k = smoothstep(p.side / 2 - 4, p.side / 2 - 60, Math.max(Math.abs(e - p.e), Math.abs(n - p.north)));
      if (k > 0) h += (height(p, e, n) - h) * k;
    }
    return w < 1 ? h * w + height(this.wide, e, n) * (1 - w) : h;
  }

  /** Height in the squares, without the finest ground on top; by east and north. */
  coarser(e: number, n: number): number { return height(this.near(e, n).ground, e, n); }

  /** Whether the squares have water here, or its very edge; by east and north. */
  wet(e: number, n: number): boolean {
    const { ground: g, level: m } = this.near(e, n), w = m.n, k = Math.min(w - 1, Math.max(0, Math.floor((0.5 - (n - m.north) / m.side) * w))) * w + Math.min(w - 1, Math.max(0, Math.floor(((e - m.e) / m.side + 0.5) * w)));
    return m.data[k] === m.data[k] || g.data[k]! < 0.4;
  }

  /** Level of a lake or river here, or -Infinity. */
  water(x: number, z: number): number {
    const e = this.frame.east(x, z), n = this.frame.north(x, z), m = Math.max(Math.abs(e), Math.abs(n)) < this.rim - 400 ? this.near(e, n).level : this.wideLevel, w = m.n;
    const i = Math.floor(((e - m.e) / m.side + 0.5) * w), j = Math.floor((0.5 - (n - m.north) / m.side) * w);
    if (i < 0 || j < 0 || i >= w || j >= w) return -Infinity;
    const v = m.data[j * w + i]!;
    return v === v ? v : -Infinity;
  }

  /** Share of the ground under trees, 0..1. */
  wood(x: number, z: number): number {
    const e = this.frame.east(x, z), n = this.frame.north(x, z);
    return Math.max(Math.abs(e), Math.abs(n)) < this.rim - 60 ? mix(this.near(e, n).cover, e, n, share) : mix(this.wideCover, e, n, (v) => v / 255);
  }
  /** Trees that are known one by one, inside a square of the game's coordinates. */
  planted(x0: number, z0: number, size: number): { x: number; z: number; height: number }[] {
    this.single ??= (this.header.trees ?? []).map(([e, n, h]) => ({ ...this.frame.spot(e, n), height: h / 10 }));
    return this.single.filter((t) => t.x >= x0 && t.z >= z0 && t.x < x0 + size && t.z < z0 + size);
  }
  private single: { x: number; z: number; height: number }[] | null = null;
  /** Height of the trees here as scanned, m; 0 where it is not known. */
  crown(x: number, z: number): number {
    const e = this.frame.east(x, z), n = this.frame.north(x, z), m = this.near(e, n).tall;
    if (!m || Math.max(Math.abs(e), Math.abs(n)) > this.rim - 60) return 0;
    return m.data[Math.floor((0.5 - (n - m.north) / m.side) * m.n) * m.n + Math.floor(((e - m.e) / m.side + 0.5) * m.n)]!;
  }
  /** Squares, car parks and aprons. */
  paved(x: number, z: number): number { return this.of(isPaved, x, z); }
  farm(x: number, z: number): number { return this.of(isFarm, x, z); }
  garden(x: number, z: number): number { return this.of(isGarden, x, z); }
  ice(x: number, z: number): number { return this.of(isIce, x, z); }
  lawn(x: number, z: number): number { return this.of(isLawn, x, z); }
  private of(value: (v: number) => number, x: number, z: number): number {
    const e = this.frame.east(x, z), n = this.frame.north(x, z);
    return Math.max(Math.abs(e), Math.abs(n)) < this.rim - 60 ? mix(this.near(e, n).land, e, n, value) : 0;
  }

  /** The surface of all fresh water, cut along the shore: level parts are joined, sloping ones follow the river. */
  waterCells(visit: WaterVisit): void {
    if (!this.header.tiles) finish(water(this.whole.level, this.whole.ground, this.pack.patches, visit));
    // The surroundings leave a hole for the detailed area.
    const edge = this.rim - 400;
    finish(water(this.wideLevel, this.wide, [], visit, (e, n) => Math.max(Math.abs(e), Math.abs(n)) >= edge));
  }
  /** The same for one square, as fine as it is known just now. */
  waterIn(square: number, visit: WaterVisit): Slices {
    const { side, count } = this.header.tiles!, e0 = (square % count) * side - this.rim, n0 = Math.floor(square / count) * side - this.rim;
    const { level, ground } = this.squares[square] ?? this.whole;
    return water(level, ground, this.pack.patches, visit, (e, n) => e > e0 && n > n0 && e < e0 + side && n < n0 + side, [e0, n0, e0 + side, n0 + side]);
  }
}

/** Cells from the sea where a river begins to give way to it. */
const OUT = 5;
/** The water reaches this far down into the bank, m, so that no gap shows between them close up. */
const UNDER = 0.2;

/** @param patches parts of the ground that are known in more detail than the level. */
function* water(m: Plane, bed: Plane, patches: readonly Plane[], visit: WaterVisit, inside: (e: number, n: number) => boolean = () => true, box?: readonly [number, number, number, number]): Slices {
  const w = m.n, a = m.data, g = bed.data, c = m.side / w, west = m.e - m.side / 2 + c / 2, north = m.north + m.side / 2 - c / 2;
  const at = (v: number): number => Math.min(w - 1, Math.max(0, Math.round(v / c)));
  // Works between the middles of the cells, where level and ground are known.
  const [i0, j0, i1, j1] = box ? [at(box[0] - west), at(north - box[3]), at(box[2] - west), at(north - box[1])] : [0, 0, w - 1, w - 1];
  // Where rivers run out: cells of fresh water close to the sea.
  const mouth = new Map<number, number>(), isSea = (k: number): boolean => a[k] !== a[k] && g[k]! < 0;
  for (let j = Math.max(1, j0 - OUT); j < Math.min(w - 1, j1 + OUT); j++, yield) for (let i = Math.max(1, i0 - OUT); i < Math.min(w - 1, i1 + OUT); i++) {
    const k = j * w + i;
    if (!isSea(k) || (a[k - 1] !== a[k - 1] && a[k + 1] !== a[k + 1] && a[k - w] !== a[k - w] && a[k + w] !== a[k + w])) continue;
    for (let v = -OUT; v <= OUT; v++) for (let u = -OUT; u <= OUT; u++) {
      const near = 1 - Math.hypot(u, v) / OUT, q = k + v * w + u;
      if (near > (mouth.get(q) ?? 0)) mouth.set(q, near);
    }
  }
  const used = new Uint8Array(w * w), corner = [0, 0, 0, 0], level = [0, 0, 0, 0], depth = [0, 0, 0, 0];
  /** All four corners well under one and the same level. */
  const flat = (i: number, j: number, v: number): boolean => {
    if (i >= i1 || j >= j1 || used[j * w + i]) return false;
    for (const k of [j * w + i, j * w + i + 1, (j + 1) * w + i, (j + 1) * w + i + 1]) if (a[k] !== v || g[k]! >= v || mouth.has(k)) return false;
    return true;
  };
  for (let j = j0; j < j1; j++, yield) for (let i = i0; i < i1; i++) {
    const k = j * w + i;
    if (used[k]) continue;
    corner[0] = k + w; corner[1] = k + w + 1; corner[2] = k + 1; corner[3] = k;
    let sum = 0, wet = 0;
    for (const q of corner) { const v = a[q]!; if (v === v) { sum += v; wet++; } }
    if (!wet) continue;
    const e0 = west + i * c, n1 = north - j * c;
    if (!inside(e0 + c / 2, n1 - c / 2)) continue;
    const v = a[k]!;
    if (flat(i, j, v)) {
      let r = 1, d = 1;
      while (flat(i + r, j, v)) r++;
      grow: while (j + d < j1) { for (let q = 0; q < r; q++) if (!flat(i + q, j + d, v)) break grow; d++; }
      for (let q = 0; q < d; q++) used.fill(1, (j + q) * w + i, (j + q) * w + i + r);
      const e1 = e0 + r * c, n0 = n1 - d * c;
      visit([[e0, n0, v], [e1, n0, v], [e1, n1, v], [e0, n1, v]]);
      continue;
    }
    // Along the shore: four triangles round the middle, each cut where the ground comes up through the water.
    let under = 0, mid = 0;
    for (let q = 0; q < 4; q++) {
      const own = a[corner[q]!]!, known = own === own && Math.abs(own - sum / wet) < 6;
      level[q] = known ? own : sum / wet;
      depth[q] = Math.max(-8, Math.min(8, level[q]! - g[corner[q]!]! + UNDER));
      // Dry land, unless it is the sea a river runs out into.
      if (!known && g[corner[q]!]! > 0) depth[q] = Math.min(depth[q]!, -0.3);
      if (depth[q]! > 0) under++;
      mid += depth[q]! / 4;
    }
    const patch = patches.find((q) => Math.max(Math.abs(e0 + c / 2 - q.e), Math.abs(n1 - c / 2 - q.north)) < q.side / 2 - 40);
    const salt = corner.map((q) => (isSea(q) ? 1 : mouth.get(q) ?? 0));
    if (patch) {
      // The shore as the finer ground has it.
      const f = Math.max(1, Math.round((c * patch.n) / patch.side)), y = (u: number, down: number): number => (level[3]! * (1 - u) + level[2]! * u) * (1 - down) + (level[0]! * (1 - u) + level[1]! * u) * down;
      const point = (p: number, q: number): WaterPoint => [e0 + (p / f) * c, n1 - (q / f) * c, y(p / f, q / f), (salt[3]! * (1 - p / f) + salt[2]! * (p / f)) * (1 - q / f) + (salt[0]! * (1 - p / f) + salt[1]! * (p / f)) * (q / f)], deep = (p: WaterPoint): number => p[2] - height(patch, p[0], p[1]) + UNDER;
      for (let q = 0; q < f; q++) for (let p = 0; p < f; p++) {
        const quad = [point(p, q + 1), point(p + 1, q + 1), point(p + 1, q), point(p, q)], s = quad.map(deep);
        for (const t of [[0, 1, 2], [0, 2, 3]]) { const cut = clip(t.map((o) => quad[o]!), t.map((o) => s[o]!)); if (cut.length > 2) visit(cut); }
      }
      continue;
    }
    if (!under) continue;
    const middle: WaterPoint = [e0 + c / 2, n1 - c / 2, (level[0]! + level[1]! + level[2]! + level[3]!) / 4, (salt[0]! + salt[1]! + salt[2]! + salt[3]!) / 4], spots: WaterPoint[] = [[e0, n1 - c, level[0]!, salt[0]], [e0 + c, n1 - c, level[1]!, salt[1]], [e0 + c, n1, level[2]!, salt[2]], [e0, n1, level[3]!, salt[3]]];
    if (under === 4 && mid > 0) { for (let q = 0; q < 4; q++) visit([middle, spots[q]!, spots[(q + 1) % 4]!]); continue; }
    for (let q = 0; q < 4; q++) {
      const p = (q + 1) % 4, cut = clip([middle, spots[q]!, spots[p]!], [mid, depth[q]!, depth[p]!]);
      if (cut.length > 2) visit(cut);
    }
  }
}

/** The part of a patch where `s`, given at its corners, is above 0. */
function clip(p: readonly WaterPoint[], s: readonly number[]): WaterPoint[] {
  const out: WaterPoint[] = [];
  p.forEach((a, i) => {
    const k = (i + 1) % p.length, b = p[k]!, u = s[i]!, v = s[k]!;
    if (u > 0) out.push(a);
    if (u > 0 !== v > 0) { const t = u / (u - v); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, (a[3] ?? 0) + ((b[3] ?? 0) - (a[3] ?? 0)) * t]); }
  });
  return out;
}
