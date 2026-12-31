import * as THREE from 'three';
import { Noise2D } from '@/core/noise';
import { paint } from '../kit/worldMaterial';
import { WHITE } from '../kit/simple';

/** Loose rock. */
export function boulder(): THREE.BufferGeometry {
  const n = new Noise2D(5);
  const g = new THREE.IcosahedronGeometry(1, 2);
  const p = g.attributes.position!;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const k = 0.85 + 0.35 * n.fbm(v.x * 1.4 + v.y, v.z * 1.4 - v.y, 3);
    p.setXYZ(i, v.x * k * 1.25, v.y * k * 0.8, v.z * k);
  }
  g.computeVertexNormals();
  return paint(g, WHITE);
}
