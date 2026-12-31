import * as THREE from 'three';
import { clamp, damp, TAU } from '@/core/math';
import { cloth, gelcoat, metal } from '../build/materials';

export interface EngineSpec {
  /** Thrust standing still at full power, N, and the speed where the propeller stops pulling, m/s. */
  thrust: number;
  zero: number;
  /** Crankshaft revs at full power, for the rev counter. */
  revs: number;
  radius: number;
  blades: number;
}

/** Piston engine with a propeller: lags the throttle, idles, windmills down when stopped. Shaft along Z. */
export class Engine {
  readonly object = new THREE.Group();
  running = false;
  /** Share of full revs, 0..1. */
  speed = 0;
  private readonly prop = new THREE.Group();
  private readonly disc: THREE.Mesh;

  constructor(readonly spec: EngineSpec, blade = 0x17191c, tip = 0xe9e4d6, spinner?: number) {
    const { radius, blades } = spec;
    const g = new THREE.BoxGeometry(0.13, radius, 0.02, 4, 16, 1), p = g.attributes.position!;
    for (let i = 0; i < p.count; i++) {
      const t = p.getY(i) / radius + 0.5, twist = 0.95 - t * 0.72, k = 0.55 + 1.1 * t * (1.25 - t) - Math.max(0, t - 0.9) * 4;
      const x = p.getX(i) * k * (radius / 0.85), z = p.getZ(i) * (1.6 - t) * (1 - Math.abs(p.getX(i)) / 0.09);
      p.setXYZ(i, x * Math.cos(twist) - z * Math.sin(twist), t * radius, x * Math.sin(twist) + z * Math.cos(twist));
    }
    g.computeVertexNormals();
    const paint = cloth(blade, 0.35), end = new THREE.MeshStandardMaterial({ color: tip, roughness: 0.5 });
    for (let i = 0; i < blades; i++) {
      const arm = new THREE.Group(), mark = new THREE.Mesh(new THREE.BoxGeometry(0.055, radius * 0.07, 0.007), end), m = new THREE.Mesh(g, paint);
      mark.position.y = radius * 0.93;
      m.castShadow = true;
      arm.add(m, mark);
      arm.rotation.z = (i / blades) * TAU;
      this.prop.add(arm);
    }
    this.prop.add(new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.07, 18).rotateX(Math.PI / 2), metal(0x8e9399)));
    if (spinner !== undefined) {
      const cone = new THREE.Mesh(new THREE.SphereGeometry(1, 28, 14, 0, TAU, 0, Math.PI / 2).rotateX(-Math.PI / 2), gelcoat(spinner));
      cone.scale.set(0.135, 0.135, 0.26);
      cone.position.z = 0.03;
      this.prop.add(cone);
    }
    this.disc = new THREE.Mesh(new THREE.RingGeometry(0.08, radius, 48), new THREE.MeshBasicMaterial({ color: 0x20242a, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false }));
    this.object.add(this.prop, this.disc);
  }

  get rpm(): number { return this.speed * this.spec.revs; }

  update(dt: number, throttle: number): void {
    this.speed = damp(this.speed, this.running ? 0.28 + 0.72 * throttle : 0, this.running ? 2.6 : 1.3, dt);
  }
  /** Pull at airspeed `v`, N. A stopped propeller only drags. */
  pull(v: number): number {
    const { thrust, zero } = this.spec;
    if (!this.running && this.speed < 0.2) return -0.05 * v * v;
    const f = clamp((this.speed - 0.28) / 0.72);
    return thrust * f ** 1.5 * Math.max(-0.1, 1 - v / zero);
  }
  spin(dt: number): void {
    // Slower than life at speed, or the frames would freeze it.
    this.prop.rotation.z += Math.min(this.speed * 95 * dt, 1.15);
    (this.disc.material as THREE.MeshBasicMaterial).opacity = Math.max(0, this.speed - 0.15) * 0.26;
    this.prop.visible = this.speed < 0.75;
  }
}
