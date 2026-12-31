import type { BufferGeometry } from 'three';
import { MeshBuilder, Pattern, type Finish } from '../kit/meshBuilder';
import { gable, STONE, WHITE, window } from './kit/timber';

/** Wooden house with tiled roof. */
export const harbourHouse = (): BufferGeometry => {
  const b = new MeshBuilder();
  const wall: Finish = { color: 0xffffff, rough: 0.6, pattern: Pattern.cladding, tint: 1 };
  b.box(7.3, 1.6, 10.3, { y: -0.5 }, STONE);
  gable(b, 7, 10, 3.6, 0.78, wall, { color: 0x8e4530, rough: 0.8, pattern: Pattern.tiles });
  for (const z of [-3.5, -1.2, 1.2, 3.5]) for (const s of [-1, 1]) window(b, s * 3.5, 2.1, z, true);
  for (const s of [-1, 1]) {
    for (const x of [-2, 2]) window(b, x, 2.1, s * 5, false);
    for (const x of [-0.85, 0.85]) window(b, x, 4.7, s * 5, false, 0.85, 1.1);
  }
  b.box(1, 2.1, 0.14, { x: 0, y: 1.4, z: 5.02 }, { color: 0x2f4a3c, rough: 0.45 });
  b.box(2, 0.3, 1.1, { x: 0, y: 0.2, z: 5.5 }, STONE);
  for (const s of [-1, 1]) b.box(0.12, 2.4, 0.12, { x: s * 0.95, y: 1.5, z: 5.95 }, WHITE);
  b.box(2.3, 0.12, 1.3, { x: 0, y: 2.75, z: 5.5, rx: 0.12 }, { color: 0x5a5a58, rough: 0.7 });
  b.box(0.7, 1.7, 0.7, { x: 0.4, y: 7.3, z: -1.4 }, { color: 0x9a5a44, rough: 0.95, pattern: Pattern.stone });
  return b.build();
};

