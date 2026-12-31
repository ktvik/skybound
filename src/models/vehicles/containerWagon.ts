import * as THREE from 'three';
import { box, merge, WHITE } from '../kit/simple';
import { bogies, DARK } from './kit/rail';

/** Flat wagon with one container, which takes the instance colour. */
export const containerWagon = (): THREE.BufferGeometry => merge([...bogies(18), box(2.7, 0.4, 18, 0, 1.05, 0, DARK), box(2.5, 2.6, 12.2, 0, 2.56, 0, WHITE), box(2.52, 0.12, 12.24, 0, 3.8, 0, 0x6b6f72)]);
