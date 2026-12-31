import { clamp } from '@/core/math';
import type { Surface } from '@/landscapes';
import type { HeightField } from '../heightField';

/** Cells per chunk edge. */
export const N = 32;
export const ROW = N + 1;
export const INNER = ROW * ROW;
/** Inner grid and skirts. */
export const VERTS = INNER + 4 * ROW;
const PAD = N + 3;

/** What a chunk of terrain is drawn from: views into one buffer, so it can be handed from thread to thread in one piece. */
export interface ChunkData { buffer: ArrayBuffer; position: Float32Array; normal: Int8Array; cover: Uint8Array; region: Uint8Array }
export const CHUNK_BYTES = VERTS * (12 + 4 + 4 + 2);
export function chunkData(buffer = new ArrayBuffer(CHUNK_BYTES)): ChunkData {
  return { buffer, position: new Float32Array(buffer, 0, VERTS * 3), normal: new Int8Array(buffer, VERTS * 12, VERTS * 4), cover: new Uint8Array(buffer, VERTS * 16, VERTS * 4), region: new Uint8Array(buffer, VERTS * 20, VERTS * 2) };
}

const heights = new Float32Array(PAD * PAD);
const cover: Surface = { forest: 0, farm: 0, sand: 0, snowline: 0 };

/** Works out one chunk. Returns the lowest and highest ground in it. */
export function fillChunk(field: HeightField, x: number, z: number, size: number, out: ChunkData): [lo: number, hi: number] {
  const step = size / N, { position: pos, normal: nor, cover: cov, region: reg } = out;
  let lo = Infinity, hi = -Infinity;
  for (let j = 0; j < PAD; j++) {
    for (let i = 0; i < PAD; i++) {
      const h = field.height(x + (i - 1) * step, z + (j - 1) * step);
      heights[j * PAD + i] = h;
      if (h < lo) lo = h;
      if (h > hi) hi = h;
    }
  }
  for (let j = 0; j < ROW; j++) {
    for (let i = 0; i < ROW; i++) {
      const v = j * ROW + i;
      const p = (j + 1) * PAD + i + 1;
      const h = heights[p]!;
      let nx = heights[p - 1]! - heights[p + 1]!;
      let nz = heights[p - PAD]! - heights[p + PAD]!;
      const ny = 2 * step;
      const l = 1 / Math.hypot(nx, ny, nz);
      nx *= l; nz *= l;
      pos[v * 3] = i * step; pos[v * 3 + 1] = h; pos[v * 3 + 2] = j * step;
      nor[v * 4] = nx * 127; nor[v * 4 + 1] = ny * l * 127; nor[v * 4 + 2] = nz * 127; nor[v * 4 + 3] = 0;
      field.surface(x + i * step, z + j * step, h, 1 - ny * l, cover);
      cov[v * 4] = cover.forest * 255; cov[v * 4 + 1] = cover.farm * 255; cov[v * 4 + 2] = cover.sand * 255;
      cov[v * 4 + 3] = clamp(cover.snowline / 4000) * 255;
      reg[v * 2] = field.region[1]! * 255; reg[v * 2 + 1] = field.region[2]! * 255;
    }
  }
  // Skirts hide cracks between neighbouring detail levels.
  const depth = skirt(size);
  for (let e = 0; e < 4; e++) {
    for (let k = 0; k < ROW; k++) {
      const s = e === 0 ? k : e === 1 ? N * ROW + k : e === 2 ? k * ROW : k * ROW + N;
      const d = INNER + e * ROW + k;
      pos[d * 3] = pos[s * 3]!; pos[d * 3 + 1] = pos[s * 3 + 1]! - depth; pos[d * 3 + 2] = pos[s * 3 + 2]!;
      for (let c = 0; c < 4; c++) { nor[d * 4 + c] = nor[s * 4 + c]!; cov[d * 4 + c] = cov[s * 4 + c]!; }
      reg[d * 2] = reg[s * 2]!; reg[d * 2 + 1] = reg[s * 2 + 1]!;
    }
  }
  return [lo, hi];
}
/** How far the skirts of a chunk hang down, m. */
export const skirt = (size: number): number => (size / N) * 1.5 + 2;
