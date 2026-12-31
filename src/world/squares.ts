import * as THREE from 'three';
import { disposeTree } from '@/core/three';
import { whole, Worklist, type Slices } from '@/core/slices';
import { hash2, hashText, mulberry32 } from '@/core/random';
import { packs, type Pack } from '@/maps/common/pack';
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

type Detail = 'near' | 'far';
interface Square {
  /** Middle in the game's coordinates. */
  x: number; z: number;
  state: 'away' | 'coming' | 'here';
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
  laid(square: number, here: boolean): void;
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
  private readonly focus = new THREE.Vector3();

  constructor(private readonly ctx: Omit<LayerContext, 'rng'>, private readonly modules: readonly LayerModule[], private readonly seed: number, private readonly hooks: Hooks) {
    this.map = ctx.field.map!;
    const { side, count } = this.map.header.tiles!, { frame, reach } = this.map;
    this.side = side; this.count = count;
    this.list = Array.from({ length: count * count }, (_, k) => {
      const e = ((k % count) + 0.5) * side - reach, n = (Math.floor(k / count) + 0.5) * side - reach, lakes = whole(squareWater(this.map, k));
      if (lakes) this.group.add(lakes);
      return { x: frame.x(e, n), z: frame.z(e, n), state: 'away', ground: null, lakes, layers: [], detail: null, wanted: null };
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
    if ((this.clock -= dt) <= 0) { this.clock = 0.25; this.plan(focus.copy(speed).multiplyScalar(AHEAD).add(camera), camera); }
    this.jobs.work(ms);
    this.list.forEach((s) => s.layers.forEach((l) => l.update(dt, camera)));
  }

  /** Waits until everything round a point is fetched and built. */
  async settle(p: THREE.Vector3, progress: (v: number) => void = () => undefined): Promise<void> {
    this.speed.set(0, 0, 0); this.before.set(NaN, 0, 0);
    this.failed = 0;
    let most = 1;
    for (let quiet = 0; quiet < 2 && !this.closed; ) {
      this.plan(p, p);
      this.jobs.work(30);
      const left = this.coming * 4 + this.jobs.pending + this.list.filter((s) => s.state === 'away' && this.distance(s, p.x, p.z) < FETCH).length * 4;
      most = Math.max(most, left);
      progress(1 - left / most);
      quiet = left ? 0 : quiet + 1;
      if (this.failed > 12) throw new Error('Squares of the map could not be fetched');
      await new Promise((r) => setTimeout(r, this.jobs.pending ? 0 : 15));
    }
  }

  hit(p: THREE.Vector3, radius: number): boolean {
    return this.list.some((s) => s.layers.length > 0 && this.distance(s, p.x, p.z) < 600 && s.layers.some((l) => l.hit?.(p, radius)));
  }

  dispose(): void {
    this.closed = true;
    this.jobs.clear();
    for (const s of this.list) { s.layers.forEach((l) => l.dispose?.()); this.map.lay(this.list.indexOf(s), undefined); }
    disposeTree(this.group);
    this.group.clear();
  }

  // ---------------------------------------------------------------- what is wanted

  /** @param focus where the player is heading, `at` where he is. */
  private plan(focus: THREE.Vector3, at: THREE.Vector3): void {
    const near = (s: Square): number => Math.min(this.distance(s, focus.x, focus.z), this.distance(s, at.x, at.z)), order = this.list.map((s, k) => ({ s, k, d: near(s) })).sort((a, b) => a.d - b.d);
    for (const { s, k, d } of order) {
      if (s.state === 'away' && d < FETCH && this.coming < LANES) this.fetch(s, k);
      if (s.state === 'here' && d > FETCH + KEEP) this.leave(s, k);
    }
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
      share(this.map, { buildings: p.header.buildings }, this.lists);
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
    this.hooks.laid(k, true);
    const { park, graves, lamps } = header, own = this.lists.get(k) ?? {};
    this.lists.set(k, { ...own, park, graves, lamps });
    this.hooks.ground((x, z, size) => this.distance(s, x + size / 2, z + size / 2) < size * 0.71 + 60);
    yield;
    const group = new THREE.Group(), height = (x: number, z: number): number => field.height(x, z), mine = (p: { x: number; z: number }): boolean => map.square(map.frame.east(p.x, p.z), map.frame.north(p.x, p.z)) === k;
    yield* buildSquare(lines.rivers.values(), [...lines.routes.values(), ...features.plan.routes], height, mine, group);
    const lakes = yield* squareWater(map, k);
    if (lakes) group.add(lakes);
    this.show(group);
    s.ground = group;
    if (s.lakes) s.lakes.visible = false;
    s.state = 'here';
  }

  private leave(s: Square, k: number): void {
    s.state = 'away';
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
