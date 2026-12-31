import * as THREE from 'three';
import { MeshBuilder } from '../kit/meshBuilder';

/** Height of the crossarm, and how far out the wires hang, m. */
export const HEIGHT = 15.5, ARM = 3.6;

/** Two impregnated poles with a crossarm and three insulators, across x. */
export function powerMast(): THREE.BufferGeometry {
  const b = new MeshBuilder(), wood = { color: 0x5b4a39, rough: 0.9 };
  for (const x of [-2, 2]) b.rod([x, -2, 0], [x, HEIGHT + 0.4, 0], 0.17, 0.12, wood, 7);
  b.box(ARM * 2 + 0.8, 0.2, 0.2, { y: HEIGHT }, { color: 0x7d858b, rough: 0.5, metal: 0.5 }).rod([-2, HEIGHT - 0.2, 0], [2, HEIGHT - 4, 0], 0.05, 0.05, wood, 4).rod([2, HEIGHT - 0.2, 0], [-2, HEIGHT - 4, 0], 0.05, 0.05, wood, 4);
  for (const x of [-ARM, 0, ARM]) b.rod([x, HEIGHT, 0], [x, HEIGHT - 1, 0], 0.09, 0.09, { color: 0x4a2f25, rough: 0.2 }, 6);
  return b.build();
}
