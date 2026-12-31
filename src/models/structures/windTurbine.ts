import * as THREE from 'three';
import { TAU } from '@/core/math';
import { MeshBuilder, type Finish } from '../kit/meshBuilder';

const WHITE: Finish = { color: 0xe6e8e8, rough: 0.45 }, LAMP: Finish = { color: 0xff2a1a, rough: 0.3, glow: 3 };

/** Tower and nacelle, foot at the origin, nose towards -Z. */
export const turbineTower = (hub: number, rotor: number): THREE.BufferGeometry => {
  const k = rotor / 130, b = new MeshBuilder();
  b.rod([0, -3, 0], [0, hub - 1.6 * k, 0], 2.3 * k, 1.5 * k, WHITE, 20).rounded(4 * k, 4.1 * k, 11 * k, 0.8 * k, { y: hub, z: 1.6 * k }, WHITE);
  return b.box(0.7, 0.8, 0.7, { y: hub + 2.5 * k, z: 5 * k }, LAMP).build();
};
/** Three blades round the origin, turning about Z. */
export const turbineBlades = (rotor: number): THREE.BufferGeometry => {
  const R = rotor / 2, b = new MeshBuilder();
  for (let i = 0; i < 3; i++) {
    const a = (i * TAU) / 3, c = Math.cos(a), s = Math.sin(a);
    b.surface(10, 14, (u, v) => {
      // Round at the root, a broad shoulder, then a thin twisted wing.
      const r = R * (0.015 + 0.985 * v), chord = R * (v < 0.2 ? 0.035 + 0.035 * Math.sin((v / 0.2) * 1.57) : 0.07 * (1 - (v - 0.2) * 1.08)), thick = Math.max(0.12, 0.9 - v * 3.4), twist = 0.35 * (1 - v) ** 2;
      const p = u * TAU, x = Math.cos(p) * chord * 0.5 + (v > 0.05 ? chord * 0.16 : 0), z = Math.sin(p) * chord * 0.5 * thick, x1 = x * Math.cos(twist) - z * Math.sin(twist), z1 = x * Math.sin(twist) + z * Math.cos(twist);
      return [x1 * c - r * s, x1 * s + r * c, z1 - v * v * R * 0.03];
    }, WHITE);
  }
  return b.sphere(R * 0.03, {}, WHITE, 1, 1, 1.25).build();
};
