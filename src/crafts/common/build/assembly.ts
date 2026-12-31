import * as THREE from 'three';
import { tube } from './materials';

export type Add = (g: THREE.BufferGeometry, m: THREE.Material, to?: THREE.Object3D) => THREE.Mesh;
export type Rod = (a: THREE.Vector3, b: THREE.Vector3, radius: number, m: THREE.Material, to?: THREE.Object3D) => THREE.Mesh;

/** Tools for putting a model together: `add` a mesh or a `rod` between two points to `home`, or to another part. */
export function assembler(home: THREE.Object3D): { add: Add; rod: Rod } {
  return {
    add(g, m, to = home) {
      const b = new THREE.Mesh(g, m);
      b.castShadow = b.receiveShadow = true;
      to.add(b);
      return b;
    },
    rod(a, b, radius, m, to = home) {
      const t = tube(a, b, radius, m, 12);
      t.castShadow = true;
      to.add(t);
      return t;
    },
  };
}
