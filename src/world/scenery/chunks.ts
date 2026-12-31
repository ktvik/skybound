import * as THREE from 'three';
import type { MeshBuilder } from '@/models/kit/meshBuilder';
import { finishMaterial } from '@/models/kit/finishMaterial';
import { disposeTree } from '@/core/three';

/** Keeps one `T` for each square of the ground, made when it is first asked for. */
export class Tiles<T> {
  private readonly map = new Map<string, T>();
  constructor(private readonly size: number, private readonly make: () => T) {}
  at(x: number, z: number): T {
    const key = `${Math.floor(x / this.size)},${Math.floor(z / this.size)}`;
    let t = this.map.get(key);
    if (!t) this.map.set(key, (t = this.make()));
    return t;
  }
  values(): Iterable<T> { return this.map.values(); }
}

/** Sorts static things into square tiles, so whatever lies behind the camera or far away costs nothing. */
export class Chunks {
  readonly group = new THREE.Group();
  private readonly list: { meshes: THREE.Object3D[]; x: number; z: number; r: number; reach: number }[] = [];

  add(mesh: THREE.Mesh, reach: number): void {
    mesh.geometry.computeBoundingSphere();
    const s = mesh.geometry.boundingSphere!;
    this.list.push({ meshes: [mesh], x: s.center.x, z: s.center.z, r: s.radius, reach });
    this.group.add(mesh);
  }
  /** Adds what has been built tile by tile. */
  addTiles(tiles: Tiles<MeshBuilder>, reach: number): void {
    for (const b of tiles.values()) if (!b.empty) this.add(new THREE.Mesh(b.build(), finishMaterial), reach);
  }
  update(camera: THREE.Vector3): void {
    for (const c of this.list) {
      const on = Math.hypot(c.x - camera.x, c.z - camera.z) - c.r < c.reach;
      for (const m of c.meshes) m.visible = on;
    }
  }
  get empty(): boolean { return !this.list.length; }
  dispose(): void { disposeTree(this.group); }
}
