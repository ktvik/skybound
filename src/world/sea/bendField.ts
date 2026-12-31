import * as THREE from 'three';
import { clamp, turnTo } from '@/core/math';
import { FEELERS } from './components';
import { BEND_N, BEND_NEAR, BEND_SEAM, headings, type BendGrid } from './refraction';

const N = BEND_N, SIDE = N * BEND_NEAR;
/** How fast a phase may slide while a new map takes over from an old one, rad/s. Slow enough not to be seen. */
const GLIDE = 0.35;

/** One solution, as numbers for what floats and as half floats for the graphics card. */
export interface BendPart { grid: BendGrid; half: Uint16Array }
/** `far` is null while the last one still holds. `turns` moves the old near map by whole waves to match the new one; `gap` is the largest difference between them near the camera, rad. */
export interface BendAnswer { near: BendPart; far: BendPart | null; turns: number[]; gap: number }
/** Asks the worker. Answers null when there is nothing to bend there, and undefined when there is nobody to ask just now. */
export type BendSolver = (x: number, z: number, dirs: number[]) => Promise<BendAnswer | null | undefined>;

/** The four waves of one half lie beside the four of the other. */
function sheet(): THREE.DataTexture {
  const t = new THREE.DataTexture(new Uint16Array(N * 2 * N * 4), N * 2, N, THREE.RGBAFormat, THREE.HalfFloatType);
  t.minFilter = t.magFilter = THREE.LinearFilter;
  return t;
}
const flat = (): BendGrid => ({ x: 0, z: 0, cell: 1, data: new Float32Array(0) });

export const bendUniforms = {
  tBend: { value: null as THREE.Texture | null }, tBendWas: { value: null as THREE.Texture | null }, tBendFar: { value: null as THREE.Texture | null },
  /** Corner, 1 / side. */
  uBend: { value: new THREE.Vector3(0, 0, 1) }, uBendWas: { value: new THREE.Vector3(0, 0, 1) }, uBendFar: { value: new THREE.Vector3(0, 0, 1) },
  /** How far the new map has taken over, 0..1, and whether there are maps at all. */
  uBendOn: { value: new THREE.Vector2(1, 0) },
  uBendTurns: { value: [new THREE.Vector4(), new THREE.Vector4()] },
};

/** How the long waves are bent round the camera. The maps are worked out in the worker and follow along; without them the sea does as in deep water. */
export class BendField {
  private now = flat(); private was = flat(); private far = flat();
  private readonly sheets: THREE.DataTexture[] = [];
  private turns: number[] = new Array<number>(FEELERS).fill(0);
  private busy = false;
  private epoch = 0;
  private dirs: number[] = [];
  /** Middle of the last map asked for. */
  private x = Infinity;
  private z = Infinity;
  private wait = 0;
  private mix = 1;
  private pace = 1;
  ready = false;
  constructor(private readonly solve: BendSolver) {}

  /** Another sea altogether. */
  reset(): void { this.epoch++; this.ready = this.busy = false; this.x = this.z = Infinity; this.mix = 1; bendUniforms.uBendOn.value.set(1, 0); }

  update(dt: number, x: number, z: number, swellTo: number, windTo: number): void {
    if (this.mix < 1) bendUniforms.uBendOn.value.x = this.mix = Math.min(1, this.mix + dt * this.pace);
    this.wait -= dt;
    if (this.busy || this.mix < 1 || this.wait > 0) return;
    const dirs = headings(swellTo, windTo);
    if (Math.max(Math.abs(x - this.x), Math.abs(z - this.z)) > SIDE * 0.15 || dirs.some((d, i) => Math.abs(turnTo(this.dirs[i]!, d)) > 0.07)) void this.fetch(x, z, dirs);
  }

  private async fetch(x: number, z: number, dirs: number[]): Promise<void> {
    const { epoch } = this;
    this.busy = true; this.x = x; this.z = z; this.dirs = dirs;
    const r = await this.solve(x, z, dirs);
    if (epoch !== this.epoch) return;
    this.busy = false;
    if (r === undefined) { this.x = Infinity; this.wait = 2; }
    if (!r) return;
    const u = bendUniforms;
    if (!this.sheets.length) { this.sheets.push(sheet(), sheet(), sheet()); [u.tBend.value, u.tBendWas.value, u.tBendFar.value] = this.sheets as [THREE.DataTexture, THREE.DataTexture, THREE.DataTexture]; }
    // The new one goes where the old old one was.
    [u.tBend.value, u.tBendWas.value] = [u.tBendWas.value, u.tBend.value];
    this.was = this.now; this.turns = r.turns;
    this.now = this.show(u.tBend.value as THREE.DataTexture, u.uBend.value, r.near);
    u.uBendWas.value.set(this.was.x, this.was.z, 1 / (N * this.was.cell));
    if (r.far) this.far = this.show(u.tBendFar.value as THREE.DataTexture, u.uBendFar.value, r.far);
    u.uBendTurns.value.forEach((v, i) => v.fromArray(r.turns, i * 4));
    this.mix = 0; this.pace = Math.min(1, GLIDE / Math.max(r.gap, 0.01));
    // Fades in from the plain sea the first time.
    u.uBendOn.value.set(0, this.ready ? 1 : 0.5);
    this.fresh = !this.ready;
    this.ready = true;
  }
  private fresh = false;
  private show(t: THREE.DataTexture, rect: THREE.Vector3, { grid, half }: BendPart): BendGrid {
    (t.image as { data: Uint16Array }).data = half;
    t.needsUpdate = true;
    rect.set(grid.x, grid.z, 1 / (N * grid.cell));
    return grid;
  }

  /** Adds one map, times `by`, to a row of eight values. */
  private add(g: BendGrid, x: number, z: number, by: number, turns: readonly number[] | null, out: Float64Array, at: number): void {
    const u = Math.min(N - 1.001, Math.max(0, (x - g.x) / g.cell - 0.5)), v = Math.min(N - 1.001, Math.max(0, (z - g.z) / g.cell - 0.5)), i = Math.floor(u), j = Math.floor(v), s = u - i, t = v - j;
    const o = (j * N + i) * FEELERS, d = g.data, a = (1 - s) * (1 - t) * by, b = s * (1 - t) * by, c = (1 - s) * t * by, e = s * t * by;
    for (let w = 0; w < FEELERS; w++) out[at + w]! += d[o + w]! * a + d[o + w + FEELERS]! * b + d[o + w + N * FEELERS]! * c + d[o + w + (N + 1) * FEELERS]! * e + (turns ? turns[w]! * by : 0);
  }
  private map(g: BendGrid, x: number, z: number, by: number, turns: readonly number[] | null, out: Float64Array, at: number): void {
    const k = clamp((Math.min(x - g.x, z - g.z, g.x + SIDE - x, g.z + SIDE - z) - BEND_NEAR) / BEND_SEAM);
    if (k > 0) this.add(g, x, z, by * k, turns, out, at);
    if (k < 1) this.add(this.far, x, z, by * (1 - k), null, out, at);
  }
  private readonly row = new Float64Array(FEELERS * 3);
  /** d and its slope for each wave: [d, dx, dz] one after the other. Twin of `bendAt` in waves.glsl.ts. */
  readonly sample = (x: number, z: number, out: Float32Array): void => {
    if (!this.ready) { out.fill(0); return; }
    const e = BEND_NEAR, { row, mix } = this;
    row.fill(0);
    for (let p = 0; p < 3; p++) {
      const px = p === 1 ? x + e : x, pz = p === 2 ? z + e : z;
      this.map(this.now, px, pz, mix, null, row, p * FEELERS);
      if (mix < 1 && !this.fresh) this.map(this.was, px, pz, 1 - mix, this.turns, row, p * FEELERS);
    }
    for (let w = 0; w < FEELERS; w++) { const d = out[w * 3] = row[w]!; out[w * 3 + 1] = (row[w + FEELERS]! - d) / e; out[w * 3 + 2] = (row[w + 2 * FEELERS]! - d) / e; }
  };
}
