import { type Finish } from '@/models/kit/meshBuilder';
import type { Landmark } from '@/models/kit/landmark';

const SHEET: Finish = { color: 0xc9cfd1, rough: 0.5, metal: 0.15 };
const PALE: Finish = { color: 0xe3e3dc, rough: 0.6 };
const GREY: Finish = { color: 0x9aa2a6, rough: 0.55 };
const DARK: Finish = { color: 0x4b5256, rough: 0.6 };

/** Pelagia's herring oil factory: a cluster of tall process buildings in sheet steel, silos, pipes and stacks. */
const herringFactory: Landmark = {
  e: -25080, n: 6512630, y: 3, reach: 14000,
  solid: [[0, 0, 60, 70, 24], [-5, -28, 24, 32, 28], [-4, 2, 24, 38, 56], [-13, 29, 19, 23, 72]],
  steam: [[-13, 78, 28, 2.6], [-2, 63, -4, 1.8]], lamps: [[-13, 78, 28, 0xff2a18, 4, 2.5], [-13, 40, 40.5, 0xffd9a0, 2.2], [9, 18, -20, 0xffd9a0, 2.2], [9, 18, 14, 0xffd9a0, 2.2]],
  build(b) {
    const ribs = (x: number, z: number, w: number, d: number, h: number, f: Finish): void => {
      b.box(w, h + 3, d, { x, y: h / 2 - 1.5, z }, f).box(w + 0.3, 0.5, d + 0.3, { x, y: h, z }, DARK);
      const tone = f.color as number, rib: Finish = { ...f, color: ((tone >> 1) & 0x7f7f7f) + ((tone >> 2) & 0x3f3f3f) };
      for (let s = -w / 2; s <= w / 2 + 0.01; s += w / Math.max(2, Math.round(w / 4))) for (const m of [-1, 1]) b.box(0.1, h, 0.1, { x: x + s, y: h / 2, z: z + m * d / 2 }, rib);
      for (let s = -d / 2; s <= d / 2 + 0.01; s += d / Math.max(2, Math.round(d / 4))) for (const m of [-1, 1]) b.box(0.1, h, 0.1, { x: x + m * w / 2, y: h / 2, z: z + s }, rib);
      for (let y = 9; y < h - 2; y += 9) b.box(w + 0.12, 0.12, d + 0.12, { x, y, z }, rib);
    };
    ribs(20, 0, 26, 66, 21, PALE); ribs(-5, -28, 22, 26, 28, SHEET); ribs(-4, 2, 24, 34, 54, SHEET); ribs(-13, 29, 18, 22, 72, PALE); ribs(-22, 4, 12, 40, 17, GREY); ribs(6, 27, 18, 14, 27, SHEET);
    b.box(10, 4, 7, { x: -4, y: 56, z: -6 }, GREY).box(6, 3, 6, { x: -13, y: 73.5, z: 33 }, GREY);
    b.rod([-13, 70, 28], [-13, 78, 28], 0.9, 0.8, SHEET, 16).rod([-2, 53, -4], [-2, 62.5, -4], 0.6, 0.55, SHEET, 14).rod([2, 53, 6], [2, 60, 6], 0.45, 0.45, DARK, 12);
    // Conveyor gallery to the quay, stairs outside the tower and pipes down the walls.
    b.beam([-13, 60, 29], [6, 27, 27], 2.4, 2.6, GREY).beam([-22, 17, -10], [-46, 9, -14], 2.2, 2.4, GREY).rod([-44, 0, -13.6], [-44, 9, -13.6], 0.35, 0.35, DARK, 8);
    for (let k = 0; k < 16; k++) b.beam([-22.9, 3 + k * 4.2, k % 2 ? 24 : 34], [-22.9, 7.2 + k * 4.2, k % 2 ? 34 : 24], 1, 0.14, DARK);
    for (const [x, z, h] of [[8.4, 10, 50], [8.7, 6, 44], [6.4, -20, 26]] as const) b.rod([x, 1, z], [x, h, z], 0.32, 0.32, SHEET, 10);
    for (let k = 0; k < 5; k++) b.rod([37, 0, -26 + k * 9], [37, 19, -26 + k * 9], 3.6, 3.6, SHEET, 24).rod([37, 19, -26 + k * 9], [37, 21, -26 + k * 9], 3.6, 0.4, SHEET, 24);
  },
};
export default herringFactory;
