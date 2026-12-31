// Ported from the boat simulator.
import { clamp, lerp, smoothstep } from '@/core/math';

/** Lines of a hull as a few numbers. y = 0 is the waterline and -z is forward. `transom` is the width of the stern as a share of the beam (0 = double-ended), `section` 1.5 = V to 4 = U, `chine` where the knuckle lies (0 = round), `rocker` how much the keel rises aft. */
export interface HullLines {
  length: number;
  beam: number;
  draft: number;
  freeboard: number;
  sheerBow: number;
  sheerStern: number;
  transom: number;
  rake: number;
  fullness: number;
  section: number;
  chine: number;
  rocker: number;
}

const WIDEST = 0.44;

export const halfBeam = (h: HullLines, t: number): number => {
  const k = t < WIDEST ? lerp(h.transom, 1, Math.pow(Math.sin((t / WIDEST) * Math.PI * 0.5), h.transom < 0.15 ? 0.72 : 1)) : 1 - Math.pow((t - WIDEST) / (1 - WIDEST), h.fullness);
  return Math.max(0.004, (h.beam / 2) * k);
};
export const sheerY = (h: HullLines, t: number): number => h.freeboard + h.sheerBow * Math.pow(Math.max(0, (t - 0.38) / 0.62), 2) + h.sheerStern * Math.pow(Math.max(0, (0.38 - t) / 0.38), 2);
export const keelY = (h: HullLines, t: number): number => {
  const stern = h.rocker * Math.pow(Math.max(0, (0.42 - t) / 0.42), 1.7);
  const bow = Math.pow(Math.max(0, (t - 0.7) / 0.3), 2.4);
  return -h.draft * (1 - stern) + bow * (h.draft + sheerY(h, 1) * 0.52) + (h.transom < 0.15 ? Math.pow(Math.max(0, (0.16 - t) / 0.16), 2.2) * (h.draft * (1 - stern) + h.freeboard * 0.5) : 0);
};
const widthAt = (h: HullLines, t: number, s: number): number => {
  const v = smoothstep(0.55, 1, t);
  if (h.chine > 0) {
    const c = lerp(h.chine, 0.62, v);
    return s < c ? 0.86 * Math.pow(s / c, 0.92) : lerp(0.86, 1, Math.pow((s - c) / (1 - c), 0.8));
  }
  return Math.pow(1 - Math.pow(1 - s, lerp(h.section, 1.7, v)), lerp(0.62, 0.95, v));
};
/** A point on the starboard side: t from stern (0) to bow (1), s from keel (0) to gunwale (1). */
export const hullPoint = (h: HullLines, t: number, s: number): [number, number, number] => {
  const y0 = keelY(h, t), y1 = sheerY(h, t);
  const y = lerp(y0, y1, s);
  const z = h.length / 2 - t * h.length - h.rake * smoothstep(0.72, 1, t) * clamp((y + h.draft) / (sheerY(h, 1) + h.draft)) + h.rake * 0.5;
  return [halfBeam(h, t) * widthAt(h, t, s), y, z];
};
/** A lid at the height of the gunwale. Drawn into depth only, so the sea never shows inside a boat. */
export const lidOutline = (h: HullLines, rows = 24): { positions: Float32Array; index: number[] } => {
  const positions = new Float32Array((rows + 1) * 6), index: number[] = [];
  for (let i = 0; i <= rows; i++) {
    const [x, y, z] = hullPoint(h, (i / rows) * 0.998, 1);
    positions.set([-x, y, z, x, y, z], i * 6);
    if (i < rows) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  }
  return { positions, index };
};
