import { gabled, pyramid } from '@/models/kit/parts';
import { MeshBuilder, type Finish } from '@/models/kit/meshBuilder';
import type { Landmark } from '@/models/kit/landmark';

const WHITE: Finish = { color: 0xf2f1ec, rough: 0.6 };
const TILE: Finish = { color: 0x3c3d40, rough: 0.75 };
const COPPER: Finish = { color: 0x6fa08c, rough: 0.7 };
const PANE: Finish = { color: 0x151c22, rough: 0.12 };

/** Egersund church: white cross church from 1623, rebuilt as it stands in the 1780s, with its tower on the west arm. */
const church: Landmark = {
  e: -24286, n: 6514229, rot: -6.4, reach: 9000,
  solid: [[-1, 0, 28, 11, 12.5], [0, -2.5, 11, 34, 12.5], [-14.5, 0, 6.4, 6.4, 25]],
  build(b) {
    gabled(b, -14, 9, 0, 10.4, 6.6, 12, WHITE, TILE);
    gabled(b, 9, 12.4, 0, 7, 4, 7.4, WHITE, TILE);
    // The north and south arms, turned a quarter.
    const arm = new MeshBuilder();
    gabled(arm, -14.5, 15, 0, 9.8, 6.6, 11.8, WHITE, TILE);
    gabled(arm, 15, 20, 0, 6.6, 3.6, 6.6, WHITE, TILE);
    b.append(arm.build().rotateY(Math.PI / 2));
    // Tall windows with white bars, two rows on the long walls.
    const window = (x: number, y: number, z: number, side: boolean, h: number): void => {
      b.box(side ? 0.1 : 1.35, h + 0.3, side ? 1.35 : 0.1, { x, y, z }, { color: 0xdedcd4, rough: 0.6 }).box(side ? 0.16 : 1.05, h, side ? 1.05 : 0.16, { x, y, z }, PANE).box(side ? 0.2 : 0.07, h, side ? 0.07 : 0.2, { x, y, z }, WHITE);
      for (let k = -1; k <= 1; k++) b.box(side ? 0.2 : 1.05, 0.06, side ? 1.05 : 0.2, { x, y: y + k * h * 0.27, z }, WHITE);
    };
    for (const m of [-1, 1]) {
      for (const x of [-11.4, -7.9, 7.1]) { window(x, 4.5, m * 5.21, false, 2); window(x, 1.7, m * 5.21, false, 1.3); }
      for (const z of [-13, -8.6, 8.4, 12]) { window(m * 4.91, 4.5, z, true, 2); window(m * 4.91, 1.7, z, true, 1.3); }
      window(m * 2.3, 4.4, 14.52, false, 2);
    }
    // Tower: square shaft, copper hip, a lantern stage, the upper hip and the vane.
    b.box(6.2, 18.4, 6.2, { x: -14.5, y: 7.6 }, WHITE).box(6.6, 0.3, 6.6, { x: -14.5, y: 16.8 }, WHITE);
    for (const m of [-1, 1]) { window(-14.5, 13.6, m * 3.12, false, 2.2); window(-14.5 + m * 3.12, 13.6, 0, true, 2.2); window(-14.5, 8.6, m * 3.12, false, 1.6); }
    window(-17.62, 8.6, 0, true, 1.6);
    b.rod([-14.5, 11.3, 3.13], [-14.5, 11.3, 3.2], 0.85, 0.85, { color: 0x1c2226, rough: 0.4 }, 20).rod([-17.63, 11.3, 0], [-17.7, 11.3, 0], 0.85, 0.85, { color: 0x1c2226, rough: 0.4 }, 20);
    b.box(0.1, 2.6, 1.7, { x: -17.63, y: 1.2 }, { color: 0x4d3322, rough: 0.7 });
    pyramid(b, -14.5, 0, 16.9, 18.5, 3.5, 2.3, COPPER); pyramid(b, -14.5, 0, 18.5, 19.2, 2.3, 1.75, COPPER);
    b.box(3.2, 2.2, 3.2, { x: -14.5, y: 20.2 }, WHITE);
    for (const m of [-1, 1]) b.box(1, 1.4, 0.1, { x: -14.5, y: 20.2, z: m * 1.62 }, PANE).box(0.1, 1.4, 1, { x: -14.5 + m * 1.62, y: 20.2 }, PANE);
    pyramid(b, -14.5, 0, 21.2, 22.4, 1.95, 1, COPPER); pyramid(b, -14.5, 0, 22.4, 24.2, 1, 0.08, COPPER);
    b.rod([-14.5, 24, 0], [-14.5, 26.4, 0], 0.05, 0.03, { color: 0x2a2c2e, rough: 0.5 }, 5).sphere(0.2, { x: -14.5, y: 24.5 }, { color: 0xc79a2e, rough: 0.3, metal: 0.8 }).box(0.9, 0.35, 0.04, { x: -14.2, y: 26 }, { color: 0xc79a2e, rough: 0.3, metal: 0.8 });
  },
};
export default church;
