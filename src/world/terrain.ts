import * as THREE from 'three';
import { chunkData, fillChunk, INNER, N, ROW, skirt, type ChunkData } from './ground/chunk';
import type { Built, GroundBuilder } from './ground/builder';
import type { HeightField } from './heightField';
import type { TerrainMaterial } from './terrainMaterial';

/** Half-size of the whole world. */
const EXTENT = 65536;
const MIN_CHUNK = 64;
/** Chunks the worker has on order at a time: enough to keep it busy between frames, few enough that the order can still change. */
const LANES = 4;

interface Node {
  x: number;
  z: number;
  size: number;
  mesh: THREE.Mesh | null;
  children: Node[] | null;
  /** The ground is known better than when the mesh was made. */
  stale?: boolean;
  /** On order from the worker. */
  asked?: boolean;
  /** No longer part of the tree. */
  gone?: boolean;
  /** Height range, used for distance tests from altitude and beside cliffs. */
  lo: number;
  hi: number;
}

/**
 * Quadtree terrain. Chunks near the camera are split into finer ones; meshes are
 * built on demand by a worker, or without one within a time budget, so flying never stalls a frame.
 */
export class Terrain {
  readonly group = new THREE.Group();
  /** Higher keeps more detail at distance. */
  detail = 1.6;
  private roots: Node[] = [];
  private readonly index: THREE.BufferAttribute;
  private readonly pool: THREE.Mesh[] = [];
  private queue: Node[] = [];

  constructor(private readonly material: TerrainMaterial, private field: HeightField, private readonly builder: GroundBuilder) {
    this.index = new THREE.BufferAttribute(buildIndex(), 1);
    this.reset(field);
  }

  reset(field: HeightField): void {
    this.field = field;
    this.roots.forEach((n) => this.discard(n));
    this.roots = [-1, 0].flatMap((i) => [-1, 0].map((j) => this.node(i * EXTENT, j * EXTENT, EXTENT)));
  }

  private node(x: number, z: number, size: number): Node {
    // A coarse probe is enough to decide on detail; building refines it.
    let lo = Infinity, hi = -Infinity;
    for (let j = 0; j <= 4; j++) for (let i = 0; i <= 4; i++) {
      const h = this.field.height(x + (i * size) / 4, z + (j * size) / 4);
      if (h < lo) lo = h;
      if (h > hi) hi = h;
    }
    return { x, z, size, mesh: null, children: null, lo, hi };
  }

  /** Has the chunks that touch some area made again, while the old ones stay in view. */
  refresh(touches: (x: number, z: number, size: number) => boolean): void {
    const walk = (n: Node): void => { if (!touches(n.x, n.z, n.size)) return; if (n.mesh || n.asked) n.stale = true; n.children?.forEach(walk); };
    this.roots.forEach(walk);
  }

  /** Chunks still waiting to be built. */
  get pending(): number { return this.queue.length; }

  /** @param eager build here as well, although the worker is at it */
  update(camera: THREE.Vector3, budgetMs: number, eager = false): void {
    this.queue = [];
    for (const r of this.roots) this.visit(r, camera);
    // Coarse chunks first, then the nearest. Until a chunk is there a coarser one stands in for it.
    this.queue.sort((a, b) => +!!a.stale - +!!b.stale || b.size - a.size || this.distance(a, camera) - this.distance(b, camera));
    const { builder } = this;
    if (builder.ready) {
      for (const n of this.queue) { if (builder.busy >= LANES) break; if (!n.asked) this.order(n); }
      // While a landscape is being made ready there is time to help.
      if (!eager) return;
    }
    const end = performance.now() + budgetMs, rest = this.queue.filter((n) => !n.asked);
    for (let built = 0; built < rest.length && (built === 0 || performance.now() < end); built++) {
      this.build(rest[built]!);
      this.queue.splice(this.queue.indexOf(rest[built]!), 1);
    }
  }

  private distance(n: Node, c: THREE.Vector3): number {
    const dx = Math.max(n.x - c.x, 0, c.x - n.x - n.size);
    const dz = Math.max(n.z - c.z, 0, c.z - n.z - n.size);
    const dy = Math.max(0, c.y - n.hi, n.lo - c.y);
    return Math.hypot(dx, dz, dy);
  }

  /** Returns true when this node (or its children) fully covers its area. */
  private visit(n: Node, camera: THREE.Vector3): boolean {
    const split = n.size > MIN_CHUNK && this.distance(n, camera) < n.size * this.detail;
    if (!split) {
      if (!n.mesh) {
        this.queue.push(n);
        // When merging, the finer children stay on screen until this one exists.
        return n.children !== null;
      }
      if (n.children) {
        n.children.forEach((c) => this.discard(c));
        n.children = null;
      }
      n.mesh.visible = true;
      if (n.stale) this.queue.push(n);
      return true;
    }
    if (!n.children) {
      const s = n.size / 2;
      n.children = [this.node(n.x, n.z, s), this.node(n.x + s, n.z, s), this.node(n.x, n.z + s, s), this.node(n.x + s, n.z + s, s)];
    }
    let ready = true;
    for (const c of n.children) ready = this.visit(c, camera) && ready;
    if (n.mesh) {
      if (ready) this.release(n);
      else {
        // Keep showing the parent until every child exists.
        n.mesh.visible = true;
        n.children.forEach((c) => this.hide(c));
        return true;
      }
    }
    return ready;
  }

  private hide(n: Node): void {
    if (n.mesh) n.mesh.visible = false;
    n.children?.forEach((c) => this.hide(c));
  }

  private discard(n: Node): void {
    this.release(n);
    n.gone = true;
    n.children?.forEach((c) => this.discard(c));
  }

  private release(n: Node): void {
    if (!n.mesh) return;
    n.mesh.visible = false;
    this.group.remove(n.mesh);
    this.pool.push(n.mesh);
    n.mesh = null;
  }

  private acquire(): THREE.Mesh {
    const reused = this.pool.pop();
    if (reused) return reused;
    const g = new THREE.BufferGeometry(), d = chunkData();
    g.setAttribute('position', new THREE.BufferAttribute(d.position, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(d.normal, 4, true));
    g.setAttribute('aCover', new THREE.BufferAttribute(d.cover, 4, true));
    g.setAttribute('aRegion', new THREE.BufferAttribute(d.region, 2, true));
    g.setIndex(this.index);
    g.boundingSphere = new THREE.Sphere();
    const mesh = new THREE.Mesh(g, this.material);
    mesh.matrixAutoUpdate = false;
    mesh.userData.chunk = d;
    return mesh;
  }

  /** Has the worker build it. */
  private order(n: Node): void {
    n.asked = true;
    // What changes from here on is not in what comes back.
    n.stale = false;
    this.builder.chunk(n.x, n.z, n.size, (b: Built | null) => {
      n.asked = false;
      if (!b) { if (n.mesh) n.stale = true; return; }
      if (n.gone) { this.builder.reuse(b.data); return; }
      const mesh = n.mesh ?? this.acquire(), g = mesh.geometry, d = chunkData(b.data), old = mesh.userData.chunk as ChunkData;
      mesh.userData.chunk = d;
      for (const [k, v] of [['position', d.position], ['normal', d.normal], ['aCover', d.cover], ['aRegion', d.region]] as const) (g.attributes[k] as { array: ArrayLike<number> }).array = v;
      this.builder.reuse(old.buffer);
      this.place(n, mesh, b.lo, b.hi);
    });
  }

  private build(n: Node): void {
    const mesh = n.mesh ?? this.acquire(), [lo, hi] = fillChunk(this.field, n.x, n.z, n.size, mesh.userData.chunk as ChunkData);
    n.stale = false;
    this.place(n, mesh, lo, hi);
  }

  private place(n: Node, mesh: THREE.Mesh, lo: number, hi: number): void {
    const g = mesh.geometry;
    for (const a of Object.values(g.attributes)) (a as THREE.BufferAttribute).needsUpdate = true;
    const mid = (lo + hi) / 2;
    g.boundingSphere!.center.set(n.size / 2, mid, n.size / 2);
    g.boundingSphere!.radius = Math.hypot(n.size * 0.708, (hi - lo) / 2 + skirt(n.size));
    mesh.position.set(n.x, 0, n.z);
    mesh.updateMatrix();
    mesh.updateMatrixWorld(true);
    // Shown by the next visit, once its siblings are ready too.
    if (!n.mesh) mesh.visible = false;
    n.lo = Math.min(lo, n.lo);
    n.hi = Math.max(hi, n.hi);
    n.mesh = mesh;
    this.group.add(mesh);
  }
}

function buildIndex(): Uint16Array {
  const out: number[] = [];
  const quad = (a: number, b: number, c: number, d: number): void => { out.push(a, c, b, b, c, d); };
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const a = j * ROW + i;
    // Alternate the diagonal to avoid a directional bias.
    if ((i + j) & 1) quad(a, a + 1, a + ROW, a + ROW + 1);
    else out.push(a, a + ROW, a + ROW + 1, a, a + ROW + 1, a + 1);
  }
  for (let k = 0; k < N; k++) {
    const s = (e: number, q: number): number => INNER + e * ROW + q;
    quad(s(0, k), s(0, k + 1), k, k + 1);
    quad(N * ROW + k, N * ROW + k + 1, s(1, k), s(1, k + 1));
    quad(s(2, k), k * ROW, s(2, k + 1), (k + 1) * ROW);
    quad(k * ROW + N, s(3, k), (k + 1) * ROW + N, s(3, k + 1));
  }
  return new Uint16Array(out);
}
