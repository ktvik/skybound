import * as THREE from 'three';

/** What is written for one tree. */
export interface Tree {
  x: number; y: number; z: number;
  /** Side of the picture, m. */
  size: number;
  species: number; hue: number; light: number; flip: boolean;
  slopeX: number; slopeZ: number;
  /** 0..1: in each set those with the highest are left out first as one gets further away. */
  rank: number;
}

/** Trees come in three sets: few that are seen very far, the rest of the wood, and what fills it up. */
export const SETS = 3;
/** Distance at which the first of a set are left out, and where the last are, m. */
export type Seen = readonly (readonly [from: number, to: number])[];

/** Parts of a tree: 0 = picture that faces the camera, 1 = the crown from above, lying, 2.. = pictures that stand still, crossing each other. */
function pieces(parts: readonly number[]): { index: THREE.BufferAttribute; position: THREE.BufferAttribute } {
  const at: number[] = [], index: number[] = [];
  for (const p of parts) {
    const o = at.length / 3;
    at.push(-0.5, -0.5, p, 0.5, -0.5, p, 0.5, 0.5, p, -0.5, 0.5, p);
    index.push(o, o + 1, o + 2, o, o + 2, o + 3);
  }
  return { index: new THREE.BufferAttribute(new Uint16Array(index), 1), position: new THREE.BufferAttribute(new Float32Array(at), 3) };
}
const FAR = pieces([0, 1]), CLOSE = pieces([0, 1, 2, 3, 4]), FLAT = pieces([0]);

/** The trees of one square of land, those to be seen furthest first. Only as many as can be seen are sent to the graphics card. */
export class TreeCell {
  readonly crowns: THREE.Mesh;
  readonly shadows: THREE.Mesh;
  /** Sets that are planted, and where each ends. */
  sets = 0;
  private ends = [0, 0, 0];
  private place = new Float32Array(0);
  private look = new Uint8Array(0);
  private ground = new Int8Array(0);
  private far = new THREE.InstancedBufferGeometry();
  private close = new THREE.InstancedBufferGeometry();
  private flat = new THREE.InstancedBufferGeometry();

  constructor(readonly i: number, readonly j: number, crown: THREE.Material, shadow: THREE.Material) {
    this.crowns = new THREE.Mesh(this.far, crown);
    this.shadows = new THREE.Mesh(this.flat, shadow);
    this.shadows.renderOrder = 1;
    this.crowns.visible = this.shadows.visible = false;
  }

  get trees(): number { return this.ends[this.sets - 1] ?? 0; }
  /** Trees sent to be drawn now. */
  get drawn(): number { return this.crowns.visible ? (this.crowns.geometry as THREE.InstancedBufferGeometry).instanceCount : 0; }

  /** Adds a set behind those that are there; the trees already seen stay as they are. */
  plant(set: number, trees: readonly Tree[]): void {
    const old = set ? this.ends[set - 1]! : 0, n = old + trees.length, sorted = [...trees].sort((a, b) => a.rank - b.rank);
    const place = new Float32Array(n * 4), look = new Uint8Array(n * 4), ground = new Int8Array(n * 4);
    place.set(this.place.subarray(0, old * 4));
    look.set(this.look.subarray(0, old * 4));
    ground.set(this.ground.subarray(0, old * 4));
    const signed = (v: number): number => Math.round(Math.max(-1, Math.min(1, v)) * 127);
    sorted.forEach((t, k) => {
      const o = (old + k) * 4;
      place.set([t.x, t.y, t.z, t.size], o);
      look.set([(t.species / 8) * 255, t.hue * 255, t.light * 255, t.flip ? 255 : 0], o);
      ground.set([signed(t.slopeX), signed(t.slopeZ), set * 40, signed(t.rank)], o);
    });
    Object.assign(this, { place, look, ground });
    this.ends[set] = n;
    this.sets = set + 1;
    this.build(n);
  }

  private build(n: number): void {
    for (const g of [this.far, this.close, this.flat]) g.dispose();
    const box = new THREE.Box3(), v = new THREE.Vector3();
    for (let o = 0; o < n * 4; o += 4) {
      const s = this.place[o + 3]!;
      box.expandByPoint(v.set(this.place[o]!, this.place[o + 1]! - s * 0.3, this.place[o + 2]!)).expandByPoint(v.set(this.place[o]!, this.place[o + 1]! + s, this.place[o + 2]!));
    }
    const sphere = n ? box.getBoundingSphere(new THREE.Sphere()) : new THREE.Sphere();
    sphere.radius += 20;
    const place = new THREE.InstancedBufferAttribute(this.place, 4), look = new THREE.InstancedBufferAttribute(this.look, 4, true), ground = new THREE.InstancedBufferAttribute(this.ground, 4, true);
    const make = (p: { index: THREE.BufferAttribute; position: THREE.BufferAttribute }, room: number): THREE.InstancedBufferGeometry => {
      const g = new THREE.InstancedBufferGeometry();
      g.setIndex(p.index);
      g.setAttribute('position', p.position);
      g.setAttribute('aPlace', place);
      g.setAttribute('aLook', look);
      g.setAttribute('aGround', ground);
      g.instanceCount = 0;
      g.boundingSphere = sphere.clone();
      g.boundingSphere.radius += room;
      return g;
    };
    this.far = make(FAR, 0);
    this.close = make(CLOSE, 0);
    // Silhouettes reach far out over the ground when the sun is low.
    this.flat = make(FLAT, 60);
    this.crowns.geometry = this.far;
    this.shadows.geometry = this.flat;
  }

  /** Decides what is drawn. @param still distance within which trees stand still, m @param dark distance with silhouettes, m */
  show(camera: THREE.Vector3, seen: Seen, still: number, dark: number): void {
    const { center, radius } = this.far.boundingSphere ?? { center: camera, radius: 0 }, gap = Math.max(0, center.distanceTo(camera) - radius);
    let n = 0;
    for (let s = 0; s < this.sets; s++) {
      const start = s ? this.ends[s - 1]! : 0, end = this.ends[s]!, [from, to] = seen[s]!, most = ((to - gap) / (to - from)) * 127;
      if (most <= 0) break;
      let lo = start, hi = end;
      while (lo < hi) { const m = (lo + hi) >> 1; if (this.ground[m * 4 + 3]! <= most) lo = m + 1; else hi = m; }
      n = lo;
      if (lo < end) break;
    }
    const g = gap < still ? this.close : this.far;
    g.instanceCount = n;
    this.crowns.geometry = g;
    this.crowns.visible = n > 0;
    this.flat.instanceCount = n;
    this.shadows.visible = n > 0 && gap < dark;
  }

  /** Calls back for every tree near a spot until one says yes. */
  some(x: number, z: number, reach: number, test: (species: number, x: number, y: number, z: number, size: number) => boolean): boolean {
    const { place, look } = this;
    for (let o = 0, end = this.trees * 4; o < end; o += 4) {
      if (Math.abs(place[o]! - x) > reach || Math.abs(place[o + 2]! - z) > reach) continue;
      if (test(Math.round((look[o]! / 255) * 8), place[o]!, place[o + 1]!, place[o + 2]!, place[o + 3]!)) return true;
    }
    return false;
  }

  dispose(): void { for (const g of [this.far, this.close, this.flat]) g.dispose(); }
}
