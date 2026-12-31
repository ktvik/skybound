import type { BufferGeometry } from 'three';
import { type Finish, MeshBuilder } from '../kit/meshBuilder';
import type { Vessel } from './kit/types';

/** Passenger catamaran of some 17 m, for the fjord routes. */
const shape = (): BufferGeometry => {
  const b = new MeshBuilder(), white: Finish = { color: 0xeef0f0, rough: 0.3 }, blue: Finish = { color: 0x1c3f66, rough: 0.35 }, glass: Finish = { color: 0x101a22, rough: 0.08, glow: 0.9 };
  for (const m of [-1, 1]) for (const [y0, y1, w, f] of [[-0.7, 0.25, 0.75, blue], [0.25, 1.5, 0.95, white]] as const) for (const s of [-1, 1]) b.surface(16, 2, (u, v) => {
    const t = Math.min(1, u * 14, (1 - u) * 3.2), k = Math.pow(Math.max(t, 0), 0.7);
    return [m * 1.95 + s * w * k * (0.62 + 0.38 * v), y0 + (y1 - y0) * v + (u > 0.75 ? (u - 0.75) * 1.6 * v : 0), 8.4 - u * 17];
  }, f, [17, 1]);
  b.box(5.4, 0.3, 14.6, { y: 1.55, z: 0.8 }, white).box(4.9, 2.1, 9.6, { y: 2.7, z: 1 }, white).box(5, 0.95, 9.2, { y: 2.95, z: 0.9 }, glass);
  b.box(4.6, 0.95, 0.12, { y: 2.95, z: -3.9, rx: 0.32 }, glass).box(3.4, 1.7, 3.4, { y: 4.4, z: -0.9 }, white).box(3.5, 0.75, 3.5, { y: 4.65, z: -0.95 }, glass).box(3.8, 0.12, 4, { y: 5.3, z: -0.8 }, white);
  b.rod([0, 5.3, 0.4], [0, 8, 0.9], 0.09, 0.05, white).box(1.5, 0.12, 0.2, { y: 6.4, z: 0.6 }, white).box(5.4, 0.16, 0.05, { y: 1.95, z: 8 }, blue);
  for (const m of [-1, 1]) for (let i = 0; i < 6; i++) b.rod([m * 2.6, 1.7, 5.9 + i * 0.42], [m * 2.6, 2.7, 5.9 + i * 0.42], 0.025, 0.025, white, 5);
  for (const m of [-1, 1]) b.rod([m * 2.6, 2.7, 5.9], [m * 2.6, 2.7, 8], 0.03, 0.03, white, 5);
  return b.build();
};

const vessel: Vessel = { id: 'fastboat', order: 220, length: 17, beam: 5, draft: 1, shape };
export default vessel;
