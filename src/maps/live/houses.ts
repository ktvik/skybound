import type { PackedBuilding } from '../common/pack';
import { patches } from './grids';
import type { Height } from './lines';

/** What the map paints a building as. */
export const DWELLING = 1, PUBLIC = 2, CABIN = 3;
/** Kinds as in `PackedBuilding`. */
const HOUSE = 0, BARN = 1, HUT = 2, BLOCK = 3, SHED = 5, HALL = 7;
/** Eaves and ridge, m, where the scan shows nothing. */
const USUAL: Record<number, [number, number]> = { [HOUSE]: [4.8, 7.2], [BARN]: [5, 9], [HUT]: [2.7, 4.6], [BLOCK]: [7, 7], [SHED]: [2.4, 3.4], [HALL]: [8, 8] };

interface Rect { e: number; n: number; w: number; d: number; turn: number }

/** The smallest rectangle round some points, whatever way it is turned. */
function around(p: readonly (readonly [number, number])[]): Rect {
  const s = [...p].sort((a, b) => a[0] - b[0] || a[1] - b[1]), cross = (o: readonly number[], a: readonly number[], b: readonly number[]): number => (a[0]! - o[0]!) * (b[1]! - o[1]!) - (a[1]! - o[1]!) * (b[0]! - o[0]!);
  const half = (q: typeof s): typeof s => { const h: typeof s = []; for (const c of q) { while (h.length > 1 && cross(h[h.length - 2]!, h[h.length - 1]!, c) <= 0) h.pop(); h.push(c); } h.pop(); return h; };
  const hull = [...half(s), ...half([...s].reverse())];
  let best: Rect = { e: 0, n: 0, w: 0, d: 0, turn: 0 }, least = Infinity;
  hull.forEach((a, i) => {
    const b = hull[(i + 1) % hull.length]!, l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (l < 1.5) return;
    const c = (b[0] - a[0]) / l, t = (b[1] - a[1]) / l;
    let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
    for (const [x, y] of hull) { const u = x * c + y * t, v = -x * t + y * c; u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); }
    const area = (u1 - u0) * (v1 - v0);
    if (area < least) { least = area; const u = (u0 + u1) / 2, v = (v0 + v1) / 2; best = { e: u * c - v * t, n: u * t + v * c, w: u1 - u0, d: v1 - v0, turn: Math.atan2(t, c) }; }
  });
  return best;
}

/** Walks round a patch of cells, clockwise seen from above with north up, and keeps the corners that matter. */
function outline(has: (x: number, y: number) => boolean, x0: number, y0: number, tol: number): [number, number][] {
  // Along the edges of the cells, with the patch on the right hand.
  const p: [number, number][] = [], go = [[1, 0], [0, 1], [-1, 0], [0, -1]] as const;
  let x = x0, y = y0, d = 0;
  do {
    p.push([x, y]);
    x += go[d]![0]; y += go[d]![1];
    const right = d === 0 ? has(x, y) : d === 1 ? has(x - 1, y) : d === 2 ? has(x - 1, y - 1) : has(x, y - 1), left = d === 0 ? has(x, y - 1) : d === 1 ? has(x, y) : d === 2 ? has(x - 1, y) : has(x - 1, y - 1);
    if (left) d = (d + 3) % 4; else if (!right) d = (d + 1) % 4;
  } while ((x !== x0 || y !== y0 || d !== 0) && p.length < 6000);
  let far = 0, most = -1;
  p.forEach((q, i) => { const m = (q[0] - p[0]![0]) ** 2 + (q[1] - p[0]![1]) ** 2; if (m > most) { most = m; far = i; } });
  const loop = [...p, p[0]!], keep = new Set([0, far, p.length]), stack: [number, number][] = [[0, far], [far, p.length]];
  while (stack.length) {
    const [i, j] = stack.pop()!, a = loop[i]!, b = loop[j]!, dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1;
    let worst = tol, at = -1;
    for (let k = i + 1; k < j; k++) { const m = Math.abs((loop[k]![0] - a[0]) * dy - (loop[k]![1] - a[1]) * dx) / l; if (m > worst) { worst = m; at = k; } }
    if (at > 0) { keep.add(at); stack.push([i, at], [at, j]); }
  }
  return [...keep].sort((a, b) => a - b).slice(0, -1).map((i) => loop[i]!);
}

/**
 * Buildings read off the map, each with its outline as surveyed, and as tall as the scan has it.
 * @param paint the map, a cell a metre: 0 or one of the kinds above, @param west,north its corner, @param e0,n0 what positions count from
 * @param ground,top the ground and whatever stands on it
 */
export function housesOf(paint: Uint8Array, side: number, west: number, north: number, e0: number, n0: number, ground: Height, top: Height | null, farm: (e: number, n: number) => boolean): PackedBuilding[] {
  const { id, cells, start } = patches((k) => paint[k]! > 0, side, side), out: PackedBuilding[] = [], dm = (v: number): number => Math.round(v * 10), cell = 1;
  for (let i = 0; i + 1 < start.length; i++) {
    const own = cells.subarray(start[i], start[i + 1]), area = own.length * cell * cell;
    if (area < 9) continue;
    const rim: [number, number][] = [], votes = [0, 0, 0, 0], here = id[own[0]!]!;
    let first = own[0]!, edge = false;
    for (const k of own) {
      const x = k % side, y = (k - x) / side;
      votes[paint[k]!]!++;
      if (k < first) first = k;
      if (!x || !y || x === side - 1 || y === side - 1) { edge = true; continue; }
      if (id[k - 1] !== here || id[k + 1] !== here || id[k - side] !== here || id[k + side] !== here) rim.push([west + x * cell, north - y * cell], [west + (x + 1) * cell, north - y * cell], [west + x * cell, north - (y + 1) * cell], [west + (x + 1) * cell, north - (y + 1) * cell]);
    }
    // One that is cut by the edge belongs to the square next door as well: whoever has the larger part builds it.
    if (edge && area < 60 || rim.length < 8) continue;
    const r = around(rim);
    // Steps of the cells make a slanting wall stick out half a cell too far.
    const lean = Math.abs(Math.sin(2 * r.turn)) * 0.7 * cell; r.w -= lean; r.d -= lean;
    if (r.w > r.d) { [r.w, r.d] = [r.d, r.w]; r.turn += Math.PI / 2; }
    if (r.w < 2) continue;
    const full = area / (r.w * r.d), sort = votes[PUBLIC]! > area / 2 ? PUBLIC : votes[CABIN]! > area / 2 ? CABIN : DWELLING;
    let low = Infinity, high = 0, sum = 0, seen = 0;
    const tall: number[] = [], c = Math.cos(r.turn), s = Math.sin(r.turn);
    for (let v = -4; v <= 4; v++) for (let u = -3; u <= 3; u++) {
      const a = (u / 3) * 0.42 * r.w, b = (v / 4) * 0.42 * r.d, e = r.e + a * c - b * s, n = r.n + a * s + b * c, g = ground(e, n);
      if (g !== g) continue;
      low = Math.min(low, g); sum += g; seen++;
      const t = top ? top(e, n) - g : 0;
      if (t > 1.6) { tall.push(t); high = Math.max(high, t); }
    }
    if (!seen || low < 0.2 && sum / seen < 0.4) continue;
    tall.sort((a, b) => a - b);
    const mid = tall[tall.length >> 1] ?? 0;
    let kind = sort === CABIN ? (area < 22 ? SHED : area > 190 ? BARN : HUT) : sort === PUBLIC ? (area < 40 ? SHED : area > 1300 ? HALL : area > 220 ? BLOCK : HOUSE) : area < 48 ? SHED : area > 320 ? BLOCK : HOUSE;
    if (sort === DWELLING && area > 130 && (area > 260 || mid > 5) && farm(r.e, r.n)) kind = BARN;
    let [eaves, ridge] = USUAL[kind]!;
    if (tall.length > 5) { ridge = tall[Math.floor(tall.length * 0.9)]!; eaves = tall[Math.floor(tall.length * 0.25)]! - 0.2; }
    ridge = Math.min(Math.max(ridge, 2.5), { [SHED]: 5.5, [HUT]: 7.5, [HOUSE]: 11.5, [BARN]: 14 }[kind] ?? 60);
    eaves = Math.min(Math.max(eaves, 2.1, ridge * 0.5, ridge - r.w * 0.5 * 1.1), ridge);
    const steep = kind !== BLOCK && kind !== HALL;
    if (steep && ridge - eaves < 0.8) eaves = Math.max(2.1, ridge - r.w * 0.28);
    const odd = full < 0.78 && area > 140;
    if (!steep && (r.w > 13 || odd || ridge - eaves < 0.9)) eaves = ridge;
    const b: PackedBuilding = [dm(r.e - e0), dm(r.n - n0), dm(r.w), dm(r.d), Math.round((((r.turn % Math.PI) + Math.PI) % Math.PI) * 1000), dm(sum / seen), dm(sum / seen - low + 0.5), dm(eaves), dm(ridge), kind];
    if (odd && !edge) {
      const p = outline((x, y) => x >= 0 && y >= 0 && x < side && y < side && id[y * side + x] === here, first % side, Math.floor(first / side), 1.3);
      if (p.length > 3 && p.length < 40) b.push(p.flatMap(([x, y]) => [dm(west + x * cell - e0), dm(north - y * cell - n0)]));
    }
    out.push(b);
  }
  return out;
}
