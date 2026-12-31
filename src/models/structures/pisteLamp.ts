import { MeshBuilder } from '../kit/meshBuilder';

/** Wooden post with a lamp, beside a lit track. */
export function pisteLamp(b: MeshBuilder, x: number, y: number, z: number): void {
  b.rod([x, y - 0.5, z], [x, y + 7, z], 0.09, 0.07, { color: 0x5b4a39, rough: 0.9 }, 6).box(0.5, 0.12, 0.3, { x: x - 0.3, y: y + 6.9, z }, { color: 0xfff0cf, glow: 2.6 });
}
