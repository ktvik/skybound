import type * as THREE from 'three';
import { box } from '../../kit/simple';

export const DARK = 0x1a1d20, GLASS = 0x1b2830;
/** Two bogies under a vehicle of a length. */
export const bogies = (l: number): THREE.BufferGeometry[] => [box(2.2, 0.8, 3, 0, 0.45, -l / 2 + 3, DARK), box(2.2, 0.8, 3, 0, 0.45, l / 2 - 3, DARK)];
