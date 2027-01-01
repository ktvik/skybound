import * as THREE from 'three';
import { disposeTree } from '@/core/three';
import { whole, Worklist, type Slices } from '@/core/slices';
import { hash2, hashText, mulberry32 } from '@/core/random';
import { GROWN, packs, type Pack, type Plane } from '@/maps/common/pack';
import { land, sources, SPOT } from '@/maps/live';
import type { PlaceMap } from '@/maps/common/map';
import { neighbourhoods, only, share, type ListKey, type Lists, type Share } from '@/maps/common/shares';
import { laySquare, liftSquare } from './ground/squareLines';
import { buildSquare, squareWater } from './features/structures';
import type { HeightField } from './heightField';
import type { Layer, LayerContext, LayerModule } from './layer';

/** Fine ground is fetched this close to the player and let go again a bit further out; things standing on the map can be seen as far as `FAR`, m. */
const FETCH = 8500, KEEP = 2500, FAR = 20000;
/** Seconds of flight the window lies ahead, and files under way at one time. */
const AHEAD = 20, LANES = 3;
/** The real country, as it is fetched while one flies: coarse out to here, as well as it is known this close by, and how close one must be for it to be waited for, m. */
const SIGHT = 12000, CLOSE = 3000, UNDER = 900, LIVE_LANES = 8;
/** Seconds before what could not be had is asked for again. */
const AGAIN = 15;
/** Most that is waited for what is close before a flight, ms. */
const PATIENCE = 15000;
/** New ground is not put in under somebody who is closer to it than this, m, so that it never rises into him. */
const CLEAR = 40;
/** The finest ground is for those who fly lower than this over it, and moves along in such steps, m. */
const LOW = 700, STEP = 320;
type Grade = 0 | 1 | 2;

type Detail = 'near' | 'far';
interface Square {
  /** Middle in the game's coordinates. */
  x: number; z: number;
  state: 'away' | 'coming' | 'here';
  /** How well its ground is known, and when to ask again for what was missing, s; only for real country that is fetched on the way. */
  grade: Grade; asking: boolean; again: number; returns: number; /** Better ground that waits until the player is well clear of it. */ held: { pack: Pack; grade: Grade } | null;
  /** Lines and water, once fetched. */
  ground: THREE.Group | null;
  /** Lakes as the coarse map has them, for as long as the square is not here. */
  lakes: THREE.Mesh | null;
  layers: Layer[];
  detail: Detail | null;
  wanted: Detail | null;
}
interface Hooks {
  /** The ground has changed inside a square. */
  ground(touches: (x: number, z: number, size: number) => boolean): void;
  /** The same news for whoever keeps a ground of his own. Comes before `ground`. */
  laid(square: number, here: boolean, pack?: Pack): void;
  /** The finest ground has been laid somewhere else. */
  patched(p: Plane): void;
  /** New things to be drawn. */
  added(o: THREE.Object3D): void;
}

/** Keeps the squares of a large map in place round the player: fetches ahead, builds a little at a time, and lets go behind. */
export class Squares {
  readonly group = new THREE.Group();
  private readonly list: Square[];
  private readonly jobs = new Worklist();
  private readonly map: PlaceMap;
  private readonly side: number;
  private readonly count: number;
  private readonly lists: Map<number, Lists>;
  /** Houses come in files of their own for several squares each: whether they are here, or on their way. */
  private readonly houses = new Map<number, 'coming' | 'here'>();
  private coming = 0;
  private failed = 0;
  private clock = 0;
  private closed = false;
  private readonly before = new THREE.Vector3(NaN);
  private readonly speed = new THREE.Vector3();
  /** Fetched from the map services on the way, instead of from files. */
  private readonly live: boolean;
  private time = 0;
  private settling = false;
  private look = 0;
  /** Squares whose houses are known one by one. */
  private readonly exact = new Set<number>();
  private readonly focus = new THREE.Vector3();

  constructor(private readonly ctx: Omit<LayerContext, 'rng'>, private readonly modules: readonly LayerModule[], private readonly seed: number, private readonly hooks: Hooks) {
    this.map = ctx.field.map!;
    const { side, count } = this.map.header.tiles!, { frame, reach } = this.map;
    this.side = side; this.count = count;
    this.live = land.on && this.map.module.pack.startsWith(GROWN);
    if (this.live) this.map.patch(null);
    this.list = Array.from({ length: count * count }, (_, k) => {
      const e = ((k % count) + 0.5) * side - reach, n = (Math.floor(k / count) + 0.5) * side - reach, lakes = whole(squareWater(this.map, k));
      if (lakes) this.group.add(lakes);
      return { x: frame.x(e, n), z: frame.z(e, n), state: 'away', grade: 0, asking: false, again: 0, returns: 0, held: null, ground: null, lakes, layers: [], detail: null, wanted: null };
    });
    this.lists = share(this.map, this.map.header);
  }

  /** From a point to the nearest edge of a square, m; 0 inside. */
  private distance(s: Square, x: number, z: number): number {
    const { frame } = this.map, de = Math.abs(frame.east(x, z) - frame.east(s.x, s.z)), dn = Math.abs(frame.north(x, z) - frame.north(s.x, s.z)), h = this.side / 2;
    return Math.hypot(Math.max(0, de - h), Math.max(0, dn - h));
  }

  update(dt: number, camera: THREE.Vector3, ms: number): void {
    const { before, speed, focus } = this;
    if (dt > 0 && before.x === before.x) speed.lerp(focus.copy(camera).sub(before).divideScalar(dt).clampLength(0, 90), Math.min(1, dt * 0.5));
    before.copy(camera);
    this.time += dt;
    // Those that do not answer are asked for a sign of life now and then, and the gaps are filled when they are back.
    if (this.live && !sources.usable && this.time > this.look) { this.look = this.time + 8; sources.check(); }
    if ((this.clock -= dt) <= 0) { this.clock = 0.25; this.plan(focus.copy(speed).multiplyScalar(AHEAD).add(camera), camera); }
    this.jobs.work(ms);
    this.list.forEach((s) => s.layers.forEach((l) => l.update(dt, camera)));
  }

  /** Waits until everything round a point is fetched and built. */
  async settle(p: THREE.Vector3, progress: (v: number) => void = () => undefined): Promise<void> {
    this.speed.set(0, 0, 0); this.before.set(NaN, 0, 0);
    this.failed = 0;
    this.settling = true;
    let most = 1;
    const began = performance.now();
    for (let quiet = 0; quiet < 2 && !this.closed; ) {
      // Real country that is slow to come can be waited for in the air.
      if (this.live && performance.now() - began > PATIENCE && (performance.now() - began > 2 * PATIENCE || !this.list.some((s) => s.state !== 'here' && this.distance(s, p.x, p.z) < UNDER))) break;
      this.plan(p, p);
      this.jobs.work(30);
      // Real country goes on coming while one flies; only what is close is waited for.
      const missing = (s: Square): boolean => this.live ? (s.state !== 'here' || s.asking && s.grade < 2) && this.distance(s, p.x, p.z) < UNDER || s.state !== 'here' && this.distance(s, p.x, p.z) < 6500 : s.state === 'away' && this.distance(s, p.x, p.z) < FETCH;
      const left = (this.live ? 0 : this.coming * 4) + this.jobs.pending + this.list.filter(missing).length * 4;
      most = Math.max(most, left);
      progress(1 - left / most);
      quiet = left ? 0 : quiet + 1;
      if (this.failed > 12) { this.settling = false; throw new Error('Squares of the map could not be fetched'); }
      await new Promise((r) => setTimeout(r, this.jobs.pending ? 0 : 15));
    }
    this.settling = false;
  }

  hit(p: THREE.Vector3, radius: number): boolean {
    return this.list.some((s) => s.layers.length > 0 && this.distance(s, p.x, p.z) < 600 && s.layers.some((l) => l.hit?.(p, radius)));
  }

  dispose(): void {
    this.closed = true;
    if (this.live) this.map.patch(null);
    this.jobs.clear();
    for (const s of this.list) { s.layers.forEach((l) => l.dispose?.()); this.map.lay(this.list.indexOf(s), undefined); }
    disposeTree(this.group);
    this.group.clear();
  }

  // ---------------------------------------------------------------- what is wanted

  /** @param focus where the player is heading, `at` where he is. */
  private plan(focus: THREE.Vector3, at: THREE.Vector3): void {
    const near = (s: Square): number => Math.min(this.distance(s, focus.x, focus.z), this.distance(s, at.x, at.z)), order = this.list.map((s, k) => ({ s, k, d: near(s) })).sort((a, b) => a.d - b.d);
    // From high up the finest ground looks no different.
    const high = this.live ? Math.max(0, at.y - this.ctx.field.top(at.x, at.z) - 500) : 0;
    for (const { s, k, d } of order) {
      if (this.live) { this.follow(s, k, d, high); continue; }
      if (s.state === 'away' && d < FETCH && this.coming < LANES) this.fetch(s, k);
      if (s.state === 'here' && d > FETCH + KEEP) this.leave(s, k);
    }
    if (this.live && !this.settling) this.closeUp(at);
    const { group } = this.map.header.tiles!, wide = Math.ceil(this.count / group);
    for (const { k, d } of order) {
      const g = Math.floor(Math.floor(k / this.count) / group) * wide + Math.floor((k % this.count) / group);
      if (d < FAR && !this.houses.has(g) && this.coming < LANES) this.fetchHouses(g, wide);
      if (d >= FAR && this.list[k]!.detail) this.swap(k, null, 3);
      if (d >= FAR || this.houses.get(g) !== 'here') continue;
      // Close up, things need the exact ground all round them, also just over the border.
      this.swap(k, this.settled(k) ? 'near' : 'far', d < 3000 ? 1 : 2);
    }
  }

  /** Real country: the coarse first, then the fine, and once more where something was missing. */
  private follow(s: Square, k: number, d: number, high: number): void {
    if (s.state === 'here' && d > SIGHT + KEEP) { if (!s.asking) this.leave(s, k); return; }
    if (s.held) { if (this.settling || d > 250 || this.clear(s.held.pack)) { const { pack, grade } = s.held; s.held = null; this.jobs.add(this.land(s, k, pack, grade), 0); } return; }
    if (d > (this.settling ? 6500 : SIGHT) || s.asking || this.coming >= LIVE_LANES) return;
    const here = s.state === 'here', close = d < UNDER || here && !this.settling && Math.hypot(d, high) < CLOSE, want: Grade = close ? 2 : 1;
    if (here && (s.again ? s.again > this.time && s.returns === sources.returns || !sources.usable : s.grade >= want)) return;
    s.asking = true; s.returns = sources.returns;
    if (!here) s.state = 'coming';
    void this.get(this.map.file(k) + (want === 2 ? '+' : '')).then((p) => {
      if (this.closed) return;
      if (!p) { s.asking = false; if (!here) s.state = 'away'; s.again = this.time + AGAIN; return; }
      const live = p.header.live!, { grade } = live;
      s.again = live.short ? this.time + AGAIN : 0;
      // Never back to something coarser, and not the same once more.
      if (here && (grade < s.grade || grade === s.grade && grade < 2)) { s.asking = false; return; }
      if (here) s.held = { pack: p, grade }; else this.jobs.add(this.land(s, k, p, grade), d < UNDER ? 0 : 1);
    }).catch((e: unknown) => { console.warn(e); s.asking = false; s.again = this.time + AGAIN; if (!here) s.state = 'away'; });
  }
  /** Whether the player is well above this ground, and above what is there now. */
  private clear(p: Pack): boolean {
    const at = this.before, { frame } = this.map, g = p.planes.get('ground');
    if (!g || at.y !== at.y || at.y - this.ctx.field.top(at.x, at.z) < CLEAR) return false;
    const u = Math.floor(((frame.east(at.x, at.z) - g.e) / g.side + 0.5) * g.n), v = Math.floor((0.5 - (frame.north(at.x, at.z) - g.north) / g.side) * g.n), r = Math.ceil(70 / (g.side / g.n));
    for (let j = Math.max(0, v - r); j <= Math.min(g.n - 1, v + r); j++) for (let i = Math.max(0, u - r); i <= Math.min(g.n - 1, u + r); i++) if (at.y - g.data[j * g.n + i]! < CLEAR) return false;
    return true;
  }
  private *land(s: Square, k: number, p: Pack, grade: Grade): Slices {
    try { yield* this.arrive(s, k, p); s.grade = grade; } catch (e) { console.warn('A square was given up:', e); s.again = this.time + AGAIN; if (s.state === 'coming') s.state = 'away'; }
    s.asking = false;
  }

  /** Right round the player the ground is known every other metre. Water and shores stay as they are in the squares. */
  private closeUp(at: THREE.Vector3): void {
    if (this.time < this.spotAgain || this.spotting || at.y - this.ctx.field.top(at.x, at.z) > LOW) return;
    const { frame, module: { survey } } = this.map, e = Math.round(frame.east(at.x, at.z) / STEP) * STEP, n = Math.round(frame.north(at.x, at.z) / STEP) * STEP, old = this.spot;
    if (old && Math.max(Math.abs(old.e - frame.east(at.x, at.z)), Math.abs(old.n - frame.north(at.x, at.z))) < STEP * 0.8) return;
    // It lies on top of fine squares only.
    for (const u of [-1, 1]) for (const v of [-1, 1]) if (this.list[this.map.square(e + (u * SPOT) / 2, n + (v * SPOT) / 2)]?.grade !== 2) return;
    this.spotting = true;
    land.spot(survey.e + e - SPOT / 2, survey.n + n - SPOT / 2).then((p) => { if (!this.closed) this.jobs.add(this.trySharpen(e, n, p), 0); }, () => { this.spotting = false; this.spotAgain = this.time + AGAIN; });
  }
  private spot: { e: number; n: number } | null = null;
  private spotting = false;
  private spotAgain = 0;
  private *trySharpen(...a: Parameters<Squares['sharpen']>): Slices { try { yield* this.sharpen(...a); } catch (e) { console.warn('The finest ground was given up:', e); this.spotting = false; this.spotAgain = this.time + AGAIN; } }
  private *sharpen(e: number, n: number, { h, dry, n: w }: Awaited<ReturnType<typeof land.spot>>): Slices {
    const { map, map: { frame } } = this, cell = SPOT / w, old = this.spot, data = new Float32Array(h.length);
    for (let j = 0, k = 0; j < w; j++) {
      for (let i = 0; i < w; i++, k++) {
        const u = e - SPOT / 2 + (i + 0.5) * cell, v = n + SPOT / 2 - (j + 0.5) * cell, t = map.wet(u, v) ? 0 : Math.min(1, Math.max(0, (dry[k]! - 8) / 14));
        if (t === 1) { data[k] = h[k]!; continue; }
        const base = map.coarser(u, v);
        data[k] = t ? base + (h[k]! - base) * t : base;
      }
      if (j % 8 === 7) yield;
    }
    const plane: Plane = { side: SPOT, n: w, e, north: n, data };
    map.patch(plane);
    this.hooks.patched(plane);
    this.spot = { e, n };
    this.spotting = false;
    // Where the old and the new lie over each other, away from their edges, nothing has changed.
    const spots = [this.spot, ...(old ? [old] : [])], off = (o: { e: number; n: number }, x: number, z: number): number => Math.max(Math.abs(frame.east(x, z) - o.e), Math.abs(frame.north(x, z) - o.n));
    this.hooks.ground((x, z, size) => { const r = size * 0.71, u = x + size / 2, v = z + size / 2; return spots.some((o) => off(o, u, v) < SPOT / 2 + r) && !(old && spots.every((o) => off(o, u, v) + r < SPOT / 2 - 62)); });
  }

  private settled(k: number): boolean {
    const i = k % this.count, j = Math.floor(k / this.count);
    for (let v = Math.max(0, j - 1); v <= Math.min(this.count - 1, j + 1); v++) for (let u = Math.max(0, i - 1); u <= Math.min(this.count - 1, i + 1); u++) if (this.list[v * this.count + u]!.state !== 'here') return false;
    return true;
  }

  private async get(name: string): Promise<Pack | null> {
    this.coming++;
    try {
      return await packs.piece(this.map.module.pack, name);
    } catch (e) {
      // The coarse map stands in for it; it is tried again a little later.
      console.warn(e);
      this.failed++;
      await new Promise((r) => setTimeout(r, 1500));
      return null;
    } finally { this.coming--; }
  }

  private fetchHouses(g: number, wide: number): void {
    this.houses.set(g, 'coming');
    void this.get(`h${g % wide}_${Math.floor(g / wide)}`).then((p) => {
      if (!p) { this.houses.delete(g); return; }
      share(this.map, { buildings: p.header.buildings.filter((b) => !this.exact.has(this.map.square(b[0] / 10, b[1] / 10))) }, this.lists);
      this.houses.set(g, 'here');
    });
  }

  private fetch(s: Square, k: number): void {
    s.state = 'coming';
    void this.get(this.map.file(k)).then((p) => {
      if (this.closed) return;
      if (!p) { s.state = 'away'; return; }
      this.jobs.add(this.arrive(s, k, p), 0);
    });
  }

  // ---------------------------------------------------------------- coming and going

  private *arrive(s: Square, k: number, pack: Pack): Slices {
    const { header } = pack;
    const { map, ctx: { field } } = this, { features } = field, lines = yield* laySquare(map, features, k, pack);
    this.hooks.laid(k, true, header.live && pack);
    const { park, graves, lamps } = header, own = this.lists.get(k) ?? {};
    this.lists.set(k, { ...own, park, graves, lamps, ...(header.live?.houses && { buildings: header.buildings }) });
    if (header.live?.houses) this.exact.add(k);
    this.hooks.ground((x, z, size) => this.distance(s, x + size / 2, z + size / 2) < size * 0.71 + 60);
    yield;
    const group = new THREE.Group(), height = (x: number, z: number): number => field.height(x, z), mine = (p: { x: number; z: number }): boolean => map.square(map.frame.east(p.x, p.z), map.frame.north(p.x, p.z)) === k;
    yield* buildSquare(lines.rivers.values(), [...lines.routes.values(), ...features.plan.routes], height, mine, group);
    const lakes = yield* squareWater(map, k);
    if (lakes) group.add(lakes);
    this.show(group);
    if (s.ground) { this.group.remove(s.ground); disposeTree(s.ground); }
    s.ground = group;
    // What stands there is built again on the better ground.
    if (s.state === 'here') s.wanted = null;
    if (s.lakes) s.lakes.visible = false;
    s.state = 'here';
  }

  private leave(s: Square, k: number): void {
    s.state = 'away'; s.grade = 0; s.again = 0; s.held = null;
    liftSquare(this.map, this.ctx.field.features, k);
    this.hooks.laid(k, false);
    if (s.ground) { this.group.remove(s.ground); disposeTree(s.ground); s.ground = null; }
    if (s.lakes) s.lakes.visible = true;
    const { park: _p, graves: _g, lamps: _l, ...rest } = this.lists.get(k) ?? {};
    this.lists.set(k, rest);
  }

  /** Has what stands in a square built in another detail; the old stays until the new is there. */
  private swap(k: number, to: Detail | null, rank: number): void {
    const s = this.list[k]!;
    if (s.wanted === to) return;
    s.wanted = to;
    this.jobs.add(this.furnish(s, k, to), rank);
  }

  private *furnish(s: Square, k: number, to: Detail | null): Slices {
    // Things may have changed while the job was waiting.
    if (s.wanted !== to) return;
    const fresh: Layer[] = [], lists = this.lists.get(k) ?? {};
    if (to) for (const m of this.modules) {
      if (to === 'far' && m.local !== 'far') continue;
      for (const l of this.pieces(m, lists, k)) {
        const map = only(this.map, l), field = Object.create(this.ctx.field, { map: { value: map } }) as HeightField;
        const layer = m.create({ ...this.ctx, field, far: to === 'far', rng: mulberry32(hash2(this.seed, hashText(m.id), 501 + k)) });
        if (layer) { layer.object.name = m.id; fresh.push(layer); }
        yield;
        if (s.wanted !== to) { fresh.forEach((f) => { f.dispose?.(); }); return; }
      }
    }
    for (const l of fresh) this.show(l.object);
    for (const l of s.layers) { this.group.remove(l.object); l.dispose?.(); }
    s.layers = fresh;
    s.detail = to;
  }

  /** Long lists are handed out in parts, so that no single one takes long to build. */
  private *pieces(m: LayerModule, lists: Lists, square: number): Generator<Share> {
    if (!m.split) { yield lists; return; }
    for (const [k, most] of Object.entries(m.split) as [ListKey | 'landmarks', number][]) {
      if (k === 'landmarks') { for (const l of this.map.module.landmarks) if (this.map.square(l.e, l.n) === square) yield { landmarks: [l] }; continue; }
      const list = lists[k];
      if (list?.length) for (const part of neighbourhoods(k, list, most)) yield { [k]: part } as Lists;
    }
  }

  private show(o: THREE.Object3D): void { this.group.add(o); this.hooks.added(o); }
}
