/** Small tools for square grids, all n by n and row by row from the north-west. */

/** Distance in cells from each cell to the nearest one that is set, and which that is (-1 if there is none). */
export function nearest(set: (k: number) => boolean, n: number): { d: Float32Array; at: Int32Array } {
  const FAR = 1e9, down = new Float32Array(n * n), who = new Int32Array(n * n).fill(-1), d = new Float32Array(n * n), at = new Int32Array(n * n).fill(-1), v = new Int32Array(n), z = new Float32Array(n + 1);
  for (let x = 0; x < n; x++) {
    let last = -1;
    for (let y = 0; y < n; y++) { const k = y * n + x; if (set(k)) last = y; down[k] = last < 0 ? FAR : y - last; who[k] = last < 0 ? -1 : last * n + x; }
    last = -1;
    for (let y = n - 1; y >= 0; y--) { const k = y * n + x; if (who[k] === k) last = y; if (last >= 0 && last - y < down[k]!) { down[k] = last - y; who[k] = last * n + x; } }
  }
  // Across: the lowest of the parabolas that stand on each column.
  for (let y = 0; y < n; y++) {
    const o = y * n, f = (x: number): number => down[o + x]! * down[o + x]!;
    let k = -1;
    for (let q = 0; q < n; q++) {
      if (who[o + q]! < 0) continue;
      let s = -Infinity;
      while (k >= 0) { const p = v[k]!; s = (f(q) + q * q - f(p) - p * p) / (2 * (q - p)); if (s > z[k]!) break; k--; s = -Infinity; }
      v[++k] = q; z[k] = s;
    }
    if (k < 0) { d.fill(FAR, o, o + n); continue; }
    for (let x = 0, i = 0; x < n; x++) { while (i < k && z[i + 1]! < x) i++; const p = v[i]!; d[o + x] = Math.sqrt((x - p) * (x - p) + f(p)); at[o + x] = who[o + p]!; }
  }
  return { d, at };
}

/** Mean over a window of 2r+1 cells each way; the edge goes on outwards. */
export function mean(a: Float32Array, n: number, r: number): Float32Array {
  const t = new Float32Array(n * n), out = new Float32Array(n * n), w = 2 * r + 1, c = (v: number): number => (v < 0 ? 0 : v >= n ? n - 1 : v);
  for (let y = 0; y < n; y++) { const o = y * n; let s = 0; for (let q = -r; q <= r; q++) s += a[o + c(q)]!; for (let x = 0; x < n; x++) { t[o + x] = s / w; s += a[o + c(x + r + 1)]! - a[o + c(x - r)]!; } }
  for (let x = 0; x < n; x++) { let s = 0; for (let q = -r; q <= r; q++) s += t[c(q) * n + x]!; for (let y = 0; y < n; y++) { out[y * n + x] = s / w; s += t[c(y + r + 1) * n + x]! - t[c(y - r) * n + x]!; } }
  return out;
}

/** Numbers the connected patches of set cells from 1; 0 elsewhere. Corners touch only if `corners`. */
export function patches(set: (k: number) => boolean, w: number, h: number, corners = false): { id: Int32Array; cells: Int32Array; start: number[] } {
  const id = new Int32Array(w * h), list: number[] = [], start: number[] = [0];
  let n = 0;
  for (let k0 = 0; k0 < w * h; k0++) {
    if (id[k0] || !set(k0)) continue;
    n++; id[k0] = n; list.push(k0);
    for (let i = start[n - 1]!; i < list.length; i++) {
      const k = list[i]!, x = k % w, y = (k - x) / w;
      for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) {
        if ((!u && !v) || (!corners && u && v)) continue;
        const p = x + u, q = y + v, m = q * w + p;
        if (p < 0 || q < 0 || p >= w || q >= h || id[m] || !set(m)) continue;
        id[m] = n; list.push(m);
      }
    }
    start.push(list.length);
  }
  return { id, cells: Int32Array.from(list), start };
}
