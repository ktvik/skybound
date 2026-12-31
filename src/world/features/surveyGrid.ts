/** Half-width of the area around the launch that gets rivers, ponds and roads, m. */
export const FEATURE_EXTENT = 6144;
const CELL = 96;
const N = (FEATURE_EXTENT * 2) / CELL + 1;

/** What the planners need to know about untouched ground. */
export interface Ground {
  height(x: number, z: number): number;
  /** 1 where the launch or landing field must stay untouched. */
  reserved(x: number, z: number): number;
}

/** Coarse survey of the terrain, on which rivers and roads are planned. */
export class SurveyGrid {
  readonly n = N;
  readonly cell = CELL;
  readonly heights = new Float32Array(N * N);
  readonly reserved = new Float32Array(N * N);

  constructor(ground: Ground) {
    for (let k = 0; k < N * N; k++) {
      this.heights[k] = ground.height(this.x(k), this.z(k));
      this.reserved[k] = ground.reserved(this.x(k), this.z(k));
    }
  }

  x(k: number): number { return (k % N) * CELL - FEATURE_EXTENT; }
  z(k: number): number { return Math.floor(k / N) * CELL - FEATURE_EXTENT; }
  at(x: number, z: number): number {
    const i = Math.round((x + FEATURE_EXTENT) / CELL), j = Math.round((z + FEATURE_EXTENT) / CELL);
    return i < 0 || j < 0 || i >= N || j >= N ? -1 : j * N + i;
  }
  border(k: number): boolean {
    const i = k % N, j = Math.floor(k / N);
    return i === 0 || j === 0 || i === N - 1 || j === N - 1;
  }

  /** Calls `visit(neighbour, distance)` for the up to eight neighbours. */
  around(k: number, visit: (n: number, d: number) => void): void {
    const i = k % N, j = Math.floor(k / N);
    for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
      if ((a || b) && i + a >= 0 && i + a < N && j + b >= 0 && j + b < N) visit(k + b * N + a, a && b ? CELL * 1.4142 : CELL);
    }
  }

  /** Steepest gradient at a cell (rise over run). */
  steepness(k: number): number {
    let s = 0;
    this.around(k, (n, d) => { s = Math.max(s, Math.abs(this.heights[n]! - this.heights[k]!) / d); });
    return s;
  }
}
