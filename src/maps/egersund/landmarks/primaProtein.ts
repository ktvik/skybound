import { type Finish } from '@/models/kit/meshBuilder';
import type { Landmark } from '@/models/kit/landmark';

const SHEET: Finish = { color: 0xc9cfd1, rough: 0.5, metal: 0.15 };
const DARK: Finish = { color: 0x4b5256, rough: 0.6 };

/** Stacks of the fish factory on the Eigerøy side, among the silos the map has. */
const primaProtein: Landmark = {
  e: -25760, n: 6512925, y: 4, reach: 9000, solid: [[0, 0, 3, 3, 34]], steam: [[0, 34, 0, 1.8]],
  build(b) { b.rod([0, 0, 0], [0, 34, 0], 0.9, 0.75, SHEET, 16).rod([3, 0, 2], [3, 27, 2], 0.5, 0.5, SHEET, 12); for (const y of [12, 22]) b.beam([0, y, 0], [3, y, 2], 0.2, 0.2, DARK); },
};
export default primaProtein;
