/** Reads the one kind of GeoTIFF the height service sends: 32-bit floats, not packed, in tiles or strips. Tiles that are left out hold nothing (sea, or abroad) and become NaN. */
export function readHeights(buffer: ArrayBuffer): { w: number; h: number; data: Float32Array } {
  const v = new DataView(buffer), le = v.getUint16(0) === 0x4949;
  if (v.getUint16(2, le) !== 42) throw new Error('Not a TIFF');
  const at = v.getUint32(4, le), tags = new Map<number, number[]>();
  for (let i = 0, n = v.getUint16(at, le); i < n; i++) {
    const o = at + 2 + i * 12, type = v.getUint16(o + 2, le), count = v.getUint32(o + 4, le), size = type === 3 ? 2 : type === 4 ? 4 : 0;
    if (!size) continue;
    const from = count * size > 4 ? v.getUint32(o + 8, le) : o + 8;
    tags.set(v.getUint16(o, le), Array.from({ length: count }, (_, k) => (size === 2 ? v.getUint16(from + k * 2, le) : v.getUint32(from + k * 4, le))));
  }
  const one = (t: number, or = 0): number => tags.get(t)?.[0] ?? or, w = one(256), h = one(257);
  if (one(259, 1) !== 1 || one(258) !== 32 || one(339) !== 3 || one(277, 1) !== 1) throw new Error('Another sort of TIFF than expected');
  const tw = one(322, w), th = one(323, one(278, h)), offsets = tags.get(324) ?? tags.get(273) ?? [], sizes = tags.get(325) ?? tags.get(279) ?? [], across = Math.ceil(w / tw), data = new Float32Array(w * h).fill(NaN);
  offsets.forEach((from, k) => {
    if (!sizes[k]) return;
    const x0 = (k % across) * tw, y0 = Math.floor(k / across) * th;
    for (let y = 0; y < th && y0 + y < h; y++) for (let x = 0, o = from + y * tw * 4; x < tw && x0 + x < w; x++, o += 4) {
      const z = o + 4 <= buffer.byteLength ? v.getFloat32(o, le) : NaN;
      data[(y0 + y) * w + x0 + x] = z > -100 && z < 3000 ? z : NaN;
    }
  });
  return { w, h, data };
}

/** Reads a picture row by row, as red, green, blue and opacity, so that even a very large one takes little room. */
export async function readRows(buffer: ArrayBuffer, row: (y: number, rgba: Uint8Array) => void): Promise<{ w: number; h: number }> {
  const v = new DataView(buffer), parts: Uint8Array<ArrayBuffer>[] = [];
  if (v.getUint32(0) !== 0x89504e47) throw new Error('Not a PNG');
  let w = 0, h = 0, sort = 6, palette: Uint8Array | null = null, clear: Uint8Array | null = null;
  for (let o = 8; o + 8 <= buffer.byteLength; ) {
    const n = v.getUint32(o), kind = v.getUint32(o + 4), at = o + 8;
    if (kind === 0x49484452) { w = v.getUint32(at); h = v.getUint32(at + 4); sort = v.getUint8(at + 9); if (v.getUint8(at + 8) !== 8 || v.getUint8(at + 12)) throw new Error('Another sort of PNG than expected'); }
    if (kind === 0x504c5445) palette = new Uint8Array(buffer, at, n);
    if (kind === 0x74524e53) clear = new Uint8Array(buffer, at, n);
    if (kind === 0x49444154) parts.push(new Uint8Array(buffer, at, n));
    o = at + n + 4;
  }
  const step = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[sort]!, wide = w * step, out = new Uint8Array(w * 4);
  let line = new Uint8Array(wide), above = new Uint8Array(wide), y = 0, x = -1, filter = 0;
  const reader = new Blob(parts).stream().pipeThrough(new DecompressionStream('deflate')).getReader();
  for (;;) {
    const { value, done } = await reader.read();
    if (done || y >= h) break;
    for (let i = 0; i < value.length; ) {
      if (x < 0) { filter = value[i++]!; x = 0; continue; }
      const n = Math.min(value.length - i, wide - x);
      line.set(value.subarray(i, i + n), x);
      x += n; i += n;
      if (x < wide) break;
      if (filter === 1) for (let k = step; k < wide; k++) line[k]! += line[k - step]!;
      else if (filter === 2) for (let k = 0; k < wide; k++) line[k]! += above[k]!;
      else if (filter === 3) for (let k = 0; k < wide; k++) line[k]! += ((k < step ? 0 : line[k - step]!) + above[k]!) >> 1;
      else if (filter === 4) for (let k = 0; k < wide; k++) {
        const a = k < step ? 0 : line[k - step]!, b = above[k]!, c = k < step ? 0 : above[k - step]!, p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
        line[k]! += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      for (let k = 0; k < w; k++) {
        const o = k * 4, s = k * step;
        if (sort === 6) { out[o] = line[s]!; out[o + 1] = line[s + 1]!; out[o + 2] = line[s + 2]!; out[o + 3] = line[s + 3]!; }
        else if (sort === 2) { out[o] = line[s]!; out[o + 1] = line[s + 1]!; out[o + 2] = line[s + 2]!; out[o + 3] = 255; }
        else if (sort === 3) { const c = line[s]!; out[o] = palette![c * 3]!; out[o + 1] = palette![c * 3 + 1]!; out[o + 2] = palette![c * 3 + 2]!; out[o + 3] = clear?.[c] ?? 255; }
        else { out[o] = out[o + 1] = out[o + 2] = line[s]!; out[o + 3] = sort === 4 ? line[s + 1]! : 255; }
      }
      row(y++, out);
      [line, above] = [above, line];
      x = -1;
      if (y >= h) break;
    }
  }
  if (y < h) throw new Error('PNG cut short');
  return { w, h };
}
