import { MeshBuilder, type Finish } from '../kit/meshBuilder';

const DARK: Finish = { color: 0x6d7376, rough: 0.6 };

/** Storage tank or silo with ribs and a ladder, foot at a point, `r` wide and `h` high. */
export function tank(b: MeshBuilder, x: number, y: number, z: number, r: number, h: number, silo: boolean): void {
  const skin: Finish = { color: silo ? 0xd3d7d8 : 0xe6e5de, rough: 0.5, metal: silo ? 0.35 : 0 };
  b.rod([x, y - 1, z], [x, y + h, z], r, r, skin, 28).rod([x, y + h, z], [x, y + h + r * (silo ? 0.55 : 0.16), z], r, r * 0.08, skin, 28);
  for (let k = 1; k * 2.4 < h; k++) b.rod([x, y + k * 2.4, z], [x, y + k * 2.4 + 0.1, z], r + 0.04, r + 0.04, DARK, 28);
  b.box(0.5, h + 1, 0.08, { x: x + r + 0.1, y: y + h / 2, z, ry: Math.PI / 2 }, DARK);
}
