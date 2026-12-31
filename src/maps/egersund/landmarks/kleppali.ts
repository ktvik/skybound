import { gabled } from '@/models/kit/parts';
import { type Finish, MeshBuilder, Pattern } from '@/models/kit/meshBuilder';
import type { Landmark } from '@/models/kit/landmark';
import { DEG } from '@/core/math';

const WHITE: Finish = { color: 0xefeee8, rough: 0.65 }, BOARD: Finish = { color: 0x9a9b98, rough: 0.85, pattern: Pattern.timber }, DARK: Finish = { color: 0x5b5a56, rough: 0.9 }, STONE: Finish = { color: 0x85827a, rough: 0.95, pattern: Pattern.stone };
const RED: Finish = { color: 0xb5402c, rough: 0.55, metal: 0.25 }, RUST: Finish = { color: 0xa8573a, rough: 0.7, metal: 0.2 }, GREY: Finish = { color: 0xa9adaf, rough: 0.5, metal: 0.3 }, SLATE: Finish = { color: 0x8f9290, rough: 0.7 };
const PANE: Finish = { color: 0x151c22, rough: 0.12 }, CONCRETE: Finish = { color: 0x8d8a82, rough: 0.92, pattern: Pattern.concrete }, BRICK: Finish = { color: 0x8a5a48, rough: 0.9 };

/** The yard of Kleppali, a mountain farm left in 1975: white house from 1863, barns with red iron roofs from 1926, hen house and silo. After the laser scan and photographs. */
const kleppali: Landmark = {
  e: -13140, n: 6530618, y: 144.4, reach: 9000,
  solid: [[-2.7, -14.4, 11, 17, 6], [-15, -0.5, 17, 11, 6], [16, 12, 15, 10, 5.5], [4, -1, 8, 5, 3]],
  build(b) {
    /** A building drawn along its own ridge, then turned and moved to its place in the yard. */
    const put = (e: number, n: number, turn: number, draw: (m: MeshBuilder) => void): void => { const m = new MeshBuilder(); draw(m); b.append(m.build().rotateY(turn * DEG).translate(e, 0, -n)); };
    const windows = (m: MeshBuilder, xs: readonly number[], y: number, z: number, w = 0.95, h = 1.25): void => { for (const x of xs) m.box(w + 0.24, h + 0.24, 0.08, { x, y, z }, WHITE).box(w, h, 0.12, { x, y, z }, PANE).box(0.06, h, 0.16, { x, y, z }, WHITE).box(w, 0.05, 0.16, { x, y: y + h * 0.17, z }, WHITE); };

    // The long barn on the uphill side: a stone byre with a board loft, and iron on the roof in two shades of red.
    put(-3.4, 14.2, -57, (m) => {
      gabled(m, -9.7, 9.7, 0, 7.4, 3.7, 6.3, BOARD, RUST);
      m.box(7.4, 0.06, 4.1, { x: -5.6, y: 5.24, z: 2.06, rx: 0.612 }, RED).box(19.5, 2.4, 7.5, { y: 0.6 }, STONE);
      m.box(2.4, 2, 0.14, { x: 3, y: 2.6, z: -3.72 }, DARK).box(1.1, 1.9, 0.14, { x: -4, y: 2.2, z: 3.76 }, DARK);
    });
    // The barn across the yard, with its gable to the west, a round silo by the corner and a square one behind.
    put(-15, 0.6, 24, (m) => {
      gabled(m, -8.6, 8.6, 0, 8.8, 3.6, 6.7, BOARD, RED);
      m.box(17.9, 0.06, 5.4, { y: 5.24, z: 2.34, rx: 0.615 }, GREY).box(17.3, 2.2, 8.9, { y: 0.5 }, STONE);
      m.box(0.14, 2.3, 2.2, { x: -8.62, y: 2.7 }, DARK).box(0.12, 0.8, 0.9, { x: -8.63, y: 5.2 }, PANE).box(0.14, 2, 1.2, { x: 8.62, y: 2.2, z: 1.5 }, DARK);
      windows(m, [-5, -1.5, 5], 2.1, 4.46, 0.9, 0.7);
    });
    b.rod([-20.4, -1, -4.4], [-20.4, 5, -4.4], 1.65, 1.65, CONCRETE, 18).rod([-20.4, 5, -4.4], [-20.4, 5.7, -4.4], 1.75, 0.2, GREY, 18);
    b.box(4.4, 6.6, 4.8, { x: -11.6, y: 1.7, z: 5.6, ry: 24 * DEG }, { ...CONCRETE, color: 0x6f6d67 });
    // Hen house and wood shed.
    put(4, 1.2, 25, (m) => { gabled(m, -3.8, 3.8, 0, 4.3, 2.4, 3.6, WHITE, GREY); m.box(0.9, 1.7, 0.1, { x: -1, y: 1.6, z: 2.17 }, DARK); windows(m, [1.6], 1.6, 2.17, 0.7, 0.6); });
    // The house.
    put(12.2, -11.7, -25, (m) => {
      gabled(m, -7.4, 7.4, 0, 7.6, 3.9, 6.6, WHITE, SLATE);
      for (let x = -5.96; x < 7; x += 2.98) m.box(2.98, 3.2, 7.7, { x, y: -0.75 }, STONE);
      windows(m, [-5.4, -2.6, 2.6, 5.4], 2.4, 3.82); windows(m, [-5, -1.8, 1.8, 5], 2.4, -3.82);
      for (const s of [-1, 1]) for (const z of [-1.7, 1.7]) m.box(0.12, 1.2, 0.95, { x: s * 7.42, y: 2.4, z }, PANE);
      for (const s of [-1, 1]) m.box(0.12, 0.9, 0.8, { x: s * 7.42, y: 4.9 }, PANE);
      // A porch on the side towards the lake, and two chimneys.
      m.box(2.6, 2.6, 1.8, { y: 2, z: 4.6 }, WHITE).box(2.9, 0.14, 2.1, { y: 3.36, z: 4.6, rx: 0.12 }, SLATE).box(1, 2, 0.1, { y: 1.8, z: 5.51 }, DARK);
      for (const x of [-2.4, 3]) m.box(0.7, 1.9, 0.8, { x, y: 6.8 }, BRICK).box(0.84, 0.12, 0.94, { x, y: 7.75 }, DARK);
    });
  },
};
export default kleppali;
