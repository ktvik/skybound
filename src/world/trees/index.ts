import * as THREE from 'three';
import atlasUrl from '@/assets/trees/trees.webp?url';
import speciesJson from '@/assets/trees/trees.json';
import { loadTexture } from '@/core/assets';
import { clamp, smoothstep } from '@/core/math';
import { hash2, mulberry32 } from '@/core/random';
import type { Slices } from '@/core/slices';
import type { Landscape, Surface } from '@/landscapes';
import type { HeightField } from '../heightField';
import { DARK, STILL, crownMaterial, shadowMaterial } from './materials';
import { Stands } from './stands';
import { TreeCell, type Seen, type Tree } from './cell';

const CELL = 320;
/** Trees along the edge of a cell at full density: made-up woods, scanned ones, and those that fill a wood up between them. */
const SIDE = 16, SIDE_REAL = 24, SIDE_FILL = 52;
/** Final height in metres per species (the pine and olive scans are young trees). */
const HEIGHT = [19, 15, 14, 13, 8];
/** Solid crown radius relative to frame size. */
const CROWN = [0.2, 0.19, 0.2, 0.36, 0.36];

/**
 * Forests drawn as pictures of scanned trees. The atlas holds each tree seen from four elevations.
 *
 * How closely they stand is the wood's own affair, see `stands.ts`. All trees are drawn close by and a quarter of them very far out, so that
 * there is never an empty hill where a wood turns up later. Those between are left out one by one where they are a few dots high. Trees
 * never grow, turn or jump: where they are one sees them, they are there.
 */
export class Trees {
  readonly mesh = new THREE.Group();
  private readonly cells = new Map<string, TreeCell>();
  private readonly stale = new Set<string>();
  private job: { cell: TreeCell; set: number; fresh: boolean; run: Slices } | null = null;
  private waiting = 0;
  private readonly cover: Surface = { forest: 0, farm: 0, sand: 0, snowline: 0 };
  private readonly side: number;
  private readonly crown: THREE.ShaderMaterial;
  private readonly shadow: THREE.ShaderMaterial;
  /** From where to where each set is left out, m. */
  readonly seen: Seen;
  /** What each wood is like. */
  readonly stands: Stands;

  /** @param range distance within which the whole wood is there, apart from what stands below the crowns, m */
  constructor(texture: THREE.Texture, private field: HeightField, private landscapes: readonly [Landscape, Landscape, Landscape], readonly range: number) {
    this.stands = new Stands(field);
    this.side = field.map ? SIDE_REAL : SIDE;
    const fill = clamp(range * 0.42, 380, 850);
    this.seen = [[range * 1.25, range * 1.75], [range * 0.62, range], [fill * 0.5, fill]];
    this.crown = crownMaterial(texture, this.seen, this.craft);
    this.shadow = shadowMaterial(texture, this.seen);
  }

  static texture(): Promise<THREE.Texture> {
    return loadTexture(atlasUrl).then((t) => { t.anisotropy = 2; return t; });
  }

  /** Camera helper: trees in front of this point are thinned out. */
  readonly craft = { value: new THREE.Vector4() };

  /** Work left, counted so that less than 40 means a few squares far away. */
  get pending(): number { return this.waiting * 8; }

  reset(field: HeightField, landscapes: readonly [Landscape, Landscape, Landscape]): void {
    this.field = field;
    this.landscapes = landscapes;
    this.stands.reset(field);
    for (const c of this.cells.values()) this.remove(c);
    this.job = null;
    this.stale.clear();
  }

  /** Whether this set can show another world without being built anew. */
  fits(field: HeightField): boolean { return (field.map ? SIDE_REAL : SIDE) === this.side; }

  /** Squares that touch some area are planted again; until then they stay as they are. */
  refresh(touches: (x: number, z: number, size: number) => boolean): void {
    this.stands.refresh(touches);
    for (const [key, c] of this.cells) if (touches(c.i * CELL, c.j * CELL, CELL)) this.stale.add(key);
    if (this.job && touches(this.job.cell.i * CELL, this.job.cell.j * CELL, CELL)) this.job = null;
  }

  private remove(c: TreeCell): void {
    this.mesh.remove(c.crowns, c.shadows);
    c.dispose();
    this.cells.delete(`${c.i},${c.j}`);
  }

  update(camera: THREE.Vector3, budgetMs: number): void {
    const end = performance.now() + budgetMs;
    this.stands.update(camera.x, camera.z, this.seen[0]![1], budgetMs * 0.35);
    do {
      this.job ??= this.next(camera);
      if (!this.job) break;
      const { cell, set, fresh, run } = this.job;
      if (!run.next().done) continue;
      const key = `${cell.i},${cell.j}`, old = this.cells.get(key);
      if (fresh && old && old !== cell) this.remove(old);
      if (!this.cells.has(key)) { this.cells.set(key, cell); this.mesh.add(cell.crowns, cell.shadows); }
      if (fresh && cell.sets > set) this.stale.delete(key);
      this.job = null;
    } while (performance.now() < end);
    for (const c of this.cells.values()) c.show(camera, this.seen, STILL, DARK);
  }

  /** The nearest square that lacks something. Each is planted well before it can be seen. */
  private next(camera: THREE.Vector3): typeof this.job {
    const { cells, stale, seen } = this, far = seen[0]![1] + CELL, ci = Math.floor(camera.x / CELL), cj = Math.floor(camera.z / CELL), n = Math.ceil(far / CELL);
    let best = Infinity, at: [number, number, number, boolean] | null = null, waiting = 0;
    for (let j = cj - n; j <= cj + n; j++) for (let i = ci - n; i <= ci + n; i++) {
      // Distance to the nearest point of the square.
      const d = Math.hypot(Math.max(i * CELL - camera.x, 0, camera.x - (i + 1) * CELL), Math.max(j * CELL - camera.z, 0, camera.z - (j + 1) * CELL));
      if (d > far) continue;
      const key = `${i},${j}`, c = cells.get(key), old = stale.has(key), has = old ? 0 : c?.sets ?? 0;
      if (has === seen.length || d > seen[has]![1] + 200) continue;
      waiting++;
      // What is missing near by goes before what is only to be planted anew.
      const rank = d + has * 60 + (old ? 300 : 0);
      if (rank < best) { best = rank; at = [i, j, has, old]; }
    }
    this.waiting = waiting;
    if (cells.size > 20) for (const c of cells.values()) if (Math.hypot((c.i + 0.5) * CELL - camera.x, (c.j + 0.5) * CELL - camera.z) > far + CELL * 2) { stale.delete(`${c.i},${c.j}`); this.remove(c); }
    if (!at) return null;
    const [i, j, set, fresh] = at, cell = (fresh ? undefined : cells.get(`${i},${j}`)) ?? new TreeCell(i, j, this.crown, this.shadow);
    return { cell, set, fresh, run: fresh ? this.again(cell, cells.get(`${i},${j}`)?.sets ?? 1) : this.plant(cell, set) };
  }

  /** All sets a square had, in one go, so that none of its trees are missing meanwhile. */
  private *again(cell: TreeCell, sets: number): Slices { for (let s = 0; s < sets; s++) yield* this.plant(cell, s); }

  dispose(): void { for (const c of [...this.cells.values()]) this.remove(c); this.crown.dispose(); this.shadow.dispose(); }

  /** True when a sphere touches a trunk or crown. */
  hit(p: THREE.Vector3, radius: number): boolean {
    const reach = radius + 12;
    for (let j = Math.floor((p.z - reach) / CELL); j <= Math.floor((p.z + reach) / CELL); j++) for (let i = Math.floor((p.x - reach) / CELL); i <= Math.floor((p.x + reach) / CELL); i++) {
      const hit = this.cells.get(`${i},${j}`)?.some(p.x, p.z, reach, (species, x, y, z, size) => {
        const up = (p.y - y) / size;
        if (up < 0 || up * size > size * (speciesJson[species]!.height / speciesJson[species]!.size) + radius) return false;
        // Bare trunk below, crown above, tapering towards the top.
        const crown = up < 0.25 ? 0.03 : CROWN[species]! * Math.min(1, Math.max(0.15, (1.02 - up) * 2.2));
        return Math.hypot(p.x - x, p.z - z) < crown * size + radius;
      });
      if (hit) return true;
    }
    return false;
  }

  /** The most trees that can be expected in a cell; nothing or less means bare country. */
  private promise(ci: number, cj: number, cell: number): number {
    const { field, cover } = this;
    let any = 0;
    for (const [u, v] of [[0.2, 0.2], [0.8, 0.3], [0.5, 0.5], [0.3, 0.8], [0.8, 0.8]] as const) {
      const x = (ci + u) * cell, z = (cj + v) * cell, h = field.height(x, z);
      field.surface(x, z, h, 0.1, cover);
      any = Math.max(any, h > 1 ? cover.forest + 0.05 : 0);
    }
    return any;
  }

  /** Decides what grows at a spot. The six numbers are chance, kind, growth, hue, brightness and mirroring. */
  private grow(x: number, z: number, [chance, kind, grow, hue, light, flip]: readonly number[], filler: boolean): Tree | null {
    const { field, cover } = this, real = field.map;
    const h = field.height(x, z);
    if (h < 2.5) return null;
    const sx = (field.height(x + 3, z) - h) / 3, sz = (field.height(x, z + 3) - h) / 3;
    const slope = 1 - 1 / Math.sqrt(1 + sx * sx + sz * sz);
    if (slope > 0.4) return null;
    field.surface(x, z, h, slope, cover);
    const open = 1 - field.clearing(x, z);
    // Up there the scan has seen cairns and masts, not trees.
    if (real && real.module.birch > 0 && h > real.module.birch * 1.22) return null;
    const treeline = real ? 1 : smoothstep(cover.snowline - 280, cover.snowline - 520, h);
    const density = real ? cover.forest * 1.05 * open : Math.max(cover.forest * 0.98, filler ? 0 : 0.022 * open * treeline);
    // Outside the woods a tree stands alone, whatever the wood next to it is like.
    if (density <= 0.03 && chance! > density) return null;
    const stand = this.stands.at(x, z), known = real?.crown(x, z) ?? 0;
    // Where the land is scanned the number of crowns seen from above is right as it is. How many stand below and between them
    // goes with their height: old trees need room.
    const thick = known > 0 ? stand.thick * clamp(13 / known, 0.5, 1.3) : stand.thick;
    if (chance! > (filler ? smoothstep(0.15, 0.7, density) * open * thick : real || density <= 0.03 ? density : density * (0.25 + 0.75 * Math.min(1, thick)))) return null;
    const r = field.region;
    const l = this.landscapes[r[0]! > 0.5 ? 0 : r[1]! > r[2]! ? 1 : 2]!;
    let s = 0, acc = l.trees[0];
    while (s < 4 && kind! > acc) acc += l.trees[++s]!;
    // Spruce and pine give way to birch towards the tree line.
    if (real && h > real.module.birch * (0.75 + 0.5 * hue!)) s = 3;
    // Broad-leaved trees seek the light along the rim, where they grow at all.
    if (l.trees[3]! > 0 && hue! < stand.rim * 0.45) s = 3;
    const meta = speciesJson[s]!, crown = known;
    // Between the big ones stand young ones.
    const young = filler ? 0.45 + 0.5 * grow! : 1;
    const height = young * (crown > 0 ? Math.max(2.5, crown * (0.72 + 0.4 * grow!)) : HEIGHT[s]! * stand.tall * (0.6 + 0.65 * grow!) * (0.65 + 0.35 * Math.min(1, treeline + 0.15)));
    return { x, y: h - 0.35, z, size: (height * meta.size) / meta.height, species: s, hue, light, flip: flip! > 0.5, slopeX: sx, slopeZ: sz, rank: 0 };
  }

  private *plant(cell: TreeCell, set: number): Slices {
    const { field } = this, { i: ci, j: cj } = cell, filler = set === 2, side = filler ? SIDE_FILL : this.side, step = CELL / side, out: Tree[] = [], draw = [0, 0, 0, 0, 0, 0];
    const any = this.promise(ci, cj, CELL);
    for (let row = 0; row < side; row++) {
      const rng = mulberry32(hash2(ci * 64 + row, cj, filler ? 191 : 77));
      for (let col = 0; col < side; col++) {
        const x = (ci * side + col + rng()) * step, z = (cj * side + row + rng()) * step;
        for (let q = 0; q < 6; q++) draw[q] = rng();
        // One in four of the wood is seen very far off.
        if (!filler && (col % 2 === 0 && row % 2 === 0) !== (set === 0)) continue;
        if (any < 0.06 && draw[0]! > 0.05) continue;
        const t = this.grow(x, z, draw, filler);
        if (t) { t.rank = (draw[4]! * 7 + draw[3]! * 3) % 1; out.push(t); }
      }
      if (row % 2) yield;
    }
    // Old trees the map knows by themselves: broad crowns, a little wider than those in a wood.
    const meta = speciesJson[3]!;
    if (set === 0) for (const t of field.map?.planted(ci * CELL, cj * CELL, CELL) ?? []) {
      const r = hash2(Math.round(t.x), Math.round(t.z), 5) >>> 0;
      out.push({ x: t.x, y: field.height(t.x, t.z) - 0.2, z: t.z, size: (t.height * meta.size) / meta.height, species: 3, hue: (r & 255) / 255, light: ((r >> 8) & 127) / 255, flip: !!(r & 65536), slopeX: 0, slopeZ: 0, rank: ((r >> 17) & 255) / 255 });
    }
    cell.plant(set, out);
  }
}
