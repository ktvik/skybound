import type { Slices } from '@/core/slices';
import { COMPONENTS, FEELERS, SWELL_COUNT } from './components';

/**
 * Waves over an uneven bed. The period stays the same all the way, but the speed drops with the depth, so the waves get shorter and
 * their crests turn towards land. The phase f of each wave is solved from the eikonal equation |grad f| = k(depth), where
 * w^2 = g k tanh(k depth). What is kept is how far it is from the phase in deep water, d = f - k0 x, read alike by `WaveModel` and
 * the shaders. Ported from the boat simulator. Runs in the ground worker, a slice at a time.
 */

/** Wave number at a depth from that in deep water (Guo 2002, within one per cent). */
export const wavenumber = (k0: number, depth: number): number => {
  const x = k0 * Math.max(depth, 0.05);
  return x > 6 ? k0 : k0 * Math.pow(1 - Math.exp(-Math.pow(x, 1.25)), -0.4);
};

/** A square grid. `x` and `z` are its corner, and each cell holds one value per wave. */
export interface BendGrid { x: number; z: number; cell: number; data: Float32Array }

export const BEND_N = 256, BEND_NEAR = 8, BEND_FAR = 96;
/** Along its border the fine map fades into the coarse one over this many metres. */
export const BEND_SEAM = 200;
const N = BEND_N;
/** Shallower than this counts as a metre. Over land a wave goes so slowly that the crests come round it instead. */
const SHALLOWEST = 1;
/** A sea this deep all over bends nothing: half the length of the longest wave. */
const DEEP = -115;

/** The way each of the long waves runs, when swell and wind sea have a main direction each. */
export const headings = (swellTo: number, windTo: number): number[] => COMPONENTS.slice(0, FEELERS).map((c, i) => (i < SWELL_COUNT ? swellTo : windTo) + c.dir);

export const readBend = (g: BendGrid, wave: number, x: number, z: number): number => {
  const u = Math.min(N - 1.001, Math.max(0, (x - g.x) / g.cell - 0.5)), v = Math.min(N - 1.001, Math.max(0, (z - g.z) / g.cell - 0.5));
  const i = Math.floor(u), j = Math.floor(v), s = u - i, t = v - j, o = (j * N + i) * FEELERS + wave, d = g.data;
  return (d[o]! * (1 - s) + d[o + FEELERS]! * s) * (1 - t) + (d[o + N * FEELERS]! * (1 - s) + d[o + (N + 1) * FEELERS]! * s) * t;
};

export const bendGrid = (cx: number, cz: number, cell: number): BendGrid => {
  const snap = cell * 4, side = (N * cell) / 2;
  return { x: Math.round((cx - side) / snap) * snap, z: Math.round((cz - side) / snap) * snap, cell, data: new Float32Array(N * N * FEELERS) };
};

/**
 * When a wave first reaches each cell: sweeps from each corner in turn (Zhao 2005), so it also gets behind islands. Where it comes from
 * two sides the first one wins, and the crests meet in a bend. `edge` is d along the border the wave comes in over.
 */
function* sweep(g: BendGrid, depth: Float32Array, wave: number, k0: number, dir: number, edge: (x: number, z: number) => number, phi: Float64Array, slow: Float64Array): Slices {
  const { cell, data } = g, sx = Math.sin(dir), sz = Math.cos(dir), least = Math.max(SHALLOWEST, cell / 16);
  const plane = (i: number, j: number): number => k0 * (sx * (g.x + (i + 0.5) * cell) + sz * (g.z + (j + 0.5) * cell));
  phi.fill(1e9);
  for (let o = 0; o < N * N; o++) slow[o] = wavenumber(k0, Math.max(least, -depth[o]!)) * cell;
  const enterI = sx > 0 ? 0 : N - 1, enterJ = sz > 0 ? 0 : N - 1;
  const enter = (i: number, j: number): void => { phi[j * N + i] = plane(i, j) + edge(g.x + (i + 0.5) * cell, g.z + (j + 0.5) * cell); };
  for (let i = 0; i < N; i++) { enter(i, enterJ); enter(enterI, i); }
  // The sweep along the wave does nearly all of it. The others fill in the lee.
  for (let pass = 0; pass < 6; pass++) {
    yield;
    const di = sx > 0 !== (pass % 4 === 1 || pass % 4 === 3) ? 1 : -1, dj = sz > 0 !== (pass % 4 === 2 || pass % 4 === 3) ? 1 : -1;
    for (let b = 0, j = dj > 0 ? 0 : N - 1; b < N; b++, j += dj) {
      if (j === enterJ) continue;
      for (let a = 0, i = di > 0 ? 0 : N - 1; a < N; a++, i += di) {
        if (i === enterI) continue;
        const o = j * N + i, f = slow[o]!, u = Math.min(i ? phi[o - 1]! : 1e9, i < N - 1 ? phi[o + 1]! : 1e9), v = Math.min(j ? phi[o - N]! : 1e9, j < N - 1 ? phi[o + N]! : 1e9), d = u - v;
        const t = Math.abs(d) >= f ? Math.min(u, v) + f : (u + v + Math.sqrt(2 * f * f - d * d)) / 2;
        if (t < phi[o]!) phi[o] = t;
      }
    }
  }
  yield;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) data[(j * N + i) * FEELERS + wave] = phi[j * N + i]! - plane(i, j);
}

/** Solves one grid. `around` is a coarser one that gives it its border. Returns false where there is nothing to bend: no sea, or a deep one. */
export function* solveBend(g: BendGrid, height: (x: number, z: number) => number, dirs: readonly number[], around: BendGrid | null): Generator<void, boolean, void> {
  const depth = new Float32Array(N * N), phi = new Float64Array(N * N), slow = new Float64Array(N * N);
  let sea = false, shoal = false;
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) { const h = depth[j * N + i] = height(g.x + (i + 0.5) * g.cell, g.z + (j + 0.5) * g.cell); if (h < -0.5) sea = true; if (h > DEEP) shoal = true; }
    if (j % 4 === 3) yield;
  }
  if (!sea || !shoal) return false;
  for (let w = 0; w < FEELERS; w++) yield* sweep(g, depth, w, COMPONENTS[w]!.k, dirs[w]!, around ? (x, z) => readBend(around, w, x, z) : () => 0, phi, slow);
  return true;
}
