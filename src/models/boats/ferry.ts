import type { BufferGeometry } from 'three';
import { type Finish, MeshBuilder } from '../kit/meshBuilder';
import type { Vessel } from './kit/types';

/** Ro-ro ferry. */
const shape = (): BufferGeometry => {
  const b = new MeshBuilder();
  const white: Finish = { color: 0xeef0f0, rough: 0.35 };
  for (const m of [-1, 1]) b.surface(24, 5, (u, v) => { const t = Math.min(1, (1 - Math.abs(u * 2 - 1)) * 6); return [m * 13 * Math.pow(t, 0.5), -2 + v * 14, 85 - u * 178]; }, white);
  b.box(25, 0.4, 160, { y: 11.9 }, white);
  for (let i = 0; i < 4; i++) { b.box(24 - i, 3, 140 - i * 14, { y: 13.6 + i * 3, z: 4 + i * 4 }, white); b.box(24.2 - i, 1.1, 134 - i * 14, { y: 13.8 + i * 3, z: 4 + i * 4 }, { color: 0x16222b, rough: 0.15, glow: 1.2 }); }
  b.box(28, 3, 9, { y: 26, z: -46 }, white).box(28.2, 1.3, 9.1, { y: 26.4, z: -46 }, { color: 0x101a22, rough: 0.1, glow: 0.6 }).box(9, 9, 14, { y: 29, z: 44 }, { color: 0x1f4f86, rough: 0.4 });
  for (const m of [-1, 1]) b.box(0.2, 2.4, 60, { x: m * 13.05, y: 6, z: 10 }, { color: 0x1f4f86, rough: 0.4 });
  return b.build();
};

const vessel: Vessel = { id: 'ferry', order: 210, length: 178, beam: 28, draft: 6, shape, cruise: { speed: 9, depth: 18, share: 0.35 } };
export default vessel;
