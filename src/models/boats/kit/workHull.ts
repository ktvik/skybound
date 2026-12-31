import { type Finish, MeshBuilder } from '../../kit/meshBuilder';

/** Hull of a working boat: high bow, straight sides, flat stern. `bands` from the keel up: height and paint. */
export function workHull(b: MeshBuilder, l: number, w: number, bands: readonly (readonly [y0: number, y1: number, f: Finish])[], flare: number): void {
  for (const m of [-1, 1]) for (const [y0, y1, f] of bands) b.surface(26, 3, (u, v) => {
    const y = y0 + (y1 - y0) * v, top = Math.max(0, y) / Math.max(...bands.map((q) => q[1])), t = Math.min(1, (1 - u) * (2.3 + top * 1.5) + 0.02), full = 0.62 + 0.38 * Math.min(1, (y - bands[0]![0]) / Math.max(1, -bands[0]![0]));
    const rise = u > 0.6 ? ((u - 0.6) / 0.4) ** 2 * flare * top : 0;
    return [m * (w / 2) * Math.pow(Math.max(t, 0), 0.6) * full * (u < 0.04 ? 0.94 : 1), y + rise, l * 0.46 - u * l * 0.94 - top * u * u * l * 0.05];
  }, f, [l, 1]);
  const top = bands.at(-1)![1];
  b.box(w * 0.93, top + 0.6, 0.2, { y: top / 2 - 0.3, z: l * 0.46 }, bands.at(-1)![2]);
}

export const RAIL: Finish = { color: 0xe8e8e2, rough: 0.5 }, PANE: Finish = { color: 0x10181d, rough: 0.08, glow: 0.8 };
