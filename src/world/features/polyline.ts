import { clamp } from '@/core/math';

/** One vertex of a river, road or railway centre line. */
export interface LinePoint {
  x: number;
  z: number;
  /** Water level, road surface or top of rail, m. */
  y: number;
  /** Half width, m. */
  w: number;
  /** 1 where the line lies on the ground, 0 on bridges, -1 in tunnels. */
  bed: number;
  /** Retaining wall height on the left and right; positive holds back a cutting, negative a fill. */
  left: number;
  right: number;
}

export type P2 = { x: number; z: number };

/** Corner cutting; keeps both end points. */
export function smoothLine(line: P2[], rounds: number): P2[] {
  let out = line;
  for (let r = 0; r < rounds; r++) {
    const next: P2[] = [out[0]!];
    for (let i = 0; i < out.length - 1; i++) {
      const a = out[i]!, b = out[i + 1]!;
      if (i > 0) next.push({ x: a.x * 0.75 + b.x * 0.25, z: a.z * 0.75 + b.z * 0.25 });
      if (i < out.length - 2) next.push({ x: a.x * 0.25 + b.x * 0.75, z: a.z * 0.25 + b.z * 0.75 });
    }
    next.push(out[out.length - 1]!);
    out = next;
  }
  return out;
}

/** Evenly spaced points along a line. */
export function resample(line: P2[], step: number): P2[] {
  const out: P2[] = [line[0]!];
  let carry = 0;
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1]!, b = line[i]!;
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    let t = step - carry;
    while (t < len) {
      out.push({ x: a.x + ((b.x - a.x) * t) / len, z: a.z + ((b.z - a.z) * t) / len });
      t += step;
    }
    carry = len - (t - step);
  }
  const end = line[line.length - 1]!, last = out[out.length - 1]!;
  if (Math.hypot(end.x - last.x, end.z - last.z) < step * 0.5 && out.length > 1) out.pop();
  out.push(end);
  return out;
}

/** Unit direction at vertex `i`. */
export function tangent(line: readonly P2[], i: number): P2 {
  const a = line[Math.max(0, i - 1)]!, b = line[Math.min(line.length - 1, i + 1)]!;
  const l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
  return { x: (b.x - a.x) / l, z: (b.z - a.z) / l };
}

export interface LineHit {
  d: number; y: number; w: number; x: number; z: number; dx: number; dz: number;
  bed: number;
  /** Wall height on the side of the query point. */
  wall: number;
}

/** Answers which line is nearest to a point. */
export interface LineFinder { readonly hit: LineHit; query(x: number, z: number): number }

/** Many indices, each for its own part of the country. */
export class PatchedIndex implements LineFinder {
  private readonly none = new LineIndex(1);
  private last: LineFinder = this.none;
  constructor(private readonly find: (x: number, z: number) => LineFinder | undefined) {}
  get hit(): LineHit { return this.last.hit; }
  query(x: number, z: number): number { return (this.last = this.find(x, z) ?? this.none).query(x, z); }
}

/** Finds the nearest line within `reach` metres using a hash of small cells. */
export class LineIndex implements LineFinder {
  readonly hit: LineHit = { d: Infinity, y: 0, w: 0, x: 0, z: 0, dx: 0, dz: 1, bed: 1, wall: 0 };
  private readonly cells = new Map<number, number[]>();
  private readonly seg: LinePoint[] = [];

  constructor(readonly reach: number, private readonly cell = 64) {}

  add(line: readonly LinePoint[]): void {
    const { cell, reach } = this;
    for (let i = 0; i < line.length - 1; i++) {
      const a = line[i]!, b = line[i + 1]!;
      const id = this.seg.length;
      this.seg.push(a, b);
      const x0 = Math.floor((Math.min(a.x, b.x) - reach) / cell), x1 = Math.floor((Math.max(a.x, b.x) + reach) / cell);
      const z0 = Math.floor((Math.min(a.z, b.z) - reach) / cell), z1 = Math.floor((Math.max(a.z, b.z) + reach) / cell);
      for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
        const key = x * 4096 + z;
        const list = this.cells.get(key);
        if (list) list.push(id); else this.cells.set(key, [id]);
      }
    }
  }

  /** Fills `hit` and returns the distance, or Infinity when nothing is within reach. */
  query(x: number, z: number): number {
    const h = this.hit;
    h.d = Infinity;
    const list = this.cells.get(Math.floor(x / this.cell) * 4096 + Math.floor(z / this.cell));
    if (!list) return Infinity;
    for (const id of list) {
      const a = this.seg[id]!, b = this.seg[id + 1]!;
      const ex = b.x - a.x, ez = b.z - a.z;
      const l = ex * ex + ez * ez;
      const t = l > 0 ? clamp(((x - a.x) * ex + (z - a.z) * ez) / l) : 0;
      const px = a.x + ex * t, pz = a.z + ez * t;
      const d = Math.hypot(x - px, z - pz);
      if (d < h.d) {
        const s = 1 / Math.sqrt(l || 1);
        h.d = d; h.y = a.y + (b.y - a.y) * t; h.w = a.w + (b.w - a.w) * t; h.x = px; h.z = pz;
        h.dx = ex * s; h.dz = ez * s;
        h.bed = (t < 0.5 ? a : b).bed;
        // Right of the direction of travel is (-dz, dx).
        const right = (x - px) * -h.dz + (z - pz) * h.dx > 0;
        h.wall = right ? a.right + (b.right - a.right) * t : a.left + (b.left - a.left) * t;
      }
    }
    if (h.d > this.reach) h.d = Infinity;
    return h.d;
  }
}
