import * as THREE from 'three';
import { TorusGrid } from '../torusGrid';

/** Which trees a tier holds and how far they are seen. */
export interface TierPlan {
  /** Side of a cell, m, and the trees it has room for. */
  cell: number; perCell: number;
  /** Half side of the window that is kept filled, m. */
  window: number;
  /** The first trees are left out at this share of `reach`, the last at all of it, m; 0 = seen to the edge of the window. */
  reach: number; from: number;
}

/** What is written for one tree. */
export interface Tree {
  x: number; y: number; z: number;
  /** Side of the picture, m; 0 = none. */
  size: number;
  species: number; hue: number; light: number; flip: boolean;
  slopeX: number; slopeZ: number;
  /** How closely the wood stands here, 0..1. */
  dense: number;
}

/** One set of trees around the camera, with a buffer of its own. */
export class TreeTier {
  readonly geometry = new THREE.InstancedBufferGeometry();
  readonly grid: TorusGrid;
  /** Distance trees of this tier are seen at now, m. */
  readonly reach = { value: new THREE.Vector2() };
  readonly place: THREE.InstancedBufferAttribute;
  readonly look: THREE.InstancedBufferAttribute;
  private readonly ground: THREE.InstancedBufferAttribute;
  readonly meshes: THREE.Mesh[] = [];

  constructor(readonly plan: TierPlan, fill: (tier: TreeTier, base: number, i: number, j: number) => void) {
    const count = Math.ceil((plan.window * 2) / plan.cell), max = count * count * plan.perCell;
    this.place = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4);
    this.look = new THREE.InstancedBufferAttribute(new Uint8Array(max * 4), 4, true);
    this.ground = new THREE.InstancedBufferAttribute(new Int8Array(max * 4), 4, true);
    const quad = new THREE.PlaneGeometry(1, 1);
    this.geometry.index = quad.index;
    this.geometry.setAttribute('position', quad.attributes.position!);
    this.geometry.setAttribute('aPlace', this.place);
    this.geometry.setAttribute('aLook', this.look);
    this.geometry.setAttribute('aGround', this.ground);
    this.geometry.instanceCount = max;
    this.grid = new TorusGrid(plan.cell, count, (slot, i, j) => {
      const base = slot * plan.perCell;
      fill(this, base, i, j);
      for (const a of [this.place, this.look, this.ground]) { a.addUpdateRange(base * 4, plan.perCell * 4); a.needsUpdate = true; }
    });
    this.share(1);
  }

  /** Trees that are there, whether or not they are near enough to be seen. */
  get trees(): number { let n = 0; const a = this.place.array; for (let i = 3; i < a.length; i += 4) if (a[i]! > 0) n++; return n; }

  /** Lets the tier reach only a share of its usual distance. */
  share(s: number): void { this.reach.value.set(this.plan.reach * this.plan.from * s, this.plan.reach * s); }

  add(material: THREE.Material): THREE.Mesh {
    const mesh = new THREE.Mesh(this.geometry, material);
    mesh.frustumCulled = false;
    this.meshes.push(mesh);
    return mesh;
  }
  set visible(on: boolean) { for (const m of this.meshes) m.visible = on; }
  get visible(): boolean { return this.meshes[0]?.visible ?? false; }

  /** @param rank 0..1: those with the lowest are the last to go */
  put(o: number, t: Tree, rank: number): void {
    const { place, look, ground } = this;
    place.setXYZW(o, t.x, t.y, t.z, t.size);
    (look.array as Uint8Array).set([(t.species / 8) * 255, t.hue * 255, t.light * 255, t.flip ? 255 : 0], o * 4);
    ground.setXYZW(o, Math.max(-1, Math.min(1, t.slopeX)), Math.max(-1, Math.min(1, t.slopeZ)), t.dense, rank);
  }
  clear(o: number): void { (this.place.array as Float32Array)[o * 4 + 3] = 0; }

  dispose(): void {
    this.geometry.dispose();
    for (const m of this.meshes) (m.material as THREE.Material).dispose();
  }
}
