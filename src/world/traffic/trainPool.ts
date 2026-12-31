import * as THREE from 'three';
import { finishMaterial } from '@/models/kit/finishMaterial';
import { MeshBuilder } from '@/models/kit/meshBuilder';
import type { Car, TrainSet } from '@/models/trains';

const shapes = new Map<Car, [near: THREE.BufferGeometry, far: THREE.BufferGeometry]>();
function shapeOf(car: Car): [THREE.BufferGeometry, THREE.BufferGeometry] {
  let g = shapes.get(car);
  if (!g) { const make = (): THREE.BufferGeometry => { const b = new MeshBuilder(); car.build(b); return b.build(); }; shapes.set(car, (g = [make(), MeshBuilder.coarse(make)])); }
  return g;
}

/** Beyond this cars are drawn with fewer corners, m. */
const NEAR = 420;
const a = new THREE.Vector3(), b = new THREE.Vector3(), m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), one = new THREE.Vector3(1, 1, 1);

/** Draws trains of several kinds, car by car, wherever they are this frame. */
export class TrainPool extends THREE.Group {
  private readonly kinds = new Map<Car, [near: THREE.InstancedMesh, far: THREE.InstancedMesh]>();
  /** @param all every train that may be seen at once */
  constructor(all: readonly TrainSet[]) {
    super();
    const count = new Map<Car, number>();
    for (const t of all) for (const c of t.cars) count.set(c.car, (count.get(c.car) ?? 0) + 1);
    for (const [car, n] of count) {
      const mesh = (g: THREE.BufferGeometry): THREE.InstancedMesh => { const i = new THREE.InstancedMesh(g, finishMaterial, n); i.frustumCulled = false; i.count = 0; return i; }, [near, far] = shapeOf(car), pair: [THREE.InstancedMesh, THREE.InstancedMesh] = [mesh(near), mesh(far)];
      this.kinds.set(car, pair); this.add(...pair);
    }
  }
  begin(): void { for (const p of this.kinds.values()) for (const g of p) g.count = 0; }

  /** Puts the cars down behind `front`, metres along the line, heading the way of `dir`. `at` writes a point on the rails and tells whether it is out of sight, or null beyond the ends. */
  draw(set: TrainSet, front: number, dir: 1 | -1, at: (s: number, out: THREE.Vector3) => boolean | null, camera: THREE.Vector3): void {
    let s = front;
    for (const { car, turned } of set.cars) {
      const mid = s - (dir * car.length) / 2; s -= dir * car.length;
      const fore = at(mid + dir * car.bogies, a), aft = at(mid - dir * car.bogies, b);
      if (fore === null || aft === null || (fore && aft)) continue;
      const heading = Math.atan2(a.x - b.x, -(a.z - b.z)), pitch = Math.atan2(a.y - b.y, Math.hypot(a.x - b.x, a.z - b.z));
      a.add(b).multiplyScalar(0.5);
      const d = a.distanceTo(camera);
      if (d > 9000) continue;
      const mesh = this.kinds.get(car)![d < NEAR ? 0 : 1];
      if (mesh.count >= mesh.instanceMatrix.count) continue;
      q.setFromEuler(e.set(turned ? -pitch : pitch, -heading + (turned ? Math.PI : 0), 0, 'YXZ'));
      mesh.setMatrixAt(mesh.count++, m.compose(a, q, one));
    }
  }
  end(): void { for (const p of this.kinds.values()) for (const g of p) { g.visible = g.count > 0; g.instanceMatrix.needsUpdate = true; } }
}
