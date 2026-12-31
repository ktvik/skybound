import { clamp } from '@/core/math';
import { MinHeap } from '@/core/heap';
import type { Noise2D } from '@/core/noise';
import { resample, smoothLine, type LineIndex, type LinePoint } from './polyline';
import type { Ground, SurveyGrid } from './surveyGrid';

const STEP = 14;

/**
 * Rivers follow real drainage: rain is routed downhill over the survey grid, and
 * wherever enough of it gathers a river runs, falling all the way to its outlet.
 */
export function planRivers(grid: SurveyGrid, ground: Ground, noise: Noise2D, amount: number, index: LineIndex): LinePoint[][] {
  if (amount <= 0) return [];
  const total = grid.n * grid.n;
  // Runways and launch sites count as high ground, so water goes round them.
  const h = Float32Array.from(grid.heights, (v, k) => v + grid.reserved[k]! * 60);
  const parent = new Int32Array(total).fill(-1);
  const order: number[] = [];
  const done = new Uint8Array(total);
  const heap = new MinHeap();
  for (let k = 0; k < total; k++) if (grid.border(k) || h[k]! <= 0) { done[k] = 1; heap.push(k, h[k]!); }
  // Priority flood: every cell drains over the lowest possible outlet.
  const level = Float32Array.from(h);
  while (heap.size) {
    const k = heap.pop();
    order.push(k);
    grid.around(k, (n) => {
      if (done[n]) return;
      done[n] = 1;
      parent[n] = k;
      level[n] = Math.max(h[n]!, level[k]! + 0.01);
      heap.push(n, level[n]!);
    });
  }
  const flow = new Float32Array(total).fill(1);
  for (let i = order.length - 1; i >= 0; i--) {
    const k = order[i]!;
    if (parent[k]! >= 0) flow[parent[k]!]! += flow[k]!;
  }
  const threshold = 190 / amount;
  const wet = (k: number): boolean => flow[k]! >= threshold && h[k]! > 0;
  const heads: { path: number[]; size: number }[] = [];
  for (let k = 0; k < total; k++) {
    if (!wet(k)) continue;
    let source = true;
    grid.around(k, (n) => { if (parent[n] === k && wet(n)) source = false; });
    if (!source) continue;
    const path = [k];
    while (parent[path[path.length - 1]!]! >= 0) path.push(parent[path[path.length - 1]!]!);
    heads.push({ path, size: path.length });
  }
  heads.sort((a, b) => b.size - a.size);

  const used = new Uint8Array(total);
  const rivers: LinePoint[][] = [];
  for (const { path } of heads) {
    if (rivers.length >= 3 + amount * 5) break;
    const own: number[] = [];
    let joins = false;
    for (const k of path) {
      own.push(k);
      if (used[k]) { joins = true; break; }
      if (h[k]! <= 0) break;
    }
    if (own.length < 9) continue;
    own.forEach((k) => (used[k] = 1));
    const raw = own.filter((_, i) => i % 2 === 0 || i === own.length - 1).map((k) => ({ x: grid.x(k), z: grid.z(k) }));
    if (joins) {
      const e = raw[raw.length - 1]!;
      if (index.query(e.x, e.z) < Infinity) { e.x = index.hit.x; e.z = index.hit.z; }
    }
    const line = resample(smoothLine(raw, 3), STEP);
    const last = line.length - 1;
    // Meanders, fading out at both ends.
    const bent = line.map((p, i) => {
      const a = line[Math.max(0, i - 1)]!, b = line[Math.min(last, i + 1)]!;
      const l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
      const m = noise.fbm(i * STEP / 260, rivers.length * 7.7, 2) * 46 * clamp(Math.min(i, last - i) / 12);
      return { x: p.x - ((b.z - a.z) / l) * m, z: p.z + ((b.x - a.x) / l) * m };
    });
    const flows = own.map((k) => flow[k]!);
    let y = Infinity;
    const river = bent.map((p, i): LinePoint => {
      y = Math.min(y, ground.height(p.x, p.z) - 1.1);
      const f = flows[Math.min(flows.length - 1, Math.floor((i / last) * flows.length))]!;
      return { ...p, y, bed: 1, left: 0, right: 0, w: (1.4 + Math.min(11, Math.sqrt(f) * 0.17)) * clamp(0.25 + i / 14) };
    });
    let floor = 0.05;
    if (joins && index.query(bent[last]!.x, bent[last]!.z) < Infinity) floor = index.hit.y;
    river.forEach((p) => (p.y = Math.max(p.y, floor)));
    rivers.push(river);
    index.add(river);
  }
  return rivers;
}
