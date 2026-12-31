import * as THREE from 'three';
import { eachMesh } from '@/core/three';
import modelUrl from '@/assets/models/plane.glb?url';
import { loadModel } from '@/core/assets';
import { cloth, metal, tube, v3 } from '@/crafts/common/build/materials';

/** Door opening on the left side, in the aeroplane's own space; matches tools/build_jump_door.py. */
export const DOOR = { front: 1.42, rear: 2.58, sill: -0.49, top: 0.86, wall: -0.82, floor: -0.52 } as const;

/** Single-engine turboprop used both as jump ship and tow plane. */
export class Plane {
  readonly object: THREE.Group;
  private readonly prop: THREE.Object3D | undefined;
  private readonly disc: THREE.Mesh;

  private constructor(scene: THREE.Group) {
    this.object = new THREE.Group();
    this.object.add(scene);
    eachMesh(scene, (m) => {
      m.castShadow = m.receiveShadow = true;
      m.userData.shared = true;
      if (m.name === 'windows' || m.name === 'door_window') {
        m.castShadow = false;
        m.material = new THREE.MeshPhysicalMaterial({ color: 0x8fa6b4, roughness: 0.05, transparent: true, depthWrite: false, opacity: 0.32, side: THREE.DoubleSide, envMapIntensity: 1.5 });
      }
    });
    this.object.add(cabin());
    this.prop = scene.getObjectByName('propeller');
    this.disc = new THREE.Mesh(new THREE.CircleGeometry(1.32, 40), new THREE.MeshBasicMaterial({ color: 0x1c2026, transparent: true, opacity: 0.22, side: THREE.DoubleSide, depthWrite: false }));
    this.disc.position.set(0, 0.13, -4.95);
    this.object.add(this.disc);
  }

  static async load(): Promise<Plane> { return new Plane(await loadModel(modelUrl)); }

  /** Ready to drop jumpers: door rolled up under the ceiling, green light on. */
  openDoor(): void {
    for (const name of ['door', 'door_window']) { const o = this.object.getObjectByName(name); if (o) o.visible = false; }
    const roll = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, DOOR.rear - DOOR.front, 14).rotateX(Math.PI / 2), cloth(0xd9d5ca, 0.5));
    roll.position.set(-0.58, 0.88, (DOOR.front + DOOR.rear) / 2);
    const light = new THREE.Mesh(new THREE.SphereGeometry(0.028, 12, 8), new THREE.MeshStandardMaterial({ color: 0x0c3015, emissive: 0x2bff5e, emissiveIntensity: 2.4 }));
    light.position.set(-0.74, 0.5, DOOR.front - 0.12);
    this.object.add(roll, light);
  }

  spin(dt: number, power: number): void {
    if (this.prop) this.prop.rotation.z += dt * power * 47;
    (this.disc.material as THREE.MeshBasicMaterial).opacity = power * 0.24;
  }
}

/** Fittings: two straddle benches, a grab rail and frames along the walls. */
function cabin(): THREE.Group {
  const g = new THREE.Group();
  const pad = cloth(0x2b3a4a, 0.85), alu = metal(0xaeb4ba, 0.45), frame = cloth(0x8d918f, 0.7);
  const box = (w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number): void => {
    const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
    b.position.set(x, y, z);
    b.castShadow = b.receiveShadow = true;
    g.add(b);
  };
  // Benches stop short of the door so there is room to crouch.
  for (const x of [-0.34, 0.34]) {
    box(0.26, 0.09, 2.5, pad, x, DOOR.floor + 0.3, -0.25);
    for (const z of [-1.3, -0.25, 0.8]) box(0.2, 0.26, 0.05, alu, x, DOOR.floor + 0.13, z);
  }
  g.add(tube(v3(0.42, 0.84, -1.4), v3(0.42, 0.84, 3.1), 0.014, alu));
  g.add(tube(v3(-0.76, -0.1, DOOR.rear + 0.06), v3(-0.76, 0.45, DOOR.rear + 0.06), 0.014, alu));
  for (const z of [-1.1, -0.2, 0.7, 1.6, 2.5]) box(0.03, 1.15, 0.05, frame, 0.79, 0, z);
  return g;
}
