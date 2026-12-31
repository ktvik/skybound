import { clamp, lerp } from '@/core/math';
import { MinHeap } from '@/core/heap';
import { range, type Rng } from '@/core/random';
import { resample, smoothLine, tangent, type LineIndex, type LinePoint, type P2 } from './polyline';
import type { Pond } from './ponds';
import type { Ground, SurveyGrid } from './surveyGrid';

/**
 * Roads and railways share one engineering process: find a sensible corridor,
 * straighten it, fit a profile within the allowed grade, and let the difference to
 * the terrain decide between cutting, fill, retaining wall, bridge and tunnel.
 */
export type RouteKind = 'road' | 'track' | 'rail';

export interface Route {
  kind: RouteKind;
  points: LinePoint[];
  /** Known for real roads: speed in m/s, vehicles per hour, traffic one way only, too narrow for a centre line. */
  speed?: number;
  flow?: number;
  oneWay?: boolean;
  plain?: boolean;
  /** Railway without trains. */
  idle?: boolean;
}
export interface Hamlet { x: number; z: number }
export interface Station { x: number; z: number; y: number; dx: number; dz: number; route: Route; at: number; name?: string; /** Platform only: the buildings are on the map, or there are none. */ minor?: boolean }

interface Standard {
  half: number;
  step: number;
  /** Steepest profile, rise over run. */
  grade: number;
  /** Relative dislike of hills when choosing the corridor; low values prefer tunnels. */
  climb: number;
  /** Survey cells between control points: larger means wider curves. */
  stride: number;
  smooth: number;
  /** Depth of cut that becomes a tunnel, height of fill that becomes a bridge, m. */
  tunnel: number;
  bridge: number;
  clearance: number;
}

export const STANDARDS: Record<RouteKind, Standard> = {
  road: { half: 3.2, step: 12, grade: 0.075, climb: 0.055, stride: 2, smooth: 10, tunnel: 13, bridge: 9, clearance: 2.8 },
  track: { half: 1.9, step: 12, grade: 0.12, climb: 0.09, stride: 2, smooth: 4, tunnel: 99, bridge: 7, clearance: 1.8 },
  rail: { half: 2.6, step: 14, grade: 0.025, climb: 0.045, stride: 5, smooth: 24, tunnel: 12, bridge: 11, clearance: 4 },
};

export interface RoutePlan { routes: Route[]; hamlets: Hamlet[]; stations: Station[] }

export function planRoutes(
  grid: SurveyGrid, ground: Ground, rng: Rng, roads: number, rail: number, rivers: LineIndex, ponds: readonly Pond[], index: LineIndex, rails: LineIndex,
): RoutePlan {
  const total = grid.n * grid.n;
  const { heights } = grid;
  const extra = new Float32Array(total);
  for (let k = 0; k < total; k++) {
    const x = grid.x(k), z = grid.z(k);
    if (heights[k]! < 2.5 || ponds.some((p) => p.distance(x, z) < 45)) { extra[k] = Infinity; continue; }
    extra[k] = grid.reserved[k]! * 6000 + (rivers.query(x, z) < 60 ? 380 : 0);
  }
  const usable = (k: number): boolean => k >= 0 && extra[k]! < 300 && grid.steepness(k) < 0.16;
  const routes: Route[] = [];
  const blank = (): Uint8Array => new Uint8Array(total);

  const edge = (side: number): number => {
    const n = grid.n;
    for (let i = 0; i < 60; i++) {
      const s = Math.floor(range(rng, 0.12, 0.88) * n);
      const k = side === 0 ? s : side === 1 ? (n - 1) * n + s : side === 2 ? s * n : s * n + n - 1;
      if (extra[k]! < 300 && grid.steepness(k) < 0.3) return k;
    }
    return -1;
  };

  // The railway crosses the whole area and is planned first: it bends least.
  if (rng() < rail) {
    const across = rng() < 0.5 ? [0, 1] : [2, 3];
    const a = edge(across[0]!), b = edge(across[1]!);
    if (a >= 0 && b >= 0) {
      const goal = blank();
      goal[b] = 1;
      const path = corridor(grid, extra, goal, a, STANDARDS.rail);
      if (path && path.length > 30) {
        const route = engineer('rail', path, grid, ground, rivers, null, null);
        routes.push(route);
        rails.add(route.points);
      }
    }
  }

  const hamlets: (Hamlet & { k: number })[] = [];
  const wanted = roads > 0 ? 3 + Math.round(roads * 8) : 0;
  for (let i = 0; i < 700 && hamlets.length < wanted; i++) {
    const k = grid.at(range(rng, -4900, 4900), range(rng, -4900, 4900));
    if (!usable(k) || grid.steepness(k) > 0.09) continue;
    const x = grid.x(k), z = grid.z(k);
    if (rails.query(x, z) < 45 || hamlets.some((o) => Math.hypot(o.x - x, o.z - z) < 1250)) continue;
    hamlets.push({ x, z, k });
  }
  hamlets.sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z));
  if (hamlets.length > 1) {
    const net = blank();
    net[hamlets[0]!.k] = 1;
    for (let k = 0; k < total; k++) if (rails.query(grid.x(k), grid.z(k)) < 50) extra[k]! += 260;
    const starts: { k: number; kind: RouteKind }[] = [
      ...[0, 1, 2, 3].map(edge).filter((k) => k >= 0 && usable(k)).slice(0, 3).map((k) => ({ k, kind: 'road' as const })),
      ...hamlets.slice(1).map((o, i) => ({ k: o.k, kind: (i % 3 === 2 ? 'track' : 'road') as RouteKind })),
    ];
    for (const { k, kind } of starts) {
      const path = corridor(grid, extra, net, k, STANDARDS[kind]);
      if (!path || path.length < 3) { net[k] = 1; continue; }
      path.forEach((c) => (net[c] = 1));
      const route = engineer(kind, path, grid, ground, rivers, index, rails);
      routes.push(route);
      index.add(route.points);
    }
  }
  return { routes, hamlets, stations: placeStations(routes, hamlets) };
}

/** Dijkstra from `start` to the nearest goal cell. */
function corridor(grid: SurveyGrid, extra: Float32Array, goal: Uint8Array, start: number, s: Standard): number[] | null {
  const total = grid.n * grid.n;
  const cost = new Float32Array(total).fill(Infinity);
  const from = new Int32Array(total).fill(-1);
  const closed = new Uint8Array(total);
  const heap = new MinHeap();
  cost[start] = 0;
  heap.push(start, 0);
  while (heap.size) {
    const k = heap.pop();
    if (closed[k]) continue;
    closed[k] = 1;
    if (goal[k] && k !== start) {
      const path = [k];
      while (from[path[path.length - 1]!]! >= 0) path.push(from[path[path.length - 1]!]!);
      return path.reverse();
    }
    grid.around(k, (n, d) => {
      const g = Math.abs(grid.heights[n]! - grid.heights[k]!) / d / s.climb;
      // Beyond a point a tunnel is cheaper than climbing.
      const c = cost[k]! + d * (1 + Math.min(g * g, 14)) + extra[n]!;
      if (c < cost[n]!) { cost[n] = c; from[n] = k; heap.push(n, c); }
    });
  }
  return null;
}

function engineer(kind: RouteKind, path: number[], grid: SurveyGrid, ground: Ground, rivers: LineIndex, roads: LineIndex | null, rails: LineIndex | null): Route {
  const s = STANDARDS[kind];
  const raw: P2[] = path.filter((_, i) => i % s.stride === 0 || i === path.length - 1).map((c) => ({ x: grid.x(c), z: grid.z(c) }));
  let join: number | null = null;
  if (roads) {
    const e = raw[raw.length - 1]!;
    if (roads.query(e.x, e.z) < Infinity && roads.hit.bed > 0.5) { e.x = roads.hit.x; e.z = roads.hit.z; join = roads.hit.y; }
  }
  const line = resample(smoothLine(raw, 4), s.step);
  const n = line.length;
  const terrain = line.map((p) => ground.height(p.x, p.z));
  const least = line.map((p) => {
    let m = 1.2;
    if (rivers.query(p.x, p.z) < rivers.hit.w + 14) m = Math.max(m, rivers.hit.y + s.clearance);
    // Roads always pass over an open railway.
    if (rails && rails.query(p.x, p.z) < 9 && rails.hit.y > ground.height(p.x, p.z) - 10) m = Math.max(m, rails.hit.y + 7);
    return m;
  });
  const y = profile(terrain, least, s);
  if (join !== null) for (let i = 0; i < 9 && i < n; i++) y[n - 1 - i] = lerp(join, y[n - 1 - i]!, clamp(i / 9));

  const points = line.map((p, i): LinePoint => {
    const cut = terrain[i]! - y[i]!;
    const lifted = least[i]! > 1.2 && y[i]! - terrain[i]! > -1 && least[i]! > terrain[i]! - 1;
    return { ...p, y: y[i]!, w: s.half, bed: cut > s.tunnel ? -1 : cut < -s.bridge || lifted ? 0 : 1, left: 0, right: 0 };
  });
  tidy(points);
  // Where the hillside is steep, a wall keeps the cut or fill narrow.
  points.forEach((p, i) => {
    if (p.bed < 1 || kind === 'track') return;
    const t = tangent(points, i);
    const wall = (side: number): number => {
      const o = side * (s.half + 9);
      const d = ground.height(p.x - t.z * o, p.z + t.x * o) - p.y;
      return Math.abs(d) < 4.5 ? 0 : Math.sign(d) * Math.min(5, (Math.abs(d) - 2.5) * 0.8);
    };
    p.left = wall(-1);
    p.right = wall(1);
  });
  for (const side of ['left', 'right'] as const) {
    const v = points.map((p) => p[side]);
    // Drop stray panels and taper the ends.
    points.forEach((p, i) => { p[side] = Math.sign(v[i]!) === Math.sign(v[i - 1] ?? 0) && Math.sign(v[i]!) === Math.sign(v[i + 1] ?? 0) ? (v[i]! * 2 + (v[i - 1] ?? 0) + (v[i + 1] ?? 0)) / 4 : 0; });
  }
  return { kind, points };
}

/**
 * Balanced cut and fill between the envelopes of the steepest allowed grade. The line
 * stays close to the lower one, so a high hill is tunnelled instead of lifting the
 * whole approach onto viaducts.
 */
function profile(terrain: number[], least: number[], s: Standard): number[] {
  const n = terrain.length, g = s.grade * s.step;
  const envelope = (src: number[], sign: 1 | -1): number[] => {
    const e = src.map((v) => v * sign);
    for (let i = 1; i < n; i++) e[i] = Math.max(e[i]!, e[i - 1]! - g);
    for (let i = n - 2; i >= 0; i--) e[i] = Math.max(e[i]!, e[i + 1]! - g);
    return e.map((v) => v * sign);
  };
  const hi = envelope(terrain, 1), lo = envelope(terrain, -1);
  let y = hi.map((v, i) => lo[i]! + Math.min((v - lo[i]!) * 0.45, 5));
  const must = envelope(least, 1);
  for (let r = 0; r < s.smooth; r++) {
    y = y.map((v, i) => Math.max(must[i]!, v * 0.4 + (y[Math.max(0, i - 1)]! + y[Math.min(n - 1, i + 1)]!) * 0.3));
  }
  return y;
}

/** Drop stretches too short to build: tiny tunnels become cuttings, gaps join their bridge. */
function tidy(points: LinePoint[]): void {
  const runs = (visit: (from: number, to: number, bed: number) => void): void => {
    let start = 0;
    for (let i = 1; i <= points.length; i++) {
      if (i < points.length && points[i]!.bed === points[start]!.bed) continue;
      visit(start, i, points[start]!.bed);
      start = i;
    }
  };
  runs((a, z, bed) => { if (bed < 0 && z - a < 6) for (let k = a; k < z; k++) points[k]!.bed = 1; });
  runs((a, z, bed) => {
    const before = points[a - 1]?.bed, after = points[z]?.bed;
    if (bed === 1 && z - a < 3 && before !== undefined && before === after) for (let k = a; k < z; k++) points[k]!.bed = before;
  });
}

function placeStations(routes: readonly Route[], hamlets: readonly Hamlet[]): Station[] {
  const out: Station[] = [];
  for (const route of routes) {
    if (route.kind !== 'rail') continue;
    const p = route.points;
    for (const h of hamlets) {
      let at = -1, best = 1100;
      for (let i = 12; i < p.length - 12; i++) {
        const d = Math.hypot(p[i]!.x - h.x, p[i]!.z - h.z);
        let level = true;
        for (let q = -6; q <= 6; q++) if (p[i + q]!.bed < 1 || Math.abs(p[i + q]!.left) + Math.abs(p[i + q]!.right) > 0) level = false;
        if (d < best && level) { best = d; at = i; }
      }
      if (at < 0 || out.some((o) => Math.hypot(o.x - p[at]!.x, o.z - p[at]!.z) < 2500)) continue;
      const t = tangent(p, at);
      out.push({ x: p[at]!.x, z: p[at]!.z, y: p[at]!.y, dx: t.x, dz: t.z, route, at });
      if (out.length >= 3) return out;
    }
  }
  return out;
}
