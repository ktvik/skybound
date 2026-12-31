import type { Registered } from '@/core/registry';
import { MeshBuilder, type Finish } from '../../kit/meshBuilder';
import { BLACK, Body, RUBBER, type Nose, type Section } from '../../trains/kit/body';

/** A bus company's coat. One file each in `models/buses`; name it as `vehicle` of a line in a timetable. */
export interface BusModel extends Registered { side: number; skirt: number; roof: number; sweep: number }

const SECTION: Section = [[1.2, 0.32], [1.27, 0.6], [1.275, 1.5], [1.25, 2.6], [1.18, 3.0], [0.95, 3.2], [0, 3.26]];
const FRONT: Nose = { length: 0.75, narrow: 0.1, drop: 0.1, curve: 2.2, chin: 1.2 }, BACK: Nose = { length: 0.5, narrow: 0.08, drop: 0.06, curve: 2, chin: 1.2 };
export const BUS_LENGTH = 12.8;

/** Regional bus with a low front, two doors on the kerb side and three axles' worth of windows. Nose towards -z, wheels at y = 0. */
export function busShape(m: BusModel): MeshBuilder {
  const paint = (color: number): Finish => ({ color, rough: 0.3 }), b = new MeshBuilder(), l = BUS_LENGTH, h = l / 2;
  const body = new Body(b, { length: l, section: SECTION, front: FRONT, back: BACK }).hull([{ to: 0.62, finish: paint(m.skirt) }, { to: 2.95, finish: paint(m.side) }, { to: 9, finish: paint(m.roof) }]);
  body.panel(-h + 0.75, h - 0.8, 1.5, 2.62, BLACK, 0.01).panel(h - 4.6, h - 3.3, 0.62, 2.95, paint(m.sweep), 0.014, 1.2).panel(h - 2.9, h - 2.3, 0.62, 2.95, paint(m.sweep), 0.014, 1.2);
  // Doors are on the right; heading -z, right is +x.
  for (const z of [-h + 1.35, 0.4]) body.panel(z - 0.62, z + 0.62, 0.38, 2.6, RUBBER, 0.016, 0, [1]).panel(z - 0.56, z - 0.02, 0.45, 2.52, BLACK, 0.024, 0, [1]).panel(z + 0.02, z + 0.56, 0.45, 2.52, BLACK, 0.024, 0, [1]);
  // Front and rear: glass, number, lights.
  b.box(2.1, 1.45, 0.06, { y: 1.95, z: -h - 0.02 }, BLACK).box(1.5, 0.24, 0.05, { y: 2.86, z: -h - 0.02 }, { color: 0xffa726, rough: 0.4, glow: 0.9 }).box(1.9, 0.95, 0.06, { y: 2.1, z: h + 0.02 }, BLACK);
  for (const s of [-1, 1]) {
    b.box(0.4, 0.17, 0.06, { x: s * 0.86, y: 0.78, z: -h - 0.02 }, { color: 0xfff3d8, rough: 0.2, glow: 0.8 }).box(0.16, 0.5, 0.06, { x: s * 1.02, y: 1.1, z: h + 0.02 }, { color: 0xa81814, rough: 0.3, glow: 0.35 });
    b.rounded(0.12, 0.42, 0.2, 0.04, { x: s * 1.38, y: 2.3, z: -h - 0.12 }, RUBBER).beam([s * 1.1, 2.75, -h + 0.1], [s * 1.38, 2.5, -h - 0.12], 0.04, 0.04, RUBBER);
    for (const z of [-h + 2.75, h - 3.35]) b.rod([s * 0.96, 0.5, z], [s * 1.285, 0.5, z], 0.5, 0.5, RUBBER, 20).rod([s * 1.27, 0.5, z], [s * 1.3, 0.5, z], 0.27, 0.27, { color: 0x9aa0a4, rough: 0.4, metal: 0.6 }, 14);
  }
  b.rounded(1.9, 0.26, 2.6, 0.1, { y: 3.32, z: 1.6 }, paint(m.roof)).rounded(1.7, 0.2, 1.4, 0.08, { y: 3.3, z: -3 }, paint(m.roof));
  return b;
}
