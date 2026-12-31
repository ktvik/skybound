import { clamp, lerp, smoothstep } from '@/core/math';
import type { Noise2D } from '@/core/noise';
import { pick, type Rng } from '@/core/random';
import type { Surface } from '@/landscapes';
import { applyHarbour, buildHarbour, harbourGround, type Harbour, type HarbourKind } from '../harbour/plan';
import { FieldMap } from './fieldMap';
import { planPonds, type Pond } from './ponds';
import { LineIndex, PatchedIndex, type LineFinder, type LinePoint } from './polyline';
import { planRivers } from './rivers';
import { planRoutes, STANDARDS, type Route, type RoutePlan, type Station } from './routes';
import type { PlaceMap } from '@/maps/common/map';
import { FEATURE_EXTENT, SurveyGrid, type Ground } from './surveyGrid';

/** How much of each feature a landscape has, 0..1. */
export interface FeatureSpec { rivers: number; ponds: number; roads: number; rail: number; /** What a harbour here would be; drawn by lot if left out. */ harbour?: HarbourKind }
export const NO_FEATURES: FeatureSpec = { rivers: 0, ponds: 0, roads: 0, rail: 0 };

const NONE = -Infinity;
/** How far from streams, and from roads and rails, the ground takes notice of them, m. */
const BANK = 96, VERGE = 50;

/** Water and infrastructure taken from a map instead of planned. */
export interface Mapped { rivers: LinePoint[][]; routes: Route[]; stations: Station[]; map: PlaceMap }

/** Roads and streams through one square of a map, by the number they have everywhere, and what finds the nearest of them. */
export interface SquareLines { rivers: Map<number, LinePoint[]>; routes: Map<number, Route>; river: LineIndex; road: LineIndex }
export const squareLines = (): SquareLines => ({ rivers: new Map(), routes: new Map(), river: new LineIndex(BANK), road: new LineIndex(VERGE) });

/**
 * Water and infrastructure in the area around the launch. Everything is planned on
 * the untouched ground, then `shape` bends the terrain to fit.
 */
export class Features {
  readonly rivers: LinePoint[][];
  readonly ponds: Pond[];
  readonly plan: RoutePlan;
  readonly harbour: Harbour | null;
  private riverIndex: LineFinder;
  private roadIndex: LineFinder;
  private readonly railIndex = new LineIndex(VERGE);
  private readonly squares = new Map<number, SquareLines>();
  /** Goes up whenever roads have come or gone. */
  version = 0;

  constructor(private readonly ground: Ground, private readonly noise: Noise2D, rng: Rng, spec: FeatureSpec, private readonly farm: (x: number, z: number, h: number, slope: number) => number,
    private readonly wood: (x: number, z: number, h: number, slope: number) => number, readonly mapped: Mapped | null = null) {
    const river = new LineIndex(BANK), road = new LineIndex(VERGE);
    this.riverIndex = river; this.roadIndex = road;
    if (mapped) {
      this.rivers = mapped.rivers;
      this.ponds = [];
      this.harbour = null;
      this.plan = { routes: mapped.routes, hamlets: [], stations: mapped.stations };
      for (const r of mapped.rivers) river.add(r);
      for (const r of mapped.routes) (r.kind === 'rail' ? this.railIndex : road).add(r.points);
      const { map } = mapped, here = (x: number, z: number): SquareLines | undefined => this.squares.get(map.square(map.frame.east(x, z), map.frame.north(x, z)));
      if (map.header.tiles) { this.riverIndex = new PatchedIndex((x, z) => here(x, z)?.river); this.roadIndex = new PatchedIndex((x, z) => here(x, z)?.road); }
      return;
    }
    const grid = new SurveyGrid(ground);
    this.rivers = planRivers(grid, ground, noise, spec.rivers, river);
    this.ponds = planPonds(ground, rng, spec.ponds, river);
    this.harbour = spec.roads > 0 ? this.findHarbour(rng, spec.harbour) : null;
    this.plan = planRoutes(grid, ground, rng, spec.roads, spec.rail, river, this.ponds, road, this.railIndex);
  }

  /** Adds the lines of a square that has been fetched, or takes them out. */
  lay(square: number, lines: SquareLines | undefined): void {
    if (lines) this.squares.set(square, lines); else this.squares.delete(square);
    this.version++;
  }
  /** Every road, railway and stream known just now, each once; those that come in squares by their number. */
  known(): { rivers: Map<number, LinePoint[]>; routes: Map<number, Route> } {
    const rivers = new Map(this.rivers.map((r, i) => [-1 - i, r])), routes = new Map(this.plan.routes.map((r, i) => [-1 - i, r]));
    for (const s of this.squares.values()) { s.rivers.forEach((r, k) => rivers.set(k, r)); s.routes.forEach((r, k) => routes.set(k, r)); }
    return { rivers, routes };
  }

  private inside(x: number, z: number): boolean { return !!this.mapped || Math.abs(x) < FEATURE_EXTENT && Math.abs(z) < FEATURE_EXTENT; }

  /** Final ground height given the untouched height `h`. */
  shape(x: number, z: number, h: number): number {
    if (!this.inside(x, z)) return h;
    if (this.harbour) h = applyHarbour(this.harbour, x, z, h, this.noise);
    let bank = Infinity;
    const rd = this.riverIndex.query(x, z), r = this.riverIndex.hit;
    let waterY = NONE;
    if (rd < Infinity && this.mapped) {
      bank = rd - r.w;
      waterY = r.y;
      // In a fall the bed only nicks the rock; the chart's line and the wall never match to the metre.
      if (bank < 3) h = Math.max(h - 1.4, Math.min(h, r.y + (bank < 0 ? -0.35 - 0.5 * (1 - (rd / r.w) ** 2) : bank * 0.4 - 0.2)));
    } else if (rd < Infinity) {
      bank = rd - r.w;
      waterY = r.y;
      if (bank < 0) h = Math.min(h, r.y - (0.35 + 1.6 * (1 - (rd / r.w) ** 2) * clamp(r.w / 6, 0.3, 1.3)));
      else {
        // Cut a valley where the river lies deep, and hold it in where the land is lower.
        const cut = r.y + 0.3 + bank * 0.24 + bank * bank * 0.002;
        const fade = smoothstep(60, 88, bank);
        if (h > cut) h = lerp(cut, h, fade);
        h = Math.max(h, lerp(r.y + 0.3, h, smoothstep(5, 42, bank)));
      }
    }
    for (const p of this.ponds) {
      const sd = p.distance(x, z);
      if (sd < 75) { h = p.shape(sd, h); if (sd < bank) { bank = sd; waterY = p.y; } }
    }
    h = this.bed(this.railIndex, x, z, h, bank, waterY, 0.55);
    return this.bed(this.roadIndex, x, z, h, bank, waterY, this.mapped ? 0.24 : 0.12);
  }

  /** Formation for roads and rails, with cuttings, banks and retaining walls. */
  private bed(index: LineFinder, x: number, z: number, h: number, bank: number, waterY: number, under: number): number {
    if (index.query(x, z) === Infinity) return h;
    const r = index.hit;
    if (r.bed < 0.5) return h;
    const e = r.d - r.w - 1.6;
    const y = r.y - under;
    let out: number;
    if (e <= 0) out = y;
    else {
      const behind = e > 2.6 ? Math.abs(r.wall) : 0;
      out = clamp(h, y - e * 0.55 - (r.wall < 0 ? behind : 0), y + e * 0.8 + (r.wall > 0 ? behind : 0));
      out = lerp(out, h, smoothstep(34, 45, e));
    }
    // Keep channels open under low crossings.
    return waterY > NONE && bank < 4 ? Math.min(out, lerp(h, out, smoothstep(0, 4, bank))) : out;
  }

  /** Level of open fresh water at a point, or -Infinity on land. */
  water(x: number, z: number): number {
    if (!this.inside(x, z)) return NONE;
    if (this.riverIndex.query(x, z) < this.riverIndex.hit.w) return this.riverIndex.hit.y;
    if (this.mapped) return this.mapped.map.water(x, z);
    for (const p of this.ponds) if (p.distance(x, z) < 0) return p.y;
    return NONE;
  }

  /** Metres to the nearest fresh water edge (negative on water). */
  waterDistance(x: number, z: number): number {
    const d = this.riverIndex.query(x, z);
    let best = d === Infinity ? Infinity : d - this.riverIndex.hit.w;
    for (const p of this.ponds) best = Math.min(best, p.distance(x, z));
    return best;
  }

  /** Level of the road surface at a point on it, bridges included, or the ground's own level there. */
  deck(x: number, z: number): number {
    return this.roadIndex.query(x, z) < this.roadIndex.hit.w + 3 ? this.roadIndex.hit.y : NONE;
  }

  /** Metres to the edge of the nearest road or railway. Bridges count unless `onGround`. */
  roadDistance(x: number, z: number, onGround = false): number {
    let best = Infinity;
    for (const i of [this.roadIndex, this.railIndex]) if (i.query(x, z) < Infinity && i.hit.bed > (onGround ? 0.5 : -0.5)) best = Math.min(best, i.hit.d - i.hit.w);
    return best;
  }

  adjustCover(x: number, z: number, out: Surface): void {
    if (!this.inside(x, z)) return;
    if (this.harbour) { const open = 1 - harbourGround(this.harbour, x, z); out.forest *= open; out.farm *= open; out.sand *= open; }
    const w = this.mapped ? 99 : this.waterDistance(x, z);
    if (w < 26) {
      // Alders and willows follow the water.
      out.forest = Math.max(out.forest, 0.34 * smoothstep(3, 7, w) * smoothstep(26, 14, w));
      out.farm *= smoothstep(4, 10, w);
      out.sand = Math.max(out.sand, smoothstep(2.6, 0.4, w) * 0.85);
    }
    const r = this.roadDistance(x, z);
    if (r < 12) out.forest *= smoothstep(4, 12, r);
    if (r < 5) out.farm *= smoothstep(1.5, 4, r);
  }

  clearing(x: number, z: number): number {
    if (!this.inside(x, z)) return 0;
    return Math.max(smoothstep(3.5, 1.5, this.waterDistance(x, z)), smoothstep(8, 5, this.roadDistance(x, z)), this.harbour ? harbourGround(this.harbour, x, z) : 0);
  }

  /** Points along roads within a square, for placing houses. */
  roadside(x: number, z: number, size: number, visit: (p: LinePoint, dx: number, dz: number, kind: string) => void): void {
    for (const route of this.plan.routes) {
      if (route.kind === 'rail') continue;
      const s = STANDARDS[route.kind].step, q = route.points;
      for (let i = 1; i < q.length - 1; i += Math.max(1, Math.round(36 / s))) {
        const p = q[i]!;
        if (p.x < x || p.z < z || p.x >= x + size || p.z >= z + size || p.bed < 1) continue;
        const l = Math.hypot(q[i + 1]!.x - q[i - 1]!.x, q[i + 1]!.z - q[i - 1]!.z) || 1;
        visit(p, (q[i + 1]!.x - q[i - 1]!.x) / l, (q[i + 1]!.z - q[i - 1]!.z) / l, route.kind);
      }
    }
  }

  /** 1 where a whole plot may be farmed: gentle, dry and wanted by the landscape. */
  farmable(x: number, z: number): number {
    const g = this.ground, h = g.height(x, z), e = 70;
    const sx = (g.height(x + e, z) - g.height(x - e, z)) / (2 * e), sz = (g.height(x, z + e) - g.height(x, z - e)) / (2 * e);
    const slope = Math.hypot(sx, sz);
    // Hilltops are left as pasture even when they are level.
    const around = (g.height(x + 430, z) + g.height(x - 430, z) + g.height(x, z + 430) + g.height(x, z - 430)) / 4;
    return smoothstep(42, 26, h - around) * this.farm(x, z, h, 0.02) * smoothstep(0.17, 0.1, slope) * (1 - g.reserved(x, z)) * smoothstep(3, 7, h);
  }

  private map: FieldMap | null = null;
  /** The land under cultivation, worked out on first use. */
  get fields(): Pick<FieldMap, 'at'> {
    if (this.mapped) return { at: (x, z) => (this.roadDistance(x, z, true) > 3 ? this.mapped!.map.farm(x, z) : 0) };
    return (this.map ??= new FieldMap({
      farmable: (x, z) => this.farmable(x, z),
      soil: (x, z) => {
        const g = this.ground, h = g.height(x, z);
        // Shading trees win over crops, as they do in the terrain shader.
        return this.farm(x, z, h, 0.02) * smoothstep(0.42, 0.24, this.wood(x, z, h, 0.02)) * (1 - g.reserved(x, z)) * smoothstep(3, 5, h);
      },
      barrier: (x, z) => Math.min(this.waterDistance(x, z), this.roadDistance(x, z, true)),
    }));
  }

  private findHarbour(rng: Rng, wanted?: HarbourKind): Harbour | null {
    const { ground } = this;
    let best: [x: number, z: number, dx: number, dz: number] | null = null, score = Infinity;
    for (let i = 0; i < 900; i++) {
      const x = (rng() - 0.5) * 9600, z = (rng() - 0.5) * 9600;
      const h = ground.height(x, z);
      if (h < 1.5 || h > 7 || ground.reserved(x, z) > 0) continue;
      for (let a = 0; a < 8; a++) {
        const dx = Math.cos(a * 0.785), dz = Math.sin(a * 0.785);
        if (ground.height(x + dx * 70, z + dz * 70) > -2 || ground.height(x + dx * 230, z + dz * 230) > -6) continue;
        const s = Math.hypot(x, z) + Math.abs(ground.height(x - dx * 60, z - dz * 60) - h) * 260;
        if (s < score) {
          // Walk to the water's edge.
          let q = 0;
          while (q < 70 && ground.height(x + dx * q, z + dz * q) > 0.6) q += 2;
          score = s;
          best = [x + dx * q, z + dz * q, dx, dz];
        }
      }
    }
    if (!best || score >= 9000) return null;
    const kind = wanted ?? pick(rng, ['town', 'marina', 'fishing', 'fishing', 'outport'] as const);
    return buildHarbour(kind, ...best, rng);
  }
}
