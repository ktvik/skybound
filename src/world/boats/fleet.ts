import * as THREE from 'three';
import { vessels } from '@/models/boats';
import { lidOutline, type HullLines } from '@/models/boats/kit/hull';
import { finishMaterial } from '@/models/kit/finishMaterial';
import { MeshBuilder } from '@/models/kit/meshBuilder';

/** Beyond this a boat is drawn with fewer corners, m, plus a few lengths. */
const NEAR = 170;

const shapes = new Map<string, THREE.BufferGeometry>();
function shape(id: string, sailing: boolean, far: boolean): THREE.BufferGeometry {
  const key = `${id}${sailing}${far}`;
  let g = shapes.get(key);
  if (!g) {
    const v = vessels.get(id), make = (): THREE.BufferGeometry => v.shape(sailing);
    shapes.set(key, (g = far && v.length < 60 ? MeshBuilder.coarse(make) : make()));
  }
  return g;
}

function lid(hull: HullLines): THREE.BufferGeometry {
  const { positions, index } = lidOutline(hull), g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  g.setIndex(index);
  return g;
}
/** Writes depth only. Drawn after the boats and before the sea. */
const lidMaterial = new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide });

/** All vessels of one kind: a full model up close, a light one further off. */
class BoatFleet extends THREE.Group {
  private readonly near: THREE.InstancedMesh;
  private readonly far: THREE.InstancedMesh;
  private readonly lid: THREE.InstancedMesh | null = null;
  private readonly reach: number;
  private used = [0, 0, 0];

  constructor(kind: string, count: number, sailing: boolean) {
    super();
    const mesh = (far: boolean, n: number): THREE.InstancedMesh => new THREE.InstancedMesh(shape(kind, sailing, far), finishMaterial, n);
    this.near = mesh(false, Math.min(count, 12));
    this.far = mesh(true, count);
    this.reach = NEAR + vessels.get(kind).length * 5;
    const { open } = vessels.get(kind);
    if (open) {
      this.lid = new THREE.InstancedMesh(lid(open), lidMaterial, Math.min(count, 12));
      this.lid.renderOrder = 1;
      this.add(this.lid);
    }
    this.add(this.near, this.far);
    // None until the first are placed.
    for (const m of this.children as THREE.InstancedMesh[]) { m.frustumCulled = false; m.count = 0; }
  }

  /** Call before placing this frame's vessels. */
  begin(): void { this.used = [0, 0, 0]; }
  place(m: THREE.Matrix4, distance: number): void {
    const close = distance < this.reach && this.used[0]! < this.near.instanceMatrix.count;
    if (close) {
      this.lid?.setMatrixAt(this.used[0]!, m);
      this.near.setMatrixAt(this.used[0]!++, m);
    } else this.far.setMatrixAt(this.used[1]!++, m);
  }
  end(): void {
    this.near.count = this.used[0]!; this.far.count = this.used[1]!;
    this.near.visible = this.near.count > 0; this.far.visible = this.far.count > 0;
    this.near.instanceMatrix.needsUpdate = this.far.instanceMatrix.needsUpdate = true;
    if (this.lid) { this.lid.count = this.near.count; this.lid.visible = this.near.visible; this.lid.instanceMatrix.needsUpdate = true; }
  }
}

/** Boats of several kinds that are placed anew each frame. */
export class Flotilla extends THREE.Group {
  private readonly kinds = new Map<string, BoatFleet>();
  /** @param all the kind of every boat there may be */
  constructor(all: readonly string[], sailing = false) {
    super();
    for (const k of new Set(all)) { const f = new BoatFleet(k, all.filter((v) => v === k).length, sailing); this.kinds.set(k, f); this.add(f); }
  }
  begin(): void { for (const f of this.kinds.values()) f.begin(); }
  place(kind: string, m: THREE.Matrix4, distance: number): void { this.kinds.get(kind)!.place(m, distance); }
  end(): void { for (const f of this.kinds.values()) f.end(); }
}
