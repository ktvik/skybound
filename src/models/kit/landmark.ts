import type { MeshBuilder } from './meshBuilder';

type P3 = readonly [x: number, y: number, z: number];

/** Something that has its own shape. Local axes: x east, y up, z south on the map grid, turned by `rot` (anticlockwise, degrees). */
export interface Landmark {
  /** Where it stands: EUREF89 / UTM 33N, as norgeskart.no shows it. */
  e: number;
  n: number;
  rot?: number;
  /** Height of the foot above the sea, m; the ground there if left out. */
  y?: number;
  /** How far away it is worth drawing, m. */
  reach?: number;
  build(b: MeshBuilder): void;
  /** What one can fly into: boxes standing on the ground, centre, width, depth, height. */
  solid?: readonly (readonly [x: number, z: number, w: number, d: number, h: number])[];
  /** Lights: position, colour, size of the glow in m, seconds between flashes (0 = steady). */
  lamps?: readonly (readonly [...P3, color: number, reach: number, period?: number])[];
  /** Steam: where it comes out, and how wide. */
  steam?: readonly (readonly [...P3, size: number])[];
}
