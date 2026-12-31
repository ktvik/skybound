import { plotAt, type Plot } from './fields';
import { FEATURE_EXTENT } from './surveyGrid';

/** Cell size, m. Coarse enough to be quick, fine enough to turn a tractor in. */
const CELL = 12;
const N = (FEATURE_EXTENT * 2) / CELL;
/** Clearance that is sure to separate the two banks of a stream or road in this grid, m. */
const GAP = 7;
/** Smallest piece worth ploughing, in cells left after trimming one cell off every side. */
const MIN_CORE = 60;
/** Smallest share of a full plot for the main piece, and for any further piece cut off from it. */
const MAIN_SHARE = 0.22, EXTRA_SHARE = 0.45;

const SHUT = 0, BARRIER = 1, OPEN = 2;

export interface FieldSurvey {
  /** Whether the plot as a whole is farmed. */
  farmable(x: number, z: number): number;
  /** How well crops grow at a point, 0..1, before water and roads. */
  soil(x: number, z: number): number;
  /** Metres to the nearest water, road or railway. */
  barrier(x: number, z: number): number;
}

/**
 * Which ground is actually cultivated. Where a river, road or wood cuts a plot, farmers keep the
 * useful part and leave corners, tongues and scraps on the far side as grass.
 */
export class FieldMap {
  private readonly tilled = new Uint8Array(N * N);

  constructor(survey: FieldSurvey) {
    const state = new Uint8Array(N * N), id = new Int32Array(N * N);
    const plots = new Map<number, { full: number; farmed: boolean }>();
    const soil = this.sampleSoil(survey);
    const at = (i: number): number => (i + 0.5) * CELL - FEATURE_EXTENT;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const n = j * N + i, x = at(i), z = at(j);
      if (soil(i, j) < 0.2) continue;
      const p: Plot = plotAt(x, z);
      id[n] = p.id;
      let plot = plots.get(p.id);
      if (!plot) plots.set(p.id, (plot = { full: (p.width / CELL - 2) * (p.depth / CELL - 2), farmed: survey.farmable(p.cx, p.cz) >= 0.5 }));
      if (plot.farmed) state[n] = survey.barrier(x, z) < GAP ? BARRIER : OPEN;
    }

    // Trim every piece by one cell: that removes tongues and splits pieces joined by a neck.
    const core = new Uint8Array(N * N);
    for (let j = 1; j < N - 1; j++) for (let i = 1; i < N - 1; i++) {
      const n = j * N + i;
      if (state[n] !== OPEN) continue;
      let whole = true;
      for (let b = -N; b <= N && whole; b += N) for (let a = -1; a <= 1; a++) if (state[n + a + b] !== OPEN || id[n + a + b] !== id[n]) { whole = false; break; }
      if (whole) core[n] = 1;
    }

    // Find the connected pieces and group them by plot.
    const pieces = new Map<number, number[][]>();
    for (let n = 0; n < core.length; n++) {
      if (core[n] !== 1) continue;
      const piece = [n];
      core[n] = 2;
      for (let q = 0; q < piece.length; q++) for (const d of [1, -1, N, -N]) {
        const m = piece[q]! + d;
        if (core[m] === 1 && id[m] === id[n]) { core[m] = 2; piece.push(m); }
      }
      const list = pieces.get(id[n]!);
      if (list) list.push(piece); else pieces.set(id[n]!, [piece]);
    }

    for (const [key, list] of pieces) {
      const { full } = plots.get(key)!;
      list.sort((a, b) => b.length - a.length);
      list.forEach((piece, k) => {
        if (piece.length < MIN_CORE || piece.length < full * (k ? EXTRA_SHARE : MAIN_SHARE)) return;
        for (const n of piece) this.tilled[n] = 1;
        // Give back the trimmed edge, then the strip up to the bank or roadside.
        this.grow(this.grow(piece, (m) => state[m] === OPEN && id[m] === key), (m) => state[m] !== SHUT && id[m] === key);
      });
    }
  }

  private grow(from: number[], allowed: (n: number) => boolean): number[] {
    const added: number[] = [];
    for (const n of from) for (let b = -N; b <= N; b += N) for (let a = -1; a <= 1; a++) {
      const m = n + a + b;
      if (this.tilled[m] || !allowed(m)) continue;
      this.tilled[m] = 1;
      added.push(m);
    }
    return added;
  }

  /** Soil varies slowly, so a sparse grid with interpolation will do. */
  private sampleSoil(survey: FieldSurvey): (i: number, j: number) => number {
    const K = 4, W = N / K + 1, v = new Float32Array(W * W);
    for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) v[j * W + i] = survey.soil(i * K * CELL - FEATURE_EXTENT, j * K * CELL - FEATURE_EXTENT);
    return (i, j) => {
      const x = (i + 0.5) / K, y = (j + 0.5) / K, a = Math.floor(x), b = Math.floor(y), s = x - a, t = y - b, n = b * W + a;
      return (v[n]! * (1 - s) + v[n + 1]! * s) * (1 - t) + (v[n + W]! * (1 - s) + v[n + W + 1]! * s) * t;
    };
  }

  /** Cultivated share at a point, 0..1, interpolated; 0.5 is the edge. */
  at(x: number, z: number): number {
    const u = (x + FEATURE_EXTENT) / CELL - 0.5, w = (z + FEATURE_EXTENT) / CELL - 0.5;
    const i = Math.floor(u), j = Math.floor(w);
    if (i < 0 || j < 0 || i >= N - 1 || j >= N - 1) return 0;
    const s = u - i, t = w - j, n = j * N + i, m = this.tilled;
    return (m[n]! * (1 - s) + m[n + 1]! * s) * (1 - t) + (m[n + N]! * (1 - s) + m[n + N + 1]! * s) * t;
  }
}
