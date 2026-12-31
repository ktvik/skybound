import type { BufferGeometry } from 'three';
import { type Finish, MeshBuilder } from '../kit/meshBuilder';
import type { Vessel } from './kit/types';
import { PANE, workHull } from './kit/workHull';

/** Rescue vessel of Redningsselskapet, 22 m: white hull with a red band, orange deck, high wheelhouse. */
const shape = (): BufferGeometry => {
  const b = new MeshBuilder(), white: Finish = { color: 0xf4f4f0, rough: 0.35 }, red: Finish = { color: 0xc6261f, rough: 0.4 }, dark: Finish = { color: 0x20262b, rough: 0.7 };
  workHull(b, 22, 6.2, [[-1.1, 0.15, dark], [0.15, 1.2, white], [1.2, 1.75, red], [1.75, 2.4, white]], 1.5);
  b.box(5.6, 0.15, 17, { y: 1.9, z: 1.8 }, { color: 0x4a5257, rough: 0.9 }).rounded(4.6, 2.2, 8.6, 0.35, { y: 3, z: -1.4 }, white).box(4.7, 0.8, 7.4, { y: 3.4, z: -1.6 }, PANE).rounded(4.2, 1.9, 4.4, 0.4, { y: 4.9, z: -1.6 }, white).box(4.35, 0.85, 3.9, { y: 5.1, z: -1.7 }, PANE).box(4.4, 0.16, 4.8, { y: 5.95, z: -1.5 }, red);
  b.rod([0, 6, 0], [0, 10.2, 0.6], 0.14, 0.06, white).box(2, 0.14, 0.2, { y: 8, z: 0.3 }, white).rounded(1.9, 0.7, 3.6, 0.3, { y: 2.6, z: 7 }, { color: 0xe2601a, rough: 0.6 }).rod([1.9, 1.9, 5], [1.9, 4.4, 5.4], 0.12, 0.1, white);
  for (const m of [-1, 1]) { b.rod([m * 2.8, 2.9, -7], [m * 2.8, 2.9, 9.6], 0.03, 0.03, white, 4); for (let z = -7; z < 10; z += 1.8) b.rod([m * 2.8, 2, z], [m * 2.8, 2.9, z], 0.025, 0.025, white, 4); }
  return b.build();
};

const vessel: Vessel = { id: 'rescue', order: 270, length: 22, beam: 6.2, draft: 1.1, shape };
export default vessel;
