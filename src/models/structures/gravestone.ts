import * as THREE from 'three';
import { MeshBuilder } from '../kit/meshBuilder';

/** Headstone. Colour comes from the instance. */
export const gravestone = (): THREE.BufferGeometry => new MeshBuilder().rounded(0.62, 0.85, 0.16, 0.06, { y: 0.45 }, { color: 0xffffff, rough: 0.6, tint: 1 }).build();
