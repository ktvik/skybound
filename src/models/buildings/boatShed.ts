import type { BufferGeometry } from 'three';
import { MeshBuilder, Pattern } from '../kit/meshBuilder';
import { gable, STONE, window } from './kit/timber';

/** Boathouse. */
export const boatShed = (): BufferGeometry => {
  const b = new MeshBuilder();
  gable(b, 6.4, 9, 3.8, 0.7, { color: 0xffffff, rough: 0.75, pattern: Pattern.cladding, tint: 1 }, { color: 0x5c5a57, rough: 0.8, pattern: Pattern.tiles });
  b.box(6.6, 1.4, 9.2, { y: -0.5 }, STONE);
  b.box(2.3, 2.6, 0.12, { y: 1.5, z: 4.5 }, { color: 0x3a3f3c, rough: 0.7, pattern: Pattern.timber });
  b.box(1.5, 1.6, 0.12, { y: 4.7, z: 4.5 }, { color: 0x3a3f3c, rough: 0.7, pattern: Pattern.timber });
  b.box(0.2, 0.2, 1.6, { y: 6, z: 5 }, { color: 0x4a3a2c, rough: 0.9 });
  for (const s of [-1, 1]) {
    window(b, s * 2.1, 2, 4.5, false, 0.7, 0.9);
    for (const z of [-2.6, 0, 2.6]) window(b, s * 3.2, 2.1, z, true, 0.75, 0.95);
  }
  return b.build();
};
