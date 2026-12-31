import { yardCrane } from '@/models/kit/parts';
import { type Finish } from '@/models/kit/meshBuilder';
import type { Landmark } from '@/models/kit/landmark';

const SHEET: Finish = { color: 0xc9cfd1, rough: 0.5, metal: 0.15 };
const PALE: Finish = { color: 0xe3e3dc, rough: 0.6 };
const GREY: Finish = { color: 0x9aa2a6, rough: 0.55 };
const YELLOW: Finish = { color: 0xe0a51c, rough: 0.45 };
const RED: Finish = { color: 0xc23a26, rough: 0.5 };

/** Aker Solutions' yard: cranes, stores and a topside module being built by the quay. */
const shipyard: Landmark = {
  e: -25600, n: 6511400, y: 3, reach: 12000,
  solid: [[60, -150, 4, 4, 48], [-90, 5, 4, 4, 42], [150, 15, 4, 4, 40], [-28, -84, 40, 26, 34]],
  lamps: [[60, 66, -170, 0xff2a18, 3, 3], [-48, 30, -72, 0xffe2b4, 3], [-8, 30, -96, 0xffe2b4, 3], [-28, 14, -70.6, 0xffe2b4, 3]],
  build(b) {
    yardCrane(b, 60, -150, 34, 38, -2.3, YELLOW); yardCrane(b, -90, 5, 30, 34, -1.1, YELLOW); yardCrane(b, 150, 15, 28, 32, 2.5, RED);
    // The module: four decks between trusses, with vessels, pipe runs, a crane post and white shelters on top.
    const x0 = -48, x1 = -8, z0 = -97, z1 = -71, steel: Finish = { color: 0xe9d9a0, rough: 0.5 }, deck: Finish = { color: 0x7d868a, rough: 0.8 };
    for (const y of [3, 10, 17, 24]) {
      b.box(x1 - x0 + 1.4, 0.45, z1 - z0 + 1.4, { x: -28, y, z: -84 }, deck);
      for (const z of [z0 - 0.7, z1 + 0.7]) for (const h of [0.6, 1.2]) b.box(x1 - x0 + 1.4, 0.07, 0.07, { x: -28, y: y + h, z }, YELLOW);
    }
    for (let k = 0; k <= 5; k++) for (const z of [z0, -84, z1]) {
      const x = x0 + ((x1 - x0) * k) / 5;
      b.rod([x, 0, z], [x, 24, z], 0.42, 0.38, steel, 8);
      if (k < 5) for (const [i, y] of [3, 10, 17].entries()) b.rod([x, (k + i) % 2 ? y : y + 7, z], [x + 8, (k + i) % 2 ? y + 7 : y, z], 0.2, 0.2, steel, 6);
    }
    for (const [x, y, z, r, l] of [[-40, 5.2, -90, 1.5, 9], [-20, 12.4, -78, 1.8, 11], [-34, 19, -89, 1.4, 8], [-16, 5, -90, 1.3, 7]] as const) b.rod([x - l / 2, y, z], [x + l / 2, y, z], r, r, SHEET, 14).sphere(r, { x: x - l / 2, y, z }, SHEET).sphere(r, { x: x + l / 2, y, z }, SHEET);
    for (let k = 0; k < 6; k++) b.rod([x0, 8.6 + (k % 3) * 0.5 + Math.floor(k / 3) * 7, z1 - 2 - k * 0.6], [x1, 8.6 + (k % 3) * 0.5 + Math.floor(k / 3) * 7, z1 - 2 - k * 0.6], 0.16, 0.16, [SHEET, RED, GREY][k % 3]!, 6);
    b.box(14, 5, 10, { x: -39, y: 27, z: -90 }, PALE).box(9, 3.6, 8, { x: -17, y: 26.2, z: -78 }, GREY).rod([-26, 24, -92], [-26, 34, -92], 0.9, 0.8, YELLOW, 12);
    // Pipes, girders and containers in the yard.
    const box = [0x2a5d8c, 0xb9482e, 0xd8d9d4, 0x3b6a4c, 0xd8d9d4];
    for (let k = 0; k < 10; k++) b.box(6.1, 2.6, 2.44, { x: 18 + (k % 5) * 6.6, y: 1.3 + Math.floor(k / 5) * 2.6, z: -72 }, { color: box[(k * 3) % 5]!, rough: 0.6 });
    for (let k = 0; k < 14; k++) b.rod([84, 0.5 + (k % 2) * 0.85, -110 + k * 0.55], [96, 0.5 + (k % 2) * 0.85, -110 + k * 0.55], 0.42, 0.42, [SHEET, { color: 0x7a4b32, rough: 0.8 }][k % 2]!, 10);
  },
};
export default shipyard;
