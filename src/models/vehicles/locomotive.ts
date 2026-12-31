import * as THREE from 'three';
import { box, merge, WHITE } from '../kit/simple';
import { bogies, DARK, GLASS } from './kit/rail';

/** Electric freight locomotive. */
export const locomotive = (): THREE.BufferGeometry => merge([
  ...bogies(18), box(2.95, 2.6, 16.4, 0, 2.2, 0, WHITE), box(2.7, 0.45, 14.5, 0, 3.7, 0, 0x55595c), box(2.6, 1, 0.3, 0, 2.95, -8.2, GLASS), box(2.6, 1, 0.3, 0, 2.95, 8.2, GLASS),
  box(2.8, 1.2, 0.8, 0, 1.5, -8.5, 0xe0b52a), box(1.6, 0.08, 1.4, 0, 4.9, -3, DARK), box(0.08, 1, 0.08, 0, 4.4, -3, DARK),
]);
