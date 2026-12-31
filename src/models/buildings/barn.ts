import * as THREE from 'three';
import { box, gabled, merge, WHITE } from '../kit/simple';

/** Barn with a gate and a ramp. */
export const barn = (): THREE.BufferGeometry => merge([
  ...gabled(12, 6, 26, 5, WHITE, 0x55565a),
  box(5, 4.6, 0.2, 0, 2.3, 13.05, 0xe4e0d5), box(4.5, 4.2, 0.26, 0, 2.2, 13.05, 0x4a2018),
  box(0.2, 0.35, 26.1, -6.02, 5.7, 0, 0xe4e0d5), box(0.2, 0.35, 26.1, 6.02, 5.7, 0, 0xe4e0d5),
]);
