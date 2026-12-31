import { DataUtils } from 'three';
import { TAU } from '@/core/math';
import type { BendAnswer, BendPart } from './bendField';
import { FEELERS } from './components';
import { BEND_FAR, BEND_N, BEND_NEAR, bendGrid, readBend, solveBend, type BendGrid } from './refraction';

const N = BEND_N, HALF = FEELERS / 2;
/** The coarse map reaches twelve kilometres each way, and is made anew when the camera has come this far, m. */
const FAR_AWAY = 2500;

/** Half floats for the graphics card: two fields beside each other with four waves in each. */
function* pack(g: BendGrid): Generator<void, BendPart, void> {
  const half = new Uint16Array(N * 2 * N * 4);
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) for (let w = 0; w < FEELERS; w++) half[(j * N * 2 + i + (w < HALF ? 0 : N)) * 4 + (w % HALF)] = DataUtils.toHalfFloat(Math.max(-6e4, Math.min(6e4, g.data[(j * N + i) * FEELERS + w]!)));
    if (j % 16 === 15) yield;
  }
  // The page gets its own copy of the numbers; the worker needs them for the next one.
  return { grid: { ...g, data: g.data.slice() }, half };
}

/** The worker's end of `BendField`: remembers the last maps, so the next ones join up with them. */
export class BendWork {
  private near: BendGrid | null = null;
  private far: BendGrid | null = null;
  private dirs: readonly number[] = [];

  *solve(height: (x: number, z: number) => number, x: number, z: number, dirs: readonly number[]): Generator<void, BendAnswer | null, void> {
    const { near: was, far: farWas } = this, mid = (g: BendGrid): number => (N * g.cell) / 2;
    const keep = farWas && dirs.every((d, i) => d === this.dirs[i]) && Math.max(Math.abs(x - farWas.x - mid(farWas)), Math.abs(z - farWas.z - mid(farWas))) < FAR_AWAY;
    const far = keep ? farWas : bendGrid(x, z, BEND_FAR);
    if (!keep) yield* solveBend(far, height, dirs, null);
    const near = bendGrid(x, z, BEND_NEAR);
    if (!(yield* solveBend(near, height, dirs, far))) return null;
    const old = (w: number, px: number, pz: number): number => {
      const m = Math.min(px - was!.x, pz - was!.z, was!.x + N * was!.cell - px, was!.z + N * was!.cell - pz);
      return readBend(m > was!.cell ? was! : farWas!, w, px, pz);
    };
    // A map with its border from the same coarse one fits as it is. Otherwise: whole waves mean nothing, and the maps are kept
    // near zero at the camera, as the graphics card has but eleven bits to reckon with.
    const lift = (g: BendGrid, w: number, by: number): void => { for (let o = w; o < g.data.length; o += FEELERS) g.data[o]! += by; }, turns: number[] = [];
    let gap = was ? 0 : 2;
    for (let w = 0; w < FEELERS; w++) {
      const o = was ? old(w, x, z) : 0, back = keep ? 0 : -Math.round(o / TAU) * TAU, by = keep ? 0 : o + back - readBend(near, w, x, z);
      turns.push(back);
      lift(near, w, by);
      if (!keep) lift(far, w, by);
      if (was) for (let a = -400; a <= 400; a += 100) for (let b = -400; b <= 400; b += 100) gap = Math.max(gap, Math.abs(readBend(near, w, x + a, z + b) - old(w, x + a, z + b) - back));
      yield;
    }
    this.near = near; this.far = far; this.dirs = dirs;
    return { near: yield* pack(near), far: keep ? null : yield* pack(far), turns, gap };
  }
}
