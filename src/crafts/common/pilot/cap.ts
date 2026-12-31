import * as THREE from 'three';
import { TAU } from '@/core/math';
import { cloth, plastic } from '../build/materials';

/** Bare head with a peaked cap and sunglasses, for people on the ground. Same origin as the helmet. */
export function buildCapHead(cap: number, skin = 0xb98a6d): THREE.Group {
  const g = new THREE.Group();
  const add = (geometry: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number): THREE.Mesh => {
    const b = new THREE.Mesh(geometry, m);
    b.position.set(x, y, z);
    b.castShadow = true;
    g.add(b);
    return b;
  };
  const flesh = cloth(skin, 0.6), fabric = cloth(cap, 0.8), hair = cloth(0x3a2a1e, 0.9), dark = plastic(0x101216, 0.15);
  add(new THREE.SphereGeometry(1, 28, 20), flesh, 0, -0.005, 0).scale.set(0.078, 0.112, 0.096);
  add(new THREE.SphereGeometry(1, 20, 14), flesh, 0, -0.062, -0.028).scale.set(0.056, 0.05, 0.062); // jaw
  add(new THREE.SphereGeometry(1, 20, 14, 0, Math.PI), hair, 0, -0.004, 0.006).scale.set(0.083, 0.088, 0.098); // back of the head
  add(new THREE.ConeGeometry(0.014, 0.045, 10), flesh, 0, -0.022, -0.1).rotation.x = -0.25;
  for (const s of [-1, 1]) {
    add(new THREE.SphereGeometry(1, 12, 8), flesh, s * 0.08, -0.015, 0.008).scale.set(0.01, 0.028, 0.018);
    add(new THREE.SphereGeometry(1, 14, 10), dark, s * 0.032, 0.008, -0.087).scale.set(0.027, 0.02, 0.012);
  }
  add(new THREE.SphereGeometry(1, 28, 12, 0, TAU, 0, Math.PI / 2), fabric, 0, 0.034, 0.002).scale.set(0.087, 0.086, 0.105);
  const peak = add(new THREE.CylinderGeometry(0.082, 0.082, 0.006, 28, 1, false, Math.PI / 2, Math.PI), fabric, 0, 0.036, -0.062);
  peak.scale.z = 1.25;
  peak.rotation.x = 0.12;
  return g;
}
