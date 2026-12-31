import * as THREE from 'three';
import atlasUrl from '@/assets/trees/trees.webp?url';
import speciesJson from '@/assets/trees/trees.json';
import { loadTexture } from '@/core/assets';
import { clamp, smoothstep } from '@/core/math';
import { hash2, mulberry32 } from '@/core/random';
import type { Landscape, Surface } from '@/landscapes';
import type { HeightField } from '../heightField';
import { crownMaterial, shadowMaterial } from './materials';
import { Stands } from './stands';
import { TreeTier, type Tree } from './tier';

const CELL = 160;
/** Trees per cell edge at full density: made-up woods, and scanned ones. */
const SIDE = 8, SIDE_REAL = 12;
/** Close by, more trees come up between these: side of a cell, m, and trees along it. */
const NEAR_CELL = 60, NEAR_SIDE = 9;
/** Final height in metres per species (the pine and olive scans are young trees). */
const HEIGHT = [19, 15, 14, 13, 8];
/** Solid crown radius relative to frame size. */
const CROWN = [0.2, 0.19, 0.2, 0.36, 0.36];

/**
 * Forests drawn as camera-facing impostors. The atlas holds each scanned tree seen
 * from four elevations, so crowns look right from the side and from above.
 *
 * How closely they stand is the wood's own affair, see `stands.ts`. How many of them are drawn goes with the distance: every other tree of a wood is seen as far as there are trees, the ones between
 * them about half as far, and close to the camera young and full-grown trees fill it up to what a wood really holds.
 */
export class Trees {
  readonly mesh = new THREE.Group();
  private readonly wide: TreeTier;
  private readonly between: TreeTier;
  private readonly near: TreeTier;
  private readonly tiers: readonly TreeTier[];
  private readonly cover: Surface = { forest: 0, farm: 0, sand: 0, snowline: 0 };
  private readonly side: number;
  /** Half side of the forest, m. */
  readonly range: number;
  private share = 1;
  /** What each wood is like. */
  readonly stands: Stands;

  constructor(texture: THREE.Texture, private field: HeightField, private landscapes: readonly [Landscape, Landscape, Landscape], range: number) {
    this.stands = new Stands(field);
    this.side = field.map ? SIDE_REAL : SIDE;
    this.range = (Math.ceil((range * 2) / CELL) * CELL) / 2;
    const half = (this.side * this.side) / 2, mid = this.range * 0.56, close = clamp(range * 0.28, 200, 480);
    this.wide = new TreeTier({ cell: CELL, perCell: half, window: range, reach: 0, from: 0 }, (t, o, i, j) => this.wood(t, o, i, j, 0));
    this.between = new TreeTier({ cell: CELL, perCell: half, window: mid + CELL / 2, reach: mid, from: 0.5 }, (t, o, i, j) => this.wood(t, o, i, j, 1));
    this.near = new TreeTier({ cell: NEAR_CELL, perCell: NEAR_SIDE * NEAR_SIDE, window: close + NEAR_CELL / 2, reach: close, from: 0.5 }, (t, o, i, j) => this.thicket(t, o, i, j));
    this.tiers = [this.near, this.wide, this.between];
    for (const t of this.tiers) {
      const tier = { reach: t.reach, thin: this.between.reach };
      const shadows = t.add(shadowMaterial(texture, tier));
      shadows.renderOrder = 1;
      this.mesh.add(t.add(crownMaterial(texture, tier, this.range, this.craft)), shadows);
    }
  }

  static texture(): Promise<THREE.Texture> {
    return loadTexture(atlasUrl).then((t) => { t.anisotropy = 2; return t; });
  }

  /** Camera helper: trees in front of this point are thinned out. */
  readonly craft = { value: new THREE.Vector4() };

  get pending(): number { return this.wide.grid.pending + this.between.grid.pending + (this.near.visible ? this.near.grid.pending * 0.5 : 0); }

  /** Fewer trees close by and between when the machine is short of time, 0..1. */
  set density(s: number) {
    if (Math.abs(s - this.share) < 0.02) return;
    this.share = s;
    this.near.share(0.45 + 0.55 * s);
    this.between.share(0.7 + 0.3 * s);
  }

  reset(field: HeightField, landscapes: readonly [Landscape, Landscape, Landscape]): void {
    this.field = field;
    this.landscapes = landscapes;
    this.stands.reset(field);
    for (const t of this.tiers) t.grid.invalidate();
  }

  /** Whether this set can show another world without being built anew. */
  fits(field: HeightField): boolean { return (field.map ? SIDE_REAL : SIDE) === this.side; }

  refresh(touches: (x: number, z: number, size: number) => boolean): void { this.stands.refresh(touches); for (const t of this.tiers) t.grid.refresh(touches); }

  update(camera: THREE.Vector3, budgetMs: number): void {
    const agl = camera.y - this.field.top(camera.x, camera.z), end = performance.now() + budgetMs;
    this.stands.update(camera.x, camera.z, this.range, budgetMs * 0.35);
    for (const t of this.tiers) {
      // From high up nothing is near: those trees are neither planted nor drawn.
      const seen = !t.plan.reach || agl < t.reach.value.y + 25;
      t.visible = seen;
      const left = end - performance.now();
      if ((seen || agl < t.reach.value.y * 1.3) && left > 0) t.grid.update(camera, left);
    }
  }

  dispose(): void { for (const t of this.tiers) t.dispose(); }

  /** True when a sphere touches a trunk or crown. */
  hit(p: THREE.Vector3, radius: number): boolean {
    const reach = radius + 9;
    for (const { place, look, grid, plan: { cell, perCell }, visible } of this.tiers) {
      if (!visible) continue;
      const a = place.array as Float32Array, l = look.array as Uint8Array;
      for (let j = Math.floor((p.z - reach) / cell); j <= Math.floor((p.z + reach) / cell); j++) for (let i = Math.floor((p.x - reach) / cell); i <= Math.floor((p.x + reach) / cell); i++) {
        const slot = grid.find(i, j);
        if (slot < 0) continue;
        for (let o = slot * perCell * 4, end = o + perCell * 4; o < end; o += 4) {
          const size = a[o + 3]!;
          if (size <= 0) continue;
          const species = Math.round((l[o]! / 255) * 8), up = (p.y - a[o + 1]!) / size;
          if (up < 0 || up * size > size * (speciesJson[species]!.height / speciesJson[species]!.size) + radius) continue;
          // Bare trunk below, crown above, tapering towards the top.
          const crown = up < 0.25 ? 0.03 : CROWN[species]! * Math.min(1, Math.max(0.15, (1.02 - up) * 2.2));
          if (Math.hypot(p.x - a[o]!, p.z - a[o + 2]!) < crown * size + radius) return true;
        }
      }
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

  private readonly tree: Tree = { x: 0, y: 0, z: 0, size: 0, species: 0, hue: 0, light: 0, flip: false, slopeX: 0, slopeZ: 0, dense: 0 };

  /** Decides what grows at a spot. The six numbers are chance, kind, growth, hue, brightness and mirroring. */
  private grow(x: number, z: number, [chance, kind, grow, hue, light, flip]: readonly number[], filler: boolean): Tree | null {
    const { field, cover, tree } = this, real = field.map;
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
    return Object.assign(tree, { x, y: h - 0.35, z, size: (height * meta.size) / meta.height, species: s, hue, light, flip: flip! > 0.5, slopeX: sx, slopeZ: sz, dense: clamp(density * thick) });
  }

  /** One half of the trees of a cell, taken like the squares of one colour on a chessboard. */
  private wood(tier: TreeTier, base: number, ci: number, cj: number, half: number): void {
    const { side, field } = this, rng = mulberry32(hash2(ci, cj, 77)), step = CELL / side, any = this.promise(ci, cj, CELL), draw = [0, 0, 0, 0, 0, 0];
    let o = base;
    for (let k = 0; k < side * side; k++) {
      const col = k % side, row = Math.floor(k / side), x = (ci * side + col + rng()) * step, z = (cj * side + row + rng()) * step;
      for (let q = 0; q < 6; q++) draw[q] = rng();
      if ((col + row) % 2 !== half) continue;
      tier.clear(o);
      if (any > 0 && !(any < 0.06 && draw[0]! > 0.05)) {
        const t = this.grow(x, z, draw, false);
        if (t) tier.put(o, t, (draw[4]! * 7) % 1);
      }
      o++;
    }
    // Old trees the map knows by themselves take whatever slots are left: broad crowns, a little wider than those in a wood.
    const place = tier.place.array, meta = speciesJson[3]!, end = base + tier.plan.perCell;
    let free = base;
    for (const [n, t] of (field.map?.planted(ci * CELL, cj * CELL, CELL) ?? []).entries()) {
      if (n % 2 !== half) continue;
      while (free < end && place[free * 4 + 3]! > 0) free++;
      if (free === end) break;
      const r = hash2(Math.round(t.x), Math.round(t.z), 5) >>> 0;
      tier.put(free, { x: t.x, y: field.height(t.x, t.z) - 0.2, z: t.z, size: (t.height * meta.size) / meta.height, species: 3, hue: (r & 255) / 255, light: ((r >> 8) & 127) / 255, flip: !!(r & 65536), slopeX: 0, slopeZ: 0, dense: 0 }, 0);
    }
  }

  /** What stands between the others close to the camera. */
  private thicket(tier: TreeTier, base: number, ci: number, cj: number): void {
    const rng = mulberry32(hash2(ci, cj, 191)), step = NEAR_CELL / NEAR_SIDE, any = this.promise(ci, cj, NEAR_CELL), draw = [0, 0, 0, 0, 0, 0];
    for (let k = 0; k < tier.plan.perCell; k++) {
      const x = (ci * NEAR_SIDE + (k % NEAR_SIDE) + rng()) * step, z = (cj * NEAR_SIDE + Math.floor(k / NEAR_SIDE) + rng()) * step;
      for (let q = 0; q < 6; q++) draw[q] = rng();
      tier.clear(base + k);
      if (any <= 0.2) continue;
      const t = this.grow(x, z, draw, true);
      if (t) tier.put(base + k, t, (draw[4]! * 7) % 1);
    }
  }
}
