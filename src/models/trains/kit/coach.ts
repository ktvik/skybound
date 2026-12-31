import type { Finish } from '../../kit/meshBuilder';
import { bellows, BLACK, Body, bogie, roofGear, works, type Section } from './body';
import type { Car } from './types';

const SECTION: Section = [[1.44, 0.6], [1.53, 1.0], [1.53, 2.6], [1.46, 3.1], [1.2, 3.6], [0.75, 3.92], [0, 4.02]];

/** Coach behind a locomotive, types 5 and 7 from Strømmen: 25.3 m, a door at each end, windows in a dark band or one by one. */
export const coach = (paint: { side: Finish; skirt: Finish; roof: Finish; door: Finish; line?: Finish }, windows: 'band' | 'berths' | 'single' = 'band'): Car => ({
  length: 25.4, bogies: 9,
  build(b) {
    const l = 25, h = l / 2, body = new Body(b, { length: l, section: SECTION }).hull([{ to: 1.05, finish: paint.skirt }, { to: 3.2, finish: paint.side }, { to: 9, finish: paint.roof }]);
    for (const e of [-1, 1]) body.door(e * (h - 1.15), 0.9, 1.05, 3.05, paint.door);
    if (paint.line) body.panel(-h + 1.9, h - 1.9, 1.25, 1.36, paint.line, 0.012);
    if (windows === 'band') { body.panel(-h + 2.2, h - 2.2, 1.95, 2.85, BLACK, 0.012); for (let i = 1; i < 10; i++) body.panel(-h + 2.2 + (i * (l - 4.4)) / 10 - 0.05, -h + 2.2 + (i * (l - 4.4)) / 10 + 0.05, 1.95, 2.85, paint.side, 0.018); }
    else body.windows(-h + 2.4, h - 2.4, windows === 'berths' ? 15 : 10, 2.0, 2.8, windows === 'berths' ? 0.62 : 0.85);
    roofGear(b, [[-h + 3, 3, 0.6], [h - 3, 3, 0.6]], 3.94, paint.roof); bogie(b, -9.2); works(b, -6.5, 6.5, 1.15); bogie(b, 9.2); bellows(b, h + 0.1, 0.75, 3.35); bellows(b, -h - 0.1, 0.75, 3.35);
  },
});
