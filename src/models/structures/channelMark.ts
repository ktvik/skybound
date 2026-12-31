import type { BufferGeometry } from 'three';
import { MeshBuilder, Pattern, type Finish } from '../kit/meshBuilder';

/** Channel mark, on a post or afloat. */
export const channelMark = (port: boolean, floating: boolean): BufferGeometry => {
  const b = new MeshBuilder();
  const c: Finish = { color: port ? 0xc0241c : 0x137a42, rough: 0.45 };
  if (!floating) b.rod([0, -4, 0], [0, 0.8, 0], 0.55, 0.45, { color: 0x77736c, rough: 0.95, pattern: Pattern.concrete }, 12);
  else b.rod([0, -1.2, 0], [0, 0.55, 0], 0.62, 0.7, c, 16);
  b.rod([0, 0.4, 0], [0, 4.2, 0], floating ? 0.32 : 0.16, 0.14, c, 12);
  if (port) b.rod([0, 4.3, 0], [0, 4.9, 0], 0.3, 0.3, c, 12);
  else b.rod([0, 4.3, 0], [0, 4.95, 0], 0.36, 0.02, c, 12);
  b.rod([0, 3.2, 0], [0, 3.6, 0], 0.2, 0.2, { color: 0xeef2f2, rough: 0.15, metal: 0.5 }, 10);
  b.rod([0, 4.95, 0], [0, 5.2, 0], 0.1, 0.1, { color: port ? 0xff3a28 : 0x28ff84, glow: 3 }, 8);
  return b.build();
};
