import { Pattern, type Finish } from '@/models/kit/meshBuilder';
import type { Landmark } from '@/models/kit/landmark';

const WHITE: Finish = { color: 0xf2f1ec, rough: 0.6 };
const PANE: Finish = { color: 0x151c22, rough: 0.12 };
const STONE: Finish = { color: 0x8c8a84, rough: 0.95, pattern: Pattern.concrete };
const DARK: Finish = { color: 0x4b5256, rough: 0.6 };

/** Eigerøy lighthouse, 1854: the first cast iron tower in Norway, red with a white band. */
const eigeroyLighthouse: Landmark = {
  e: -32282, n: 6512937, reach: 20000, solid: [[0, 0, 7, 7, 33]], lamps: [[0, 30.4, 0, 0xfff3d2, 16, 5]],
  build(b) {
    const red: Finish = { color: 0xa92a22, rough: 0.5 }, r = (y: number): number => 3.4 - (y / 27) * 1.5;
    b.rod([0, -3, 0], [0, 0.6, 0], 4.2, 4, STONE, 32);
    for (const [y0, y1, f] of [[0.6, 12, red], [12, 18.5, WHITE], [18.5, 27, red]] as const) b.rod([0, y0, 0], [0, y1, 0], r(y0), r(y1), f, 32);
    for (let y = 3; y < 27; y += 2.7) b.rod([0, y, 0], [0, y + 0.12, 0], r(y) + 0.06, r(y) + 0.05, { color: 0x7c241e, rough: 0.6 }, 32);
    for (const y of [5, 11, 17, 23]) b.box(0.7, 1.3, 0.2, { y, z: r(y) - 0.02 }, PANE).box(0.2, 1.3, 0.7, { x: r(y) - 0.02, y }, PANE);
    b.rod([0, 26.8, 0], [0, 27.3, 0], 3.1, 3.2, DARK, 28).rod([0, 27.3, 0], [0, 28.8, 0], 1.75, 1.75, red, 24).rod([0, 28.8, 0], [0, 31.4, 0], 1.6, 1.6, { color: 0xbfd0d2, rough: 0.08, glow: 0.5 }, 16);
    for (let k = 0; k < 12; k++) { const a = (k * Math.PI) / 6; b.rod([Math.cos(a) * 3.05, 27.3, Math.sin(a) * 3.05], [Math.cos(a) * 3.05, 28.4, Math.sin(a) * 3.05], 0.04, 0.04, DARK, 4).rod([Math.cos(a) * 1.63, 28.8, Math.sin(a) * 1.63], [Math.cos(a) * 1.63, 31.4, Math.sin(a) * 1.63], 0.06, 0.06, red, 4); }
    b.rod([0, 31.4, 0], [0, 32.7, 0], 1.95, 0.35, red, 24).sphere(0.32, { y: 32.9 }, red).rod([0, 33, 0], [0, 35, 0], 0.04, 0.02, DARK, 4);
  },
};
export default eigeroyLighthouse;
