import { gabled, pyramid } from '@/models/kit/parts';
import type { Finish } from '@/models/kit/meshBuilder';
import type { Landmark } from '@/models/kit/landmark';

const WHITE: Finish = { color: 0xf3f2ed, rough: 0.6 }, TRIM: Finish = { color: 0xe2e0d8, rough: 0.6 }, TILE: Finish = { color: 0x35363a, rough: 0.75 }, PANE: Finish = { color: 0x151c22, rough: 0.12 }, DOOR: Finish = { color: 0x55402c, rough: 0.7 }, IRON: Finish = { color: 0x2a2c2e, rough: 0.5 };
/** Centre and half side of the tower, which stands in front of the west gable. */
const T = -15.6, S = 3.4;

/** Bjerkreim church, 1835, after drawings by Linstow: a white wooden nave and a tall tower with a lantern. Measured in the laser scan. */
const church: Landmark = {
  e: -17861.7, n: 6528219, rot: -8.4, reach: 9000,
  solid: [[0, 0, 24, 13.4, 10], [T, 0, 6.8, 6.8, 21]],
  build(b) {
    gabled(b, -12, 12, 0, 13.4, 6.1, 13, WHITE, TILE);
    b.box(24.1, 0.5, 13.5, { y: 0.05 }, { color: 0x8a867d, rough: 0.9 }).rod([12.3, 13, 0], [12.3, 14.6, 0], 0.04, 0.02, IRON, 5);
    // Tall windows with small panes and shutters.
    const window = (x: number, y: number, z: number, w: number, h: number, side: boolean, shut: boolean): void => {
      const put = (u: number, v: number, wide: number, high: number, thick: number, f: Finish): void => { b.box(side ? thick : wide, high, side ? wide : thick, { x: side ? x : x + u, y: y + v, z: side ? z + u : z }, f); };
      put(0, 0, w + 0.32, h + 0.32, 0.1, TRIM); put(0, 0, w, h, 0.16, PANE);
      for (const u of [-w / 6, w / 6]) put(u, 0, 0.05, h, 0.2, WHITE);
      for (let k = -2; k <= 2; k++) put(0, (k * h) / 6, w, 0.045, 0.2, WHITE);
      if (shut) for (const m of [-1, 1]) put(m * (w * 0.78 + 0.18), 0, w * 0.5, h + 0.1, 0.12, WHITE);
    };
    for (const m of [-1, 1]) {
      for (let k = -2; k <= 2; k++) window(k * 4.4, 3.4, m * 6.72, 1.35, 2.9, false, true);
      window(12.03, 3.6, m * 3.4, 1.2, 2.6, true, false);
      window(-12.03, 3.4, m * 5.1, 0.8, 1.4, true, false);
    }
    // The tower: shaft, a skirt of roof, the lantern stage and its pointed hat.
    b.box(S * 2, 18.6, S * 2, { x: T, y: 7.8 }, WHITE).box(S * 2 + 0.35, 0.35, S * 2 + 0.35, { x: T, y: 16.9 }, TRIM);
    pyramid(b, T, 0, 17, 18.5, S + 0.45, 1.75, TILE);
    b.box(3.4, 4.2, 3.4, { x: T, y: 20.1 }, WHITE).box(3.7, 0.18, 3.7, { x: T, y: 21.9 }, TRIM);
    pyramid(b, T, 0, 21.95, 25.4, 2.1, 0.06, TILE);
    b.rod([T, 25.2, 0], [T, 28, 0], 0.05, 0.025, IRON, 5).sphere(0.16, { x: T, y: 26 }, { color: 0xc79a2e, rough: 0.3, metal: 0.8 }).box(0.75, 0.32, 0.03, { x: T - 0.3, y: 27.4 }, IRON);
    for (const m of [-1, 1]) {
      for (const u of [-1.3, 1.3]) { b.box(0.62, 0.9, 0.12, { x: T + u, y: 15.6, z: m * (S + 0.02) }, PANE); if (m < 0) b.box(0.12, 0.9, 0.62, { x: T - S - 0.02, y: 15.6, z: u }, PANE); }
      b.box(1.1, 1.8, 0.1, { x: T, y: 20.2, z: m * 1.71 }, TRIM).box(0.1, 1.8, 1.1, { x: T + m * 1.71, y: 20.2 }, TRIM);
    }
    window(T - S - 0.03, 6.4, 0, 0.8, 1.3, true, false);
    b.box(0.14, 2.7, 1.9, { x: T - S - 0.02, y: 1.45 }, TRIM).box(0.18, 2.4, 1.5, { x: T - S - 0.03, y: 1.3 }, DOOR).box(1.6, 0.35, 2.6, { x: T - S - 0.8, y: 0.05 }, { color: 0x8f8c85, rough: 0.9 });
  },
};
export default church;
