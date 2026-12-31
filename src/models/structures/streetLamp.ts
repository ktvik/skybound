import * as THREE from 'three';
import { MeshBuilder } from '../kit/meshBuilder';

/** Height of the light, m. */
export const LAMP_HEIGHT = 6.7;

/** Street lamp whose arm reaches along z. */
export const streetLamp = (): THREE.BufferGeometry => new MeshBuilder().rod([0, -0.4, 0], [0, 6.6, 0], 0.07, 0.05, { color: 0x8b9094, rough: 0.5, metal: 0.4 }, 5).rod([0, 6.55, 0], [0, 6.8, 1.1], 0.04, 0.035, { color: 0x8b9094, rough: 0.5 }, 4).box(0.22, 0.09, 0.55, { y: 6.8, z: 1.35 }, { color: 0xfff0cf, glow: 2.4 }).build();
