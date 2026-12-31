import type { BufferGeometry } from 'three';
import { type Finish, MeshBuilder } from '../kit/meshBuilder';
import type { Vessel } from './kit/types';
import { PANE, RAIL, workHull } from './kit/workHull';

/** Purse seiner and pelagic trawler of the North Sea, 68 m: dark hull, white house amidships and forward, cranes and net drums aft. */
const shape = (): BufferGeometry => {
  const b = new MeshBuilder(), blue: Finish = { color: 0x17365e, rough: 0.42 }, red: Finish = { color: 0x8a2a22, rough: 0.6 }, white: Finish = { color: 0xf1f1ec, rough: 0.42 }, deck: Finish = { color: 0x3f5a4c, rough: 0.85 }, steel: Finish = { color: 0xd9a22a, rough: 0.5 }, net: Finish = { color: 0x27403a, rough: 1 };
  workHull(b, 68, 14, [[-4, 0.4, red], [0.4, 5.2, blue], [5.2, 6.2, white]], 4.2);
  b.box(13, 0.3, 40, { y: 5, z: 10 }, deck).box(11.5, 0.3, 24, { y: 7.4, z: -17 }, deck);
  b.box(12, 5.2, 21, { y: 9, z: -12 }, white).box(12.1, 0.9, 20, { y: 9.6, z: -12 }, PANE).box(11, 3, 15, { y: 13, z: -13 }, white).box(12.6, 3, 9, { y: 16, z: -15 }, white).box(12.8, 1.4, 8.6, { y: 16.4, z: -15.2 }, PANE).box(13, 0.3, 10, { y: 17.7, z: -15 }, white);
  b.rod([0, 17.8, -13], [0, 29, -12], 0.42, 0.18, white).box(5, 0.2, 0.3, { y: 23, z: -12.6 }, white).box(3.6, 0.35, 0.5, { y: 20.6, z: -13.4 }, white).sphere(1, { x: 3.4, y: 19, z: -11.6 }, white).sphere(0.8, { x: -3.4, y: 18.8, z: -11.6 }, white);
  for (const m of [-1, 1]) {
    b.rounded(2, 7.5, 3.4, 0.4, { x: m * 4.4, y: 10.5, z: 2 }, blue).box(1.6, 0.6, 3, { x: m * 4.4, y: 14.5, z: 2 }, { color: 0x20242a, rough: 0.8 });
    b.rod([m * 5.8, 6, 24], [m * 5.8, 14, 26], 0.4, 0.35, steel).rod([m * 5.8, 5, 28.5], [m * 5.8, 14, 26], 0.3, 0.3, steel);
    for (let z = -8; z < 30; z += 2) b.rod([m * 6.7, 6, z], [m * 6.7, 7.2, z], 0.04, 0.04, RAIL, 4);
    b.rod([m * 6.7, 7.2, -8], [m * 6.7, 7.2, 30], 0.05, 0.05, RAIL, 4);
  }
  b.rod([-5.8, 14, 26], [5.8, 14, 26], 0.45, 0.45, steel).rod([-3.6, 7.3, 21], [3.6, 7.3, 21], 2, 2, net, 14).rod([-3.6, 7, 15], [3.6, 7, 15], 1.7, 1.7, net, 14);
  b.rod([4.6, 5, 9], [4.6, 11.5, 9], 0.5, 0.45, steel).rod([4.6, 11.5, 9], [-1, 14.5, 17], 0.34, 0.24, steel).rod([-4.8, 7.5, -27], [-4.8, 12, -27], 0.4, 0.36, steel).rod([-4.8, 12, -27], [1, 13.6, -24], 0.28, 0.2, steel);
  b.box(4.2, 1.6, 6, { x: 0, y: 6, z: 8 }, { color: 0x9aa3a6, rough: 0.6 }).rounded(1.8, 1.6, 6, 0.5, { x: 6, y: 11.6, z: -4 }, { color: 0xe06a1c, rough: 0.5 });
  return b.build();
};

const vessel: Vessel = { id: 'seiner', order: 250, length: 68, beam: 14, draft: 4, shape };
export default vessel;
