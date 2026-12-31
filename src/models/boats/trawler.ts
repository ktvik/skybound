import type { BufferGeometry } from 'three';
import { type Finish, MeshBuilder } from '../kit/meshBuilder';
import type { Vessel } from './kit/types';
import { PANE, workHull } from './kit/workHull';

/** Coastal trawler, 28 m: wheelhouse in front, gallows and drum aft. */
const shape = (): BufferGeometry => {
  const b = new MeshBuilder(), paint: Finish = { color: 0x1f5a48, rough: 0.45 }, red: Finish = { color: 0x8a2a22, rough: 0.6 }, white: Finish = { color: 0xf0efe8, rough: 0.45 }, steel: Finish = { color: 0xc97b22, rough: 0.55 };
  workHull(b, 28, 8, [[-2, 0.2, red], [0.2, 2.6, paint], [2.6, 3.3, white]], 2.6);
  b.box(7.2, 0.2, 21, { y: 2.4, z: 2.5 }, { color: 0x6a6f68, rough: 0.9 });
  b.box(6.2, 2.7, 8.4, { y: 4, z: -5 }, white).box(6.25, 0.7, 7.6, { y: 4.4, z: -5 }, PANE).box(5, 2.4, 4.2, { y: 6.6, z: -6 }, white).box(5.1, 1, 4, { y: 6.9, z: -6.1 }, PANE).box(5.6, 0.18, 5, { y: 7.9, z: -5.9 }, white);
  b.rod([0, 7.9, -5], [0, 13.6, -4.6], 0.16, 0.08, white).box(2.2, 0.1, 0.12, { y: 11, z: -4.8 }, white).rounded(1.2, 2.6, 1.4, 0.2, { x: 1.9, y: 5.2, z: 0.2 }, paint);
  for (const m of [-1, 1]) b.rod([m * 3.3, 2.4, 11], [m * 2.6, 8, 10.6], 0.17, 0.14, steel);
  b.rod([-2.6, 8, 10.6], [2.6, 8, 10.6], 0.17, 0.17, steel).rod([-2, 3.7, 8.6], [2, 3.7, 8.6], 1.1, 1.1, { color: 0x2f6d58, rough: 1 }, 12).rod([2.4, 2.4, 3.6], [2.4, 6.6, 3.6], 0.2, 0.18, steel).rod([2.4, 6.6, 3.6], [-1.6, 7.9, 6], 0.14, 0.1, steel).box(2.6, 0.9, 2, { x: -1.2, y: 2.9, z: 3 }, { color: 0x3b6ea8, rough: 0.7 });
  return b.build();
};

const vessel: Vessel = { id: 'trawler', order: 260, length: 28, beam: 8, draft: 2, shape };
export default vessel;
