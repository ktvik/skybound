import { clamp, lerp, smoothstep } from '@/core/math';
import { hash2 } from '@/core/random';
import { finish, type Slices } from '@/core/slices';
import type { Surface } from '@/landscapes';
import type { HeightField } from '../heightField';

/** What a wood is like at one spot. */
export interface Stand {
  /** How closely the trees stand, 0.. about 1.1. */
  thick: number;
  /** Their height against the usual one. */
  tall: number;
  /** 1 at the rim, 0 inside. */
  rim: number;
}

/** A block is a square of the land with a map of its woods: cells along it, their side, m, and how many more are looked at all round. */
const CELLS = 64, SIDE = 40, ROUND = 16, ALL = CELLS + 2 * ROUND, BLOCK = CELLS * SIDE;
const HECTARE = 10000 / (SIDE * SIDE);

interface Block {
  /** Distance to the edge of the wood, m; 0 outside. */
  depth: Float32Array;
  /** Number of the wood each cell is in, 0 = none, and what is known of each. */
  wood: Uint16Array;
  /** Hectares, and metres to the next wood. */
  area: number[]; gap: number[];
}

/** Smooth noise 0..1, for how old the stands are. */
function noise(x: number, z: number, seed: number): number {
  const i = Math.floor(x), j = Math.floor(z), u = smoothstep(0, 1, x - i), v = smoothstep(0, 1, z - j), at = (a: number, b: number): number => (hash2(a, b, seed) >>> 0) / 4294967296;
  return lerp(lerp(at(i, j), at(i + 1, j), u), lerp(at(i, j + 1), at(i + 1, j + 1), u), v);
}

/**
 * Tells the woods apart. How closely trees stand follows from the size of the wood, how far it is to the next one, how deep inside one is
 * and how old that part of it is: a grove in the fields is open with broad old trees, a great forest is close, with younger and older
 * stands, and along every rim it is low and bushy. The answer for a spot is always the same, wherever one comes from.
 */
export class Stands {
  private readonly blocks = new Map<string, Block>();
  private job: { key: string; run: Slices } | null = null;
  private readonly cover: Surface = { forest: 0, farm: 0, sand: 0, snowline: 0 };
  private readonly out: Stand = { thick: 0, tall: 1, rim: 0 };

  constructor(private field: HeightField) {}

  reset(field: HeightField): void { this.field = field; this.blocks.clear(); this.job = null; }
  refresh(touches: (x: number, z: number, size: number) => boolean): void {
    for (const key of [...this.blocks.keys()]) { const [i, j] = key.split(',').map(Number) as [number, number]; if (touches(i * BLOCK, j * BLOCK, BLOCK)) this.blocks.delete(key); }
    this.job = null;
  }

  /** Maps the blocks round the camera ahead of need, and lets go of those left behind. */
  update(x: number, z: number, range: number, ms: number): void {
    const end = performance.now() + ms, reach = range + 700;
    while (performance.now() < end) {
      if (!this.job) {
        let best = Infinity, at: [number, number] | null = null;
        for (let j = Math.floor((z - reach) / BLOCK); j <= Math.floor((z + reach) / BLOCK); j++) for (let i = Math.floor((x - reach) / BLOCK); i <= Math.floor((x + reach) / BLOCK); i++) {
          const d = Math.hypot((i + 0.5) * BLOCK - x, (j + 0.5) * BLOCK - z);
          if (d < best && !this.blocks.has(`${i},${j}`)) { best = d; at = [i, j]; }
        }
        if (!at) return;
        this.job = { key: at.join(), run: this.survey(...at) };
        if (this.blocks.size > 40) for (const key of [...this.blocks.keys()]) { const [i, j] = key.split(',').map(Number) as [number, number]; if (Math.hypot((i + 0.5) * BLOCK - x, (j + 0.5) * BLOCK - z) > reach + 2 * BLOCK) this.blocks.delete(key); }
      }
      if (this.job.run.next().done) this.job = null;
    }
  }

  at(x: number, z: number): Stand {
    const bi = Math.floor(x / BLOCK), bj = Math.floor(z / BLOCK), key = `${bi},${bj}`;
    if (!this.blocks.has(key)) {
      finish(this.job?.key === key ? this.job.run : this.survey(bi, bj));
      if (this.job?.key === key) this.job = null;
    }
    const b = this.blocks.get(key)!, u = (x - bi * BLOCK) / SIDE + ROUND, v = (z - bj * BLOCK) / SIDE + ROUND, o = Math.floor(v) * ALL + Math.floor(u);
    // Between the middles of the cells.
    const i = Math.floor(u - 0.5), j = Math.floor(v - 0.5), fu = u - 0.5 - i, fv = v - 0.5 - j, q = j * ALL + i, { depth } = b;
    const deep = lerp(lerp(depth[q]!, depth[q + 1]!, fu), lerp(depth[q + ALL]!, depth[q + ALL + 1]!, fu), fv);
    const w = b.wood[o]!, area = w ? b.area[w]! : 0.1, gap = w ? b.gap[w]! : 200;
    // Groves of a few trees, copses and forests; those far from any other are the most open.
    const size = smoothstep(0, 1, Math.log2(area / 0.4) / 6.5), alone = smoothstep(80, 420, gap) * (1 - size);
    const inside = smoothstep(10, 130, deep), age = noise(x / 210, z / 210, 401) * 0.7 + noise(x / 75, z / 75, 402) * 0.3;
    // In a stand young trees crowd, old ones have thinned each other out. A small wood is of one age.
    const old = lerp(0.72, smoothstep(0.25, 0.75, age), size), { out } = this;
    out.rim = 1 - inside;
    out.thick = clamp(lerp(0.2, 0.95, size) * lerp(1, 0.6, alone) * lerp(0.75, 1, inside) * lerp(1.25, 0.45, old), 0.06, 1.1);
    out.tall = lerp(0.62, 1.18, old) * lerp(0.8, 1, inside);
    return out;
  }

  private *survey(bi: number, bj: number): Slices {
    const { field, cover } = this, n = ALL * ALL, wood = new Uint16Array(n), depth = new Float32Array(n);
    for (let j = 0; j < ALL; j++) {
      for (let i = 0; i < ALL; i++) {
        const x = bi * BLOCK + (i - ROUND + 0.5) * SIDE, z = bj * BLOCK + (j - ROUND + 0.5) * SIDE, h = field.height(x, z);
        if (h < 2.5) continue;
        field.surface(x, z, h, 0.1, cover);
        if (cover.forest > 0.3) wood[j * ALL + i] = 65535;
      }
      if (j % 2) yield;
    }
    // Every wood gets a number, and is measured.
    const area = [0], stack: number[] = [];
    for (let s = 0; s < n; s++) {
      if (wood[s] !== 65535) continue;
      const id = area.length; let cells = 0;
      wood[s] = id; stack.push(s);
      while (stack.length) {
        const o = stack.pop()!, i = o % ALL;
        cells++;
        for (const [t, ok] of [[o - 1, i > 0], [o + 1, i < ALL - 1], [o - ALL, o >= ALL], [o + ALL, o < n - ALL]] as const) if (ok && wood[t] === 65535) { wood[t] = id; stack.push(t); }
      }
      area.push(cells / HECTARE);
      if (cells > 300) yield;
    }
    yield;
    // How far it is from each cell to open land, and from open land to the nearest wood and which.
    const gap = area.map(() => 640), far = new Float32Array(n), whose = Uint16Array.from(wood), D = SIDE, E = SIDE * Math.SQRT2;
    for (let o = 0; o < n; o++) { depth[o] = wood[o] ? 1e4 : 0; far[o] = wood[o] ? 0 : 1e4; }
    const pass = (o: number, t: number, d: number): void => {
      if (depth[t]! + d < depth[o]!) depth[o] = depth[t]! + d;
      if (far[t]! + d < far[o]!) { far[o] = far[t]! + d; whose[o] = whose[t]!; }
    };
    for (let j = 1; j < ALL; j++) for (let i = 1; i < ALL - 1; i++) { const o = j * ALL + i; pass(o, o - 1, D); pass(o, o - ALL, D); pass(o, o - ALL - 1, E); pass(o, o - ALL + 1, E); if (i === 1 && j % 16 === 0) yield; }
    yield;
    for (let j = ALL - 2; j >= 0; j--) for (let i = ALL - 2; i > 0; i--) { const o = j * ALL + i; pass(o, o + 1, D); pass(o, o + ALL, D); pass(o, o + ALL + 1, E); pass(o, o + ALL - 1, E); if (i === 1 && j % 16 === 0) yield; }
    yield;
    // Where the surroundings of two woods meet, the way across is the way between them.
    for (let o = 0; o < n - ALL; o++) for (const t of [o + 1, o + ALL]) {
      const a = whose[o]!, b = whose[t]!;
      if (a && b && a !== b) { const way = far[o]! + far[t]!; gap[a] = Math.min(gap[a]!, way); gap[b] = Math.min(gap[b]!, way); }
    }
    this.blocks.set(`${bi},${bj}`, { depth, wood, area, gap });
  }
}
