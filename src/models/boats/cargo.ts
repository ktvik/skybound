import type { BufferGeometry } from 'three';
import { type Finish, MeshBuilder, Pattern } from '../kit/meshBuilder';
import type { Vessel } from './kit/types';

/** Container ship. */
const shape = (): BufferGeometry => {
  const b = new MeshBuilder();
  const hull: Finish = { color: 0x1d3350, rough: 0.5 };
  b.surface(24, 6, (u, v) => { const t = Math.min(1, (1 - Math.abs(u * 2 - 1)) * (u < 0.5 ? 9 : 5)); return [-12 * Math.pow(t, 0.6), -2 + v * 11 + (u > 0.94 ? 2 : 0), 82 - u * 168]; }, hull).surface(24, 6, (u, v) => { const t = Math.min(1, (1 - Math.abs(u * 2 - 1)) * (u < 0.5 ? 9 : 5)); return [12 * Math.pow(t, 0.6), -2 + v * 11 + (u > 0.94 ? 2 : 0), 82 - u * 168]; }, hull);
  b.box(22, 0.4, 150, { y: 8.6 }, { color: 0x6b2c22, rough: 0.8 }).box(20, 16, 12, { y: 17, z: 66 }, { color: 0xe9e8e2, rough: 0.5 }).box(25, 3, 6, { y: 25, z: 62 }, { color: 0x1a242c, rough: 0.2, glow: 1 }).rod([0, 25, 72], [0, 33, 72], 2.4, 2, { color: 0xc8452a, rough: 0.5 });
  const cols = [0xa63d2a, 0x2a5f8c, 0x3f7a52, 0xc48b33, 0x7d8488, 0x8a2f3f];
  for (let i = 0; i < 9; i++) for (let j = 0; j < 7; j++) for (let k = 0; k < 2 + ((i * 3 + j) % 4); k++) b.box(2.5, 2.6, 12.4, { x: -7.8 + j * 2.6, y: 10.2 + k * 2.65, z: 48 - i * 13.4 }, { color: cols[(i * 5 + j * 3 + k) % 6]!, rough: 0.7, pattern: Pattern.cladding });
  return b.build();
};

const vessel: Vessel = { id: 'cargo', order: 200, length: 168, beam: 28, draft: 8, shape, cruise: { speed: 7.2, depth: 22, share: 0.35 } };
export default vessel;
