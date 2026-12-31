import type { BufferGeometry } from 'three';
import { type Finish, MeshBuilder } from '../kit/meshBuilder';
import type { Vessel } from './kit/types';

/** Cruise ship, some 290 m. */
const shape = (): BufferGeometry => {
  const b = new MeshBuilder(), white: Finish = { color: 0xf0f1f0, rough: 0.35 }, dark: Finish = { color: 0x15304c, rough: 0.4 }, glass: Finish = { color: 0x16222b, rough: 0.12, glow: 1.1 };
  for (const m of [-1, 1]) for (const [y0, y1, f] of [[-3, 5.5, dark], [5.5, 13, white]] as const) b.surface(36, 4, (u, v) => {
    const t = Math.min(1, u * 9, (1 - u) * 4.2), y = y0 + (y1 - y0) * v, rake = u > 0.8 ? (u - 0.8) * (y + 3) * 4.2 : 0;
    return [m * 16 * Math.pow(Math.max(t, 0), 0.62), y, 143 - u * 278 - rake];
  }, f, [278, 8]);
  b.box(31, 0.5, 236, { y: 13, z: 14 }, white);
  for (let i = 0; i < 8; i++) {
    const l = 222 - i * 9, z = 16 + i * 2.2, y = 14.6 + i * 2.9;
    b.box(30.5, 2.8, l, { y, z }, white);
    // Balconies: a dark band with white partitions.
    for (const m of [-1, 1]) { b.box(0.5, 1.7, l - 6, { x: m * 15.15, y, z }, glass); for (let k = -l / 2 + 5; k < l / 2 - 4; k += 6.4) b.box(0.9, 2.1, 0.35, { x: m * 15.25, y, z: z + k }, white); }
  }
  b.box(34, 3, 12, { y: 36.4, z: -76 }, white).box(34.2, 1.5, 12.1, { y: 36.7, z: -76.2 }, glass).box(26, 3.4, 120, { y: 39.2, z: 22 }, white).box(26.2, 1.4, 112, { y: 39.4, z: 22 }, glass);
  b.box(13, 12, 17, { y: 46, z: 66, rx: 0.12 }, { color: 0x1f4f86, rough: 0.35 }).box(9, 3, 9, { y: 53, z: 68 }, dark).rod([0, 38, -60], [0, 56, -56], 0.9, 0.4, white).box(9, 0.8, 1.6, { y: 50, z: -57 }, white);
  for (const m of [-1, 1]) for (let i = 0; i < 9; i++) b.rounded(3.2, 2.6, 9.5, 0.9, { x: m * 16.3, y: 12.4, z: -46 + i * 14 }, { color: 0xd8632a, rough: 0.4 });
  return b.build();
};

const vessel: Vessel = { id: 'cruise', order: 240, length: 290, beam: 35, draft: 8, shape };
export default vessel;
