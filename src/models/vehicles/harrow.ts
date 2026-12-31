import * as THREE from 'three';
import { box, merge } from '../kit/simple';

/** Implement a tractor pulls over the field. */
export const harrow = (): THREE.BufferGeometry => merge([box(5.6, 0.45, 2.2, 0, 0.55, 0, 0x8d2a1c), box(0.2, 0.2, 3, 0, 0.7, -2.2, 0x33373a), ...Array.from({ length: 9 }, (_, i) => box(0.08, 0.7, 0.3, -2.4 + i * 0.6, 0.25, 0.8, 0x4a4e50)), box(0.4, 1, 1, -2.7, 0.5, 0, 0x1a1c1e), box(0.4, 1, 1, 2.7, 0.5, 0, 0x1a1c1e)]);
