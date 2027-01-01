import * as THREE from 'three';
import { geometryOf } from '@/core/three';
import { TAU } from '@/core/math';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Slices } from '@/core/slices';
import type { PlaceMap, WaterPoint, WaterVisit } from '@/maps/common/map';
import { paint, worldMaterial } from '@/models/kit/worldMaterial';
import { box } from '@/models/kit/simple';
import { waterMaterial } from '../water';
import { tangent, type LinePoint } from './polyline';
import { surfaceMaterial } from './surfaceMaterial';
import { STANDARDS, type Route, type RouteKind } from './routes';
import type { Features } from './index';

/** Collects quads into one geometry; each corner carries colour and surface coordinates. */
class Strip {
  readonly pos: number[] = [];
  readonly uv: number[] = [];
  readonly col: number[] = [];
  private readonly c = new THREE.Color();
  quad(a: number[], b: number[], c: number[], d: number[], hex: number, uv: number[] = [0, 0, 1, 0, 0, 1, 1, 1]): void {
    this.c.setHex(hex);
    const p = [a, b, c, d];
    for (const i of [0, 2, 1, 1, 2, 3]) {
      this.pos.push(...p[i]!);
      this.uv.push(uv[i * 2]!, uv[i * 2 + 1]!);
      this.col.push(this.c.r, this.c.g, this.c.b);
    }
  }
  build(): THREE.BufferGeometry {
    return geometryOf({ position: [this.pos, 3], uv: [this.uv, 2], color: [this.col, 3] });
  }
}

const CONCRETE = 0x9b978d, STONE = 0x918b80, DARK = 0x101213, STEEL = 0x5c6a6d;
const KIND: Record<RouteKind, number> = { road: 0, track: 1, rail: 2 };

/** Whether a stretch that begins here is to be built. */
type Mine = (p: LinePoint) => boolean;
/** How far piers go into the ground, m: it may be known only roughly when they are built. */
const DEEP = 9;
const all: Mine = () => true;
/** Numbers of the surface in one mesh, at most; more of them are easier to leave out of the picture. */
const FULL = 60000;

/** Roads, rails, bridges and streams of one square of a map, a little at a time. A line that goes on into the next square is built up to there. */
export function* buildSquare(rivers: Iterable<LinePoint[]>, routes: Iterable<Route>, height: (x: number, z: number) => number, mine: Mine, group: THREE.Group): Slices {
  let surface = new Strip(), solid = new Strip(), parts: THREE.BufferGeometry[] = [];
  const flush = (): void => { finishParts(group, surface, solid, parts); surface = new Strip(); solid = new Strip(); parts = []; };
  for (const r of routes) {
    buildRoute(r, surface, solid, parts, height, mine);
    if (surface.pos.length + solid.pos.length > FULL) { yield; flush(); }
    yield;
  }
  flush();
  yield;
  let water = new Water(2.4);
  for (const r of rivers) { stream(water, r, true, mine); if (water.size > FULL / 2) { yield; group.add(water.build(true)); water = new Water(2.4); } yield; }
  if (!water.empty) group.add(water.build(true));
}

/** Lakes and broad rivers of one square, from the map's own cells. */
export function* squareWater(map: PlaceMap, square: number): Generator<void, THREE.Mesh | null, void> {
  const water = new Water(2.4);
  yield* map.waterIn(square, water.cell(map));
  return water.empty ? null : water.build(true);
}

function finishParts(group: THREE.Group, surface: Strip, solid: Strip, parts: THREE.BufferGeometry[]): void {
  if (surface.pos.length) group.add(new THREE.Mesh(surface.build(), surfaceMaterial));
  if (solid.pos.length) { const g = solid.build(); g.deleteAttribute('uv'); parts.push(g); }
  if (parts.length) group.add(new THREE.Mesh(mergeGeometries(parts.map((p) => (p.index ? p.toNonIndexed() : p)))!, structureMaterial));
}

/** Meshes for rivers, ponds, road and rail surfaces, bridges, walls and tunnel mouths. */
export function buildStructures(f: Features, height: (x: number, z: number) => number): THREE.Group {
  const group = new THREE.Group();
  group.add(waterMesh(f));
  if (f.mapped) group.add(waterMesh(f, 'streams'));
  const surface = new Strip(), solid = new Strip();
  const parts: THREE.BufferGeometry[] = [];
  if (!f.mapped?.map.header.tiles) for (const r of f.plan.routes) buildRoute(r, surface, solid, parts, height);
  const known = f.mapped ? platforms(f.mapped.map, f.plan.stations) : { parts: [], near: () => false };
  parts.push(...known.parts);
  for (const s of f.plan.stations) if (!known.near(s)) parts.push(station(s, !!f.mapped));
  finishParts(group, surface, solid, parts);
  return group;
}

/** Walls and decks are seen from both sides. */
export const structureMaterial = worldMaterial.clone();
structureMaterial.uniforms = worldMaterial.uniforms;
structureMaterial.side = THREE.DoubleSide;

/** Runs of a route that go over a bridge long enough to have piers. */
function spans(p: readonly LinePoint[]): { from: number; to: number; length: number; at: number[] }[] {
  const out: { from: number; to: number; length: number; at: number[] }[] = [];
  for (let i = 0; i < p.length - 1; i++) {
    if (p[i]!.bed !== 0) continue;
    const from = i, at = [0];
    while (i < p.length - 1 && p[i]!.bed === 0) { const a = p[i]!, b = p[i + 1]!; at.push(at.at(-1)! + Math.hypot(b.x - a.x, b.z - a.z)); i++; }
    if (at.at(-1)! > 55) out.push({ from, to: i, length: at.at(-1)!, at });
  }
  return out;
}

/** Concrete beam bridge: a girder that deepens towards slender piers, a low kerb and open railings. */
function beamBridge(p: readonly LinePoint[], run: ReturnType<typeof spans>[number], solid: Strip, parts: THREE.BufferGeometry[], height: (x: number, z: number) => number): void {
  const n = Math.max(2, Math.round(run.length / 37)), long = run.length / n, steps = Math.ceil(run.length / 3);
  const at = (s: number): { x: number; y: number; z: number; tx: number; tz: number; w: number } => {
    let k = 0;
    while (k < run.at.length - 2 && run.at[k + 1]! < s) k++;
    const a = p[run.from + k]!, b = p[run.from + k + 1]!, l = run.at[k + 1]! - run.at[k]! || 1, t = (s - run.at[k]!) / l, ta = tangent(p, run.from + k), tb = tangent(p, run.from + k + 1), tx = ta.x + (tb.x - ta.x) * t, tz = ta.z + (tb.z - ta.z) * t, m = Math.hypot(tx, tz) || 1;
    return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t, tx: tx / m, tz: tz / m, w: a.w };
  };
  const corner = (q: ReturnType<typeof at>, o: number, y: number): number[] => [q.x - q.tz * o, q.y + y, q.z + q.tx * o];
  const deep = (s: number): number => 1.15 + Math.min(1.7, long * 0.045) * Math.abs(Math.cos((s / long) * Math.PI)) ** 3;
  for (let i = 0; i < steps; i++) {
    const s0 = (run.length * i) / steps, s1 = (run.length * (i + 1)) / steps, a = at(s0), b = at(s1), da = deep(s0), db = deep(s1), o = a.w + 0.75, g = a.w * 0.62;
    const face = (o0: number, y0: number, o1: number, y1: number, y2: number, y3: number, hex: number): void => solid.quad(corner(a, o0, y0), corner(a, o1, y1), corner(b, o0, y2), corner(b, o1, y3), hex);
    face(-o, 0.02, o, 0.02, 0.02, 0.02, CONCRETE);
    for (const m of [-1, 1]) {
      face(m * o, -0.32, m * o, 0.28, -0.32, 0.28, CONCRETE); face(m * (o - 0.25), 0.02, m * (o - 0.25), 0.28, 0.02, 0.28, CONCRETE); face(m * (o - 0.25), 0.28, m * o, 0.28, 0.28, 0.28, CONCRETE);
      face(m * o, -0.32, m * g, -0.5, -0.32, -0.5, CONCRETE); face(m * g, -0.5, m * g, -da, -0.5, -db, CONCRETE);
      for (const y of [0.55, 0.82, 1.08]) face(m * (o - 0.1), y, m * (o - 0.1), y + 0.07, y, y + 0.07, STEEL);
      solid.quad(corner(a, m * (o - 0.1), 0.28), corner(a, m * (o - 0.1), 1.12), corner({ ...a, x: a.x + a.tx * 0.08, z: a.z + a.tz * 0.08 }, m * (o - 0.1), 0.28), corner({ ...a, x: a.x + a.tx * 0.08, z: a.z + a.tz * 0.08 }, m * (o - 0.1), 1.12), STEEL);
    }
    face(-g, -da, g, -da, -db, -db, CONCRETE);
  }
  for (let k = 1; k < n; k++) {
    const q = at(k * long), ground = height(q.x, q.z), top = q.y - deep(k * long), h = top - ground + DEEP;
    if (h < DEEP + 1.5) continue;
    parts.push(box(q.w * 1.15, h, Math.min(1.5, 0.7 + h * 0.03), 0, 0, 0, CONCRETE).rotateY(Math.atan2(q.tx, q.tz)).translate(q.x, ground - DEEP + h / 2, q.z));
    if (ground < -0.5) parts.push(box(q.w * 1.7, 2.4, 3.2, 0, 0, 0, 0x7f7b72).rotateY(Math.atan2(q.tx, q.tz)).translate(q.x, 0.1, q.z));
  }
}

function buildRoute(route: Route, surface: Strip, solid: Strip, parts: THREE.BufferGeometry[], height: (x: number, z: number) => number, mine = all): void {
  const p = route.points, kind = KIND[route.kind], s = STANDARDS[route.kind];
  let along = 0;
  const beams = route.kind === 'road' ? spans(p) : [];
  for (const r of beams) if (mine(p[r.from]!)) beamBridge(p, r, solid, parts, height);
  const edge = (q: LinePoint, i: number, o: number, y: number): number[] => {
    const t = tangent(p, i);
    return [q.x - t.z * o, q.y + y, q.z + t.x * o];
  };
  for (let i = 0; i < p.length - 1; i++) {
    const a = p[i]!, b = p[i + 1]!;
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    if (!mine(a)) { along += len; continue; }
    const w = a.w, plain = route.plain ? 120 : 0, tunnel = a.bed < 0;
    if (!tunnel) {
      // uv.x: metres from the centre plus 20 per kind; uv.y: metres along.
      const u = kind * 40 + plain;
      surface.quad(edge(a, i, -w, 0.05), edge(a, i, w, 0.05), edge(b, i + 1, -w, 0.05), edge(b, i + 1, w, 0.05), 0xffffff, [u - w, along, u + w, along, u - w, along + len, u + w, along + len]);
    }
    if (a.bed === 0 && !beams.some((r) => i >= r.from && i < r.to)) {
      const o = w + 0.7, deck = route.kind === 'track' ? 0x7b6750 : CONCRETE;
      solid.quad(edge(a, i, -o, 0.02), edge(a, i, o, 0.02), edge(b, i + 1, -o, 0.02), edge(b, i + 1, o, 0.02), deck);
      solid.quad(edge(a, i, -o, -1.1), edge(a, i, o, -1.1), edge(b, i + 1, -o, -1.1), edge(b, i + 1, o, -1.1), deck);
      for (const side of [-1, 1]) {
        solid.quad(edge(a, i, side * o, -1.1), edge(a, i, side * o, 0.95), edge(b, i + 1, side * o, -1.1), edge(b, i + 1, side * o, 0.95), route.kind === 'rail' ? STEEL : deck);
      }
      const ground = height(a.x, a.z);
      if (i % 2 === 0 && a.y - ground > 3.2) {
        const t = tangent(p, i), h = a.y - 1 - ground + DEEP;
        parts.push(box(w * 1.7, h, 1.5, 0, 0, 0, deck).rotateY(Math.atan2(t.x, t.z)).translate(a.x, ground - DEEP + h / 2, a.z));
      }
    }
    for (const side of [-1, 1] as const) {
      const ha = side < 0 ? a.left : a.right, hb = side < 0 ? b.left : b.right;
      if (a.bed < 1 || Math.abs(ha) + Math.abs(hb) < 0.6) continue;
      const o = side * (w + 1.75), t = side * (w + 2.25);
      const base = (h: number): number => (h >= 0 ? -0.8 : h - 1.2), top = (h: number): number => (h >= 0 ? h + 0.5 : 0.55);
      solid.quad(edge(a, i, o, base(ha)), edge(a, i, o, top(ha)), edge(b, i + 1, o, base(hb)), edge(b, i + 1, o, top(hb)), STONE);
      solid.quad(edge(a, i, o, top(ha)), edge(a, i, t, top(ha)), edge(b, i + 1, o, top(hb)), edge(b, i + 1, t, top(hb)), CONCRETE);
      solid.quad(edge(a, i, t, base(ha)), edge(a, i, t, top(ha)), edge(b, i + 1, t, base(hb)), edge(b, i + 1, t, top(hb)), STONE);
    }
    // Tunnel mouths face the open side.
    const next = b.bed < 0;
    const enter = !tunnel && next, leave = tunnel && !next;
    if (enter || leave) portal(solid, enter ? a : b, enter ? i : i + 1, p, enter ? 1 : -1, s.half + 1.3, route.kind === 'rail' ? 6.8 : 5.4);
    along += len;
  }
}

function portal(out: Strip, q: LinePoint, i: number, line: readonly LinePoint[], into: number, half: number, rise: number): void {
  const t = tangent(line, i);
  // Stand slightly inside the hill so the slope closes around it.
  const at = (o: number, y: number, depth: number): number[] => [q.x - t.z * o + t.x * into * (6 + depth), q.y + y, q.z + t.x * o + t.z * into * (6 + depth)];
  const W = half + 9, H = rise + 6, N = 12;
  const arch = (k: number): [number, number] => {
    const a = Math.PI * (k / N);
    return [-Math.cos(a) * half, rise - half + Math.sin(a) * half];
  };
  // Headwall around the arch.
  out.quad(at(-W, -2, 0), at(-half, -2, 0), at(-W, H, 0), at(-half, H, 0), STONE);
  out.quad(at(half, -2, 0), at(W, -2, 0), at(half, H, 0), at(W, H, 0), STONE);
  for (let k = 0; k < N; k++) {
    const [x0, y0] = arch(k), [x1, y1] = arch(k + 1);
    out.quad(at(x0, y0, 0), at(x1, y1, 0), at(x0, H, 0), at(x1, H, 0), STONE);
    // Raised ring and the dark bore behind it.
    out.quad(at(x0, y0, -0.35), at(x1, y1, -0.35), at(x0 * 1.13, y0 * 1.1, -0.35), at(x1 * 1.13, y1 * 1.1, -0.35), CONCRETE);
    out.quad(at(x0, y0, -0.35), at(x1, y1, -0.35), at(x0, y0, 5), at(x1, y1, 5), 0x2a2927);
    out.quad(at(x0, -1, 5), at(x1, -1, 5), at(x0, y0, 5), at(x1, y1, 5), DARK);
  }
  for (const s of [-1, 1]) out.quad(at(s * half, -1, -0.35), at(s * half, -1, 5), at(s * half, rise - half, -0.35), at(s * half, rise - half, 5), 0x2a2927);
  out.quad(at(-W, H, -0.4), at(W, H, -0.4), at(-W, H, 1.2), at(W, H, 1.2), CONCRETE);
}

/** Collects the surface of fresh water. */
class Water {
  private readonly pos: number[] = [];
  private readonly flow: number[] = [];
  constructor(private readonly kind: number) {}
  get empty(): boolean { return !this.pos.length; }
  get size(): number { return this.pos.length; }
  push(x: number, y: number, z: number, across = 0, along = 0, rough = 0, kind = 0): void { this.pos.push(x, y, z); this.flow.push(across, along, rough, kind); }
  streaming(x: number, y: number, z: number, across: number, along: number, rough: number): void { this.push(x, y, z, across, along, rough, this.kind); }
  /** Takes patches from the map. */
  cell(map: PlaceMap): WaterVisit {
    const { frame } = map, at = ([e, n, h, sea = 0]: WaterPoint): void => this.push(frame.x(e, n), h, frame.z(e, n), 0, sea);
    return (p) => { for (let i = 2; i < p.length; i++) { at(p[0]!); at(p[i - 1]!); at(p[i]!); } };
  }
  /** @param cull whether it can be left out when it is behind the camera. */
  build(cull = false): THREE.Mesh {
    const g = geometryOf({ position: [this.pos, 3], aFlow: [this.flow, 4] }, undefined, false), m = new THREE.Mesh(g, waterMaterial());
    if (cull) { g.computeBoundingSphere(); g.boundingSphere!.radius += 10; } else m.frustumCulled = false;
    return m;
  }
}

function stream(out: Water, r: readonly LinePoint[], mapped: boolean, mine = all): void {
  let along = 0;
  for (let i = 0; i < r.length - 1; i++) {
    const a = r[i]!, b = r[i + 1]!, len = Math.hypot(b.x - a.x, b.z - a.z);
    if (!mine(a)) { along += len; continue; }
    const ta = tangent(r, i), tb = tangent(r, i + 1), wa = a.w + 0.8, wb = b.w + 0.8;
    const most = mapped ? 0.3 : 1, ra = Math.min(most, (Math.max(0, (r[Math.max(0, i - 1)]!.y - b.y) / (2 * len)) - 0.035) * 8), rb = Math.min(most, (Math.max(0, (a.y - r[Math.min(r.length - 1, i + 2)]!.y) / (2 * len)) - 0.035) * 8);
    const A = (s: number): void => out.streaming(a.x - ta.z * s * wa, a.y, a.z + ta.x * s * wa, s * wa, along, ra);
    const B = (s: number): void => out.streaming(b.x - tb.z * s * wb, b.y, b.z + tb.x * s * wb, s * wb, along + len, rb);
    A(-1); A(1); B(-1); A(1); B(1); B(-1);
    along += len;
  }
}

function waterMesh(f: Features, only?: 'streams'): THREE.Mesh {
  const out = new Water(f.mapped ? 2.4 : 2);
  for (const r of only === 'streams' || !f.mapped ? f.rivers : []) stream(out, r, !!f.mapped);
  if (f.mapped && only !== 'streams') f.mapped.map.waterCells(out.cell(f.mapped.map));
  for (const p of f.ponds) {
    const n = 48, at = (k: number): void => {
      const a = (k / n) * TAU, r = p.radius(a) + 1;
      out.push(p.x + Math.cos(a) * r, p.y, p.z + Math.sin(a) * r);
    };
    for (let i = 0; i < n; i++) { out.push(p.x, p.y, p.z); at(i + 1); at(i); }
  }
  return out.build();
}

/** Platforms as drawn on the map, a step above the rails, with a pale edge. */
function platforms({ header, frame }: PlaceMap, stations: Features['plan']['stations']): { parts: THREE.BufferGeometry[]; near(s: { x: number; z: number }): boolean } {
  const parts: THREE.BufferGeometry[] = [], spots: { x: number; z: number }[] = [];
  for (const [e, n] of header.platforms ?? []) {
    const p = e.map((v, i) => frame.spot(v, n[i]!)), s = stations.reduce((a, b) => (Math.hypot(b.x - p[0]!.x, b.z - p[0]!.z) < Math.hypot(a.x - p[0]!.x, a.z - p[0]!.z) ? b : a)), shape = p.map((q) => new THREE.Vector2(q.x, -q.z));
    if (THREE.ShapeUtils.area(shape) < 0) shape.reverse();
    const make = (top: number, deep: number, hex: number, line: THREE.Vector2[]): THREE.BufferGeometry => paint(new THREE.ExtrudeGeometry(new THREE.Shape(line), { depth: deep, bevelEnabled: false }).rotateX(-Math.PI / 2).translate(0, s.y + top - deep, 0), hex);
    const c = shape.reduce((a, q) => a.add(q), new THREE.Vector2()).multiplyScalar(1 / shape.length);
    parts.push(make(0.8, 1.6, 0xd9d2bd, shape), make(0.82, 0.3, 0xa09c93, shape.map((q) => { const d = q.clone().sub(c); return q.clone().sub(d.multiplyScalar(0.3 / d.length())); })));
    spots.push(p[0]!);
  }
  return { parts, near: (s) => spots.some((q) => Math.hypot(q.x - s.x, q.z - s.z) < 320) };
}

/** With `bare`, only the platform: at real places the buildings come from the map. */
function station(s: Features['plan']['stations'][number], bare: boolean): THREE.BufferGeometry {
  const l = s.minor ? 40 : bare ? 180 : 92;
  const parts = [box(3.2, 1.5, l, 5.4, 0.15, 0, 0xa9a59b), box(0.25, 0.04, l, 4.1, 0.93, 0, 0xe9d9a0)];
  if (!bare) parts.push(
    box(6, 4.4, 17, 11.5, 2, 4, 0xb8873a), box(7.4, 0.5, 18.6, 11.5, 4.4, 4, 0x3b3a3b), box(4.6, 1.6, 18, 11.5, 5.2, 4, 0x3b3a3b),
    box(3, 0.2, 13, 6.2, 3.7, 4, 0x3b3a3b), box(0.18, 3, 0.18, 5.2, 2.3, -2, 0x3b3a3b), box(0.18, 3, 0.18, 5.2, 2.3, 10, 0x3b3a3b),
  );
  if (!bare) for (let i = 0; i < 5; i++) parts.push(box(0.1, 1.5, 1.1, 8.46, 2.4, -2.5 + i * 3.2, 0x24303a));
  return mergeGeometries(parts)!.rotateY(Math.atan2(s.dx, s.dz)).translate(s.x, s.y, s.z);
}
