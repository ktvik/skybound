import * as THREE from 'three';
import { box, gabled, merge, WHITE, windows } from '../kit/simple';

/** Two-storey farmhouse with a chimney. The walls take the instance colour. */
export const farmHouse = (): THREE.BufferGeometry => merge([
  ...gabled(7.6, 5, 11, 3.4, WHITE, 0x3c3a3a),
  ...windows(7.6, 11, 1.7, 3), ...windows(7.6, 11, 4.1, 3),
  box(0.8, 2.4, 0.8, 1.2, 8, 2, 0x7a4a3a),
  box(1.2, 2.2, 0.14, 0, 1.1, 5.55, 0x2f3f3a),
]);
