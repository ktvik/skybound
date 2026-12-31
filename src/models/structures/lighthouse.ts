import type { BufferGeometry } from 'three';
import { TAU } from '@/core/math';
import { MeshBuilder, Pattern, type Finish } from '../kit/meshBuilder';

/** Tower with the keeper's house beside it. */
export const lighthouse = (): BufferGeometry => {
  const b = new MeshBuilder();
  const white: Finish = { color: 0xeeece6, rough: 0.6, pattern: Pattern.concrete };
  const red: Finish = { color: 0xa8231a, rough: 0.45 };
  b.box(9, 3, 9, { y: -0.6 }, { color: 0x85807a, rough: 0.95, pattern: Pattern.stone });
  b.rod([0, 0.8, 0], [0, 7, 0], 3, 2.65, white, 24).rod([0, 7, 0], [0, 11, 0], 2.65, 2.42, red, 24).rod([0, 11, 0], [0, 16, 0], 2.42, 2.15, white, 24);
  b.rod([0, 16, 0], [0, 16.35, 0], 3, 3, red, 24);
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * TAU;
    b.rod([Math.cos(a) * 2.85, 16.3, Math.sin(a) * 2.85], [Math.cos(a) * 2.85, 17.4, Math.sin(a) * 2.85], 0.035, 0.035, red, 5);
  }
  b.tube(Array.from({ length: 16 }, (_, i) => [Math.cos((i / 16) * 6.283) * 2.85, 17.4, Math.sin((i / 16) * 6.283) * 2.85] as const), 0.04, red, 5, true);
  b.rod([0, 16.3, 0], [0, 17, 0], 1.6, 1.6, red, 16).rod([0, 17, 0], [0, 19.2, 0], 1.45, 1.45, { color: 0x31414c, rough: 0.06, metal: 0.2, glow: 1.4 }, 16);
  b.rod([0, 19.2, 0], [0, 20.7, 0], 1.8, 0.25, red, 16).rod([0, 20.6, 0], [0, 22, 0], 0.05, 0.02, { color: 0x222222, metal: 1 });
  b.box(6.4, 3.2, 9, { x: 9, y: 1.4 }, { color: 0xeeece6, rough: 0.6, pattern: Pattern.cladding });
  b.prism([[-3.6, 0], [3.6, 0], [0, 3]], -4.8, 4.8, { x: 9, y: 3 }, { color: 0x8e4530, rough: 0.8, pattern: Pattern.tiles });
  for (const z of [-2.8, 0, 2.8]) for (const s of [-1, 1]) b.box(0.1, 1.1, 0.9, { x: 9 + s * 3.2, y: 1.7, z }, { color: 0x1b2730, rough: 0.1, glow: 1 });
  for (let i = 0; i < 6; i++) b.box(0.18, 1.1, 0.6, { x: Math.cos(i * 1.047) * 2.6, y: 4 + (i % 3) * 3.6, z: Math.sin(i * 1.047) * 2.6, ry: -i * 1.047 }, { color: 0x1b2730, rough: 0.1, glow: 1 });
  return b.build();
};

