import { gabled } from '@/models/kit/parts';
import { type Finish, type MeshBuilder, Pattern } from '@/models/kit/meshBuilder';
import type { Landmark } from '@/models/kit/landmark';

const BRICK: Finish = { color: 0xeceae4, rough: 0.85, pattern: Pattern.stone }, WHITE: Finish = { color: 0xf1efe9, rough: 0.7 }, RED: Finish = { color: 0x6e1d1b, rough: 0.7, pattern: Pattern.timber }, TILE: Finish = { color: 0x3d3934, rough: 0.85 }, PANE: Finish = { color: 0x1a2025, rough: 0.12, glow: 0.7 }, BLIND: Finish = { color: 0x6d7173, rough: 0.6 }, GUTTER: Finish = { color: 0x1f2022, rough: 0.5 };

/** A wing under a ridge roof: white brick, red boards in the gables and along the eaves. The ridge runs along x, z is towards the yard. */
function wing(b: MeshBuilder, x0: number, x1: number, z: number, w: number, eaves: number, ridge: number): void {
  gabled(b, x0, x1, z, w, eaves, ridge, BRICK, TILE);
  for (const m of [-1, 1]) {
    b.box(x1 - x0 + 0.3, 0.7, 0.12, { x: (x0 + x1) / 2, y: eaves - 0.4, z: z + m * (w / 2 + 0.05) }, RED).box(x1 - x0 + 0.9, 0.12, 0.14, { x: (x0 + x1) / 2, y: eaves - 0.02, z: z + m * (w / 2 + 0.42) }, GUTTER);
    const x = m < 0 ? x0 - 0.1 : x1;
    b.prism([[-w / 2, eaves - 0.75], [w / 2, eaves - 0.75], [w / 2, eaves], [0, ridge], [-w / 2, eaves]], x, x + 0.1, { z, ry: Math.PI / 2 }, RED);
  }
}
/** A band of windows between white piers, with blinds let halfway down and red panels under them. */
function band(b: MeshBuilder, x0: number, x1: number, z: number, y: number, h: number, n: number, panel = 0.6): void {
  const step = (x1 - x0) / n;
  for (let i = 0; i < n; i++) {
    const x = x0 + (i + 0.5) * step, w = step - 0.5;
    b.box(w, h, 0.14, { x, y, z }, PANE).box(w, h * (0.35 + 0.25 * ((i * 7) % 3)), 0.2, { x, y: y + h * (0.5 - (0.35 + 0.25 * ((i * 7) % 3)) / 2), z }, BLIND).box(w, 0.07, 0.24, { x, y: y - h * 0.22, z }, WHITE);
    if (panel) b.box(w, panel, 0.16, { x, y: y - h / 2 - panel / 2, z }, RED);
  }
}

/** Bjerkreim school: a main building of two floors and a low wing towards the road, facing the car park it shares with the church. After photographs and the laser scan. */
const school: Landmark = {
  e: -17934.2, n: 6528186.3, rot: 62.4, y: 60, reach: 8000,
  solid: [[0, 0, 34, 19, 9], [-26.8, 1.9, 19.5, 15.6, 5.6]],
  build(b) {
    wing(b, -17, 17, 0, 18.8, 7.2, 9.9);
    wing(b, -36.5, -17, 1.9, 15.6, 4.1, 6.6);
    // The ground falls towards the river: a floor below on that side.
    for (let x = -15.5; x < 17; x += 3) b.box(3, 4.6, 18.7, { x, y: -1.7 }, BRICK);
    for (let x = -34.9; x < -17; x += 3.2) b.box(3.2, 4.2, 15.5, { x, y: -1.9, z: 1.9 }, BRICK);
    // Towards the yard.
    band(b, -36, -18, 9.75, 1.95, 2, 10);
    band(b, -16.6, 11.5, 9.45, 5, 1.9, 17); band(b, -16.6, 11.5, 9.45, 1.75, 1.7, 17, 0.7);
    // Towards the river, one floor more.
    band(b, -16.6, 16.6, -9.45, 4.9, 1.7, 18, 0); band(b, -16.6, 16.6, -9.45, 1.4, 1.7, 18, 0); band(b, -12, 14, -9.45, -1.7, 1.4, 12, 0); band(b, -35.5, -18.5, -5.95, 1.8, 1.6, 8, 0);
    // The name on the gable above the low roof, as a row of white letters.
    for (let i = 0; i < 14; i++) if (i !== 9) b.box(0.08, 0.5, 0.3, { x: -17.18, y: 7.75, z: 3.4 - i * 0.42 }, WHITE);
    // Entrance with its own low red roof, and doors in the wing.
    b.box(5, 3, 3, { x: 14.2, y: 1.5, z: 10.6 }, BRICK).box(5.8, 0.5, 3.9, { x: 14.2, y: 3.15, z: 10.8 }, RED).box(6, 0.12, 4.1, { x: 14.2, y: 3.46, z: 10.8 }, TILE).box(2, 2.2, 0.12, { x: 14.2, y: 1.15, z: 12.1 }, PANE);
    b.box(3, 2.8, 9, { x: 18.4, y: -0.6, z: 1.5 }, BRICK).box(3.6, 0.3, 9.8, { x: 18.5, y: 0.95, z: 1.5 }, RED);
    b.rod([-24, 6.2, 0.6], [-24, 7.6, 0.6], 0.3, 0.3, { color: 0x9aa0a3, rough: 0.4, metal: 0.7 }, 12);
  },
};
export default school;
