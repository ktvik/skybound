import { MeshBuilder } from '../kit/meshBuilder';

/** Mirror on a post, turned `ry` about the vertical. */
export function sunMirror(b: MeshBuilder, x: number, y: number, z: number, ry: number): void {
  b.rod([x, y - 1, z], [x, y + 3.4, z], 0.25, 0.2, { color: 0xaab0b4, rough: 0.4, metal: 0.6 }, 10);
  b.box(4.6, 3.8, 0.12, { x, y: y + 4.4, z, rx: 0.25, ry }, { color: 0xdfe8ee, rough: 0.05, metal: 1 }).box(4.7, 3.9, 0.1, { x: x + Math.sin(ry) * -0.12, y: y + 4.38, z: z + Math.cos(ry) * -0.12, rx: 0.25, ry }, { color: 0x3a4046, rough: 0.6 });
}
