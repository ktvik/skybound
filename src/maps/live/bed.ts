import { clamp } from '@/core/math';
import { mean, nearest, patches } from './grids';

/** The height service takes the sea as nought, m. */
const SEA = 0.3;

/** How deep it is so far out, m. The same for lakes and rivers, for one square may take for a lake what the next has as a river; and never so deep that it matters that a square does not see shores beyond its edge. */
const depth = (off: number): number => clamp(off * 0.17, -0.3, 6);

/**
 * Digs the beds under lakes, rivers and sea, for a scan stops at the surface. The same way as tools/maps/terrain.py.
 * @param h heights as measured, @param water how much of each cell is under water, 0..1, both n by n, @param cell side of a cell, m
 */
export function dig(h: Float32Array, water: Float32Array, n: number, cell: number): { ground: Float32Array; level: Float32Array; sea: Uint8Array; off: Float32Array } {
  const size = n * n, ground = h.slice(), level = new Float32Array(size).fill(NaN), sea = new Uint8Array(size), wet = new Uint8Array(size);
  let any = false, salt = false;
  for (let k = 0; k < size; k++) if (water[k]! >= 0.5) { if (h[k]! <= SEA) { sea[k] = 1; salt = true; } else { wet[k] = 1; any = true; } }
  const off = new Float32Array(size).fill(-1e6);
  if (!any && !salt) { for (let k = 0; k < size; k++) ground[k] = Math.max(ground[k]!, 0.35); return { ground, level, sea, off }; }
  const isWet = (k: number): boolean => wet[k] === 1, all = (k: number): boolean => (wet[k]! | sea[k]!) === 1;
  // Metres from the shore, positive on water, by the share of the cell where the shore passes through it.
  const into = nearest((k) => !all(k), n).d, out = nearest(all, n).d;
  for (let k = 0; k < size; k++) { const a = water[k]!; off[k] = a > 0.04 && a < 0.96 && (into[k]! < 1.5 && out[k]! < 1.5) ? (a - 0.5) * cell : all(k) ? (Math.min(into[k]!, 1e5) - 0.5) * cell : -(Math.min(out[k]!, 1e5) - 0.5) * cell; }
  if (any) {
    // Lakes lie level. What does not is a river, and runs on the lowest smooth surface under the noise of the scan.
    const { cells, start } = patches(isWet, n, n, true), r = Math.max(1, Math.round(12 / cell)), river = new Uint8Array(size);
    let runs = false;
    for (let i = 0; i + 1 < start.length; i++) {
      const own = cells.subarray(start[i], start[i + 1]), deep = own.filter((k) => off[k]! > cell * 0.6), z = Float32Array.from(deep.length > 8 ? deep : own, (k) => h[k]!).sort(), at = (q: number): number => z[Math.min(z.length - 1, Math.floor(q * z.length))]!;
      if (at(0.9) - at(0.1) < 0.8) { const y = Math.round(at(0.4) * 10) / 10; for (const k of own) { level[k] = y; ground[k] = y - depth(off[k]!); } } else { runs = true; for (const k of own) river[k] = 1; }
    }
    if (runs) {
      const low = new Float32Array(size), w = new Float32Array(size);
      for (let y = 0, k = 0; y < n; y++) for (let x = 0; x < n; x++, k++) {
        if (!river[k]) continue;
        let m = h[k]!;
        for (let v = Math.max(0, y - 1); v <= Math.min(n - 1, y + 1); v++) for (let u = Math.max(0, x - 1); u <= Math.min(n - 1, x + 1); u++) if (river[v * n + u]) m = Math.min(m, h[v * n + u]!);
        low[k] = m; w[k] = 1;
      }
      const s = mean(low, n, r), t = mean(w, n, r);
      for (let k = 0; k < size; k++) if (river[k]) { level[k] = s[k]! / Math.max(t[k]!, 1e-6); ground[k] = level[k]! - depth(off[k]!); }
    }
    // The surface reaches one cell in under the bank, so that the ground itself draws the shore.
    const { d, at } = nearest(isWet, n), reach = Math.max(1, Math.round(8 / cell)) * 1.5, rim = new Uint8Array(size);
    for (let k = 0; k < size; k++) if (!wet[k] && !sea[k] && d[k]! <= reach) { rim[k] = 1; level[k] = level[at[k]!]!; ground[k] = Math.max(ground[k]!, level[k]! + 0.1 + 0.12 * d[k]! * cell); }
    shore(ground, level, wet, rim, off, n, cell);
  }
  if (salt) {
    const flat = new Float32Array(size), isSea = (k: number): boolean => sea[k] === 1, { d } = nearest(isSea, n), rim = new Uint8Array(size);
    for (let k = 0; k < size; k++) { if (sea[k]) ground[k] = -clamp(off[k]! * 0.16 + 0.05, -0.3, 90); else if (!wet[k] && level[k] !== level[k]) { ground[k] = Math.max(ground[k]!, 0.35); if (d[k]! < 1.5) rim[k] = 1; } }
    shore(ground, flat, sea, rim, off, n, cell);
  } else for (let k = 0; k < size; k++) if (!all(k)) ground[k] = Math.max(ground[k]!, 0.35);
  return { ground, level, sea, off };
}

/** Gives the ground one even slope through the shore line. With a steep bank on one side and a shallow bed on the other the line would follow the edges of the cells. */
function shore(g: Float32Array, level: Float32Array, wet: Uint8Array, rim: Uint8Array, off: Float32Array, n: number, cell: number): void {
  const size = n * n, k0 = new Float32Array(size), w0 = new Float32Array(size), bank = (k: number): boolean => rim[k] === 1 && off[k]! > -1.6 * cell;
  let any = false;
  for (let k = 0; k < size; k++) if (bank(k)) { any = true; w0[k] = 1; k0[k] = clamp((g[k]! - level[k]!) / Math.max(Math.abs(off[k]!), 0.15 * cell), 0.12, 1.2); }
  if (!any) return;
  const steep = mean(k0, n, 2), w = mean(w0, n, 2);
  for (let k = 0; k < size; k++) {
    if (w[k]! < 1e-4) continue;
    const line = level[k]! - (steep[k]! / w[k]!) * off[k]!;
    if (bank(k)) { const t = clamp(-off[k]! / cell - 0.6, 0, 1); g[k] = line * (1 - t) + Math.max(g[k]!, line) * t; } else if (wet[k] && off[k]! < 1.6 * cell) { const t = clamp(off[k]! / cell - 0.6, 0, 1); g[k] = line * (1 - t) + Math.min(g[k]!, line) * t; }
  }
}
