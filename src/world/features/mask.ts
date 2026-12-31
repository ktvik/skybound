import * as THREE from 'three';
import { clamp } from '@/core/math';
import { FEATURE_EXTENT } from './surveyGrid';
import type { LinePoint } from './polyline';
import type { Features } from './index';
import type { Slices } from '@/core/slices';

const SIZE = 2048;
const TEXEL = (FEATURE_EXTENT * 2) / SIZE;
/** Distance encoded by half of the 8-bit range, m. */
const RANGE = 32;

/**
 * Map for the terrain shader: distances to water (R), roads (G) and
 * rails (B), so they stay visible from altitude where the ground mesh is too coarse
 * to carry them. Alpha is the cultivated land, with its edge at one half.
 */
/** @param cx,cz middle of the area it covers. */
export function* lineMask(f: Features, cx: number, cz: number, done: (t: THREE.DataTexture) => void): Slices {
  const west = cx - FEATURE_EXTENT, north = cz - FEATURE_EXTENT, { rivers, routes } = f.known();
  const data = new Uint8Array(SIZE * SIZE * 4).fill(255);
  const put = (channel: number, line: readonly LinePoint[], keep: (p: LinePoint) => boolean): void => {
    for (let i = 0; i < line.length - 1; i++) {
      const a = line[i]!, b = line[i + 1]!;
      if (!keep(a)) continue;
      const reach = Math.max(a.w, b.w) + RANGE;
      const lo = (v: number, from: number): number => Math.max(0, Math.floor((v - reach - from) / TEXEL)), hi = (v: number, from: number): number => Math.min(SIZE - 1, Math.ceil((v + reach - from) / TEXEL));
      const ex = b.x - a.x, ez = b.z - a.z, l = ex * ex + ez * ez || 1;
      for (let z = lo(Math.min(a.z, b.z), north); z <= hi(Math.max(a.z, b.z), north); z++) for (let x = lo(Math.min(a.x, b.x), west); x <= hi(Math.max(a.x, b.x), west); x++) {
        const px = (x + 0.5) * TEXEL + west, pz = (z + 0.5) * TEXEL + north;
        const t = clamp(((px - a.x) * ex + (pz - a.z) * ez) / l);
        const d = Math.hypot(px - a.x - ex * t, pz - a.z - ez * t) - (a.w + (b.w - a.w) * t);
        const o = (z * SIZE + x) * 4 + channel;
        const v = clamp(0.5 + d / (2 * RANGE)) * 255;
        if (v < data[o]!) data[o] = v;
      }
    }
  };
  // Narrow streams on real maps are left to their own ribbons.
  for (const r of rivers.values()) if (!f.mapped || r[0]!.w > 2) { put(0, r, () => true); yield; }
  if (f.mapped) for (let z = 0; z < SIZE; z++, yield) for (let x = 0; x < SIZE; x++) {
    const v = f.mapped.map.paved((x + 0.5) * TEXEL + west, (z + 0.5) * TEXEL + north), o = (z * SIZE + x) * 4 + 1;
    if (v > 0) data[o] = Math.min(data[o]!, clamp(0.5 + ((0.5 - v) * 10) / (2 * RANGE)) * 255);
  }
  for (const r of routes.values()) { put(r.kind === 'rail' ? 2 : 1, r.points, (p) => p.bed > 0.5); yield; }
  for (const p of f.ponds) {
    const n = Math.ceil((p.r * 1.5 + RANGE) / TEXEL), u = Math.round((p.x - west) / TEXEL), v = Math.round((p.z - north) / TEXEL);
    for (let z = Math.max(0, v - n); z < Math.min(SIZE, v + n); z++) for (let x = Math.max(0, u - n); x < Math.min(SIZE, u + n); x++) {
      const d = p.distance((x + 0.5) * TEXEL + west, (z + 0.5) * TEXEL + north);
      const o = (z * SIZE + x) * 4;
      data[o] = Math.min(data[o]!, clamp(0.5 + d / (2 * RANGE)) * 255);
    }
  }
  const { fields } = f;
  for (let z = 0; z < SIZE; z++, yield) for (let x = 0; x < SIZE; x++) data[(z * SIZE + x) * 4 + 3] = fields.at((x + 0.5) * TEXEL + west, (z + 0.5) * TEXEL + north) * 255;
  const lines = new THREE.DataTexture(data, SIZE, SIZE);
  lines.magFilter = THREE.LinearFilter;
  lines.minFilter = THREE.LinearMipmapLinearFilter;
  lines.generateMipmaps = true;
  lines.anisotropy = 4;
  lines.needsUpdate = true;
  done(lines);
}
