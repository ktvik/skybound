import * as THREE from 'three';
import { Cords } from '../../common/canopy/cords';
import { damp, TAU } from '@/core/math';
import { cloth, metal, plastic, tube, v3 } from '../../common/build/materials';

/** Backpack engine: safety cage, tank, engine block and a spinning propeller. */
export class Paramotor {
  readonly object = new THREE.Group();
  /** 0..1 of full power, lagging the throttle like a real two-stroke. */
  rpm = 0;
  private readonly prop = new THREE.Group();
  private readonly disc: THREE.Mesh;

  constructor() {
    const alu = metal(0xc9ced3), dark = plastic(0x1f2327, 0.5);
    const ring = (r: number, w: number): THREE.Mesh => new THREE.Mesh(new THREE.TorusGeometry(r, w, 8, 56), alu);
    this.object.add(ring(0.74, 0.011), ring(0.4, 0.007));
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU + 0.39;
      this.object.add(tube(v3(Math.cos(a) * 0.12, Math.sin(a) * 0.12, -0.03), v3(Math.cos(a) * 0.74, Math.sin(a) * 0.74, 0), 0.006, alu, 6));
    }
    // Netting keeps lines out of the propeller.
    const net = new Cords(80, 0x2a2e34, 0.0015);
    for (let i = 0; i < 40; i++) for (const s of [1, -1]) {
      const a = (i / 40) * TAU, b = a + s * 0.5;
      net.add(v3(Math.cos(a) * 0.74, Math.sin(a) * 0.74, 0), v3(Math.cos(b) * 0.2, Math.sin(b) * 0.2, -0.02));
    }
    this.object.add(net.done().mesh);
    const add = (geo: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number): void => {
      const mesh = new THREE.Mesh(geo, m);
      mesh.position.set(x, y, z);
      mesh.castShadow = true;
      this.object.add(mesh);
    };
    add(new THREE.BoxGeometry(0.2, 0.24, 0.16), dark, 0, 0.02, -0.08);
    for (let i = 0; i < 5; i++) add(new THREE.BoxGeometry(0.16, 0.008, 0.14), alu, 0, 0.15 + i * 0.022, -0.08);
    add(new THREE.CapsuleGeometry(0.09, 0.22, 4, 12).rotateZ(Math.PI / 2), new THREE.MeshPhysicalMaterial({ color: 0xe8e4d8, roughness: 0.3 }), 0, -0.36, -0.1);
    add(new THREE.CapsuleGeometry(0.045, 0.22, 4, 10), metal(0x8a8d90), 0.17, 0.02, -0.06);
    const blade = new THREE.BoxGeometry(0.075, 0.62, 0.014, 1, 6, 1);
    const p = blade.attributes.position!;
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i) + 0.31, tw = 0.7 - y * 0.75, k = 1 - y * 0.75;
      const x = p.getX(i) * k, z = p.getZ(i);
      p.setXYZ(i, x * Math.cos(tw) - z * Math.sin(tw), y, x * Math.sin(tw) + z * Math.cos(tw));
    }
    blade.computeVertexNormals();
    for (const r of [0, Math.PI]) {
      const m = new THREE.Mesh(blade, cloth(0x15171a, 0.4));
      m.rotation.z = r;
      this.prop.add(m);
    }
    this.prop.position.z = 0.09;
    this.disc = new THREE.Mesh(new THREE.CircleGeometry(0.63, 40), new THREE.MeshBasicMaterial({ color: 0x20242a, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false }));
    this.disc.position.z = 0.09;
    this.object.add(this.prop, this.disc);
  }

  update(dt: number, running: boolean, throttle: number): void {
    this.rpm = damp(this.rpm, running ? 0.22 + 0.78 * throttle : 0, running ? 3 : 1.6, dt);
    this.prop.rotation.z += Math.min(this.rpm * 90 * dt, 1.1);
    (this.disc.material as THREE.MeshBasicMaterial).opacity = this.rpm * 0.32;
    this.prop.visible = this.rpm < 0.7;
  }
}
