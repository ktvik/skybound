import * as THREE from 'three';
import { box, merge } from '../kit/simple';
import { paint, worldMaterial } from '../kit/worldMaterial';

/** Striped windsock that swings and droops with the local wind. */
export class Windsock {
  readonly object = new THREE.Group();
  private readonly sock: THREE.Group;

  constructor() {
    const pole = new THREE.Mesh(merge([box(0.1, 6, 0.1, 0, 3, 0, 0xd8d8d4)]), worldMaterial);
    this.sock = new THREE.Group();
    this.sock.position.y = 5.9;
    const parts: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 5; i++) {
      const g = new THREE.CylinderGeometry(0.42 - i * 0.045, 0.375 - i * 0.045, 0.62, 12, 1, true);
      g.rotateX(-Math.PI / 2).translate(0, 0, 0.35 + i * 0.62);
      parts.push(paint(g.toNonIndexed(), i % 2 ? 0xf2efe6 : 0xe2541b));
    }
    this.sock.add(new THREE.Mesh(merge(parts), worldMaterial));
    this.object.add(pole, this.sock);
    this.object.scale.setScalar(1.6);
  }

  update(wind: THREE.Vector3, time: number): void {
    const speed = Math.hypot(wind.x, wind.z);
    this.sock.rotation.order = 'YXZ';
    this.sock.rotation.y = Math.atan2(wind.x, wind.z) + Math.sin(time * 1.7) * 0.08;
    this.sock.rotation.x = Math.max(0, 1.25 - speed * 0.19) + Math.sin(time * 5) * 0.03;
  }
}
