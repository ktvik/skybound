// Ported from the boat simulator.
import { clamp, smoothstep } from '@/core/math';
import type { Noise2D } from '@/core/noise';
import { range, type Rng } from '@/core/random';

/** What the place lives from. */
export type HarbourKind = 'town' | 'marina' | 'fishing' | 'outport';

/** A box in the harbour's own axes: u along the shore, v out to sea. `lu`, `lv` are its sides. */
export interface Structure {
  kind: 'concrete' | 'timber' | 'pontoon';
  u: number;
  v: number;
  lu: number;
  lv: number;
  top: number;
  height: number;
}

export interface MooredBoat { u: number; v: number; along: boolean; seed: number }
export interface Building { u: number; v: number; kind: 'house' | 'shed' ; rot: number; seed: number }

/** A harbour: `nx`, `nz` point out to sea. Moles are lines in local axes. */
export interface Harbour {
  kind: HarbourKind;
  x: number;
  z: number;
  nx: number;
  nz: number;
  halfWidth: number;
  reach: number;
  depth: number;
  moles: { points: [number, number][]; crest: number; concrete: boolean }[];
  structures: Structure[];
  boats: MooredBoat[];
  buildings: Building[];
}

/** Bollards along the front of a quay, as u. */
export const bollardsOf = (s: Structure): number[] => {
  const out: number[] = [];
  for (let u = -s.lu / 2 + 2; u < s.lu / 2; u += 4) out.push(s.u + u);
  return out;
};
export const BOLLARD_INSET = 0.55;

const toLocal = (h: Harbour, x: number, z: number): [number, number] => {
  const dx = x - h.x;
  const dz = z - h.z;
  return [dx * h.nz - dz * h.nx, dx * h.nx + dz * h.nz];
};
export const toWorld = (h: Harbour, u: number, v: number): [number, number] => [h.x + u * h.nz + v * h.nx, h.z - u * h.nx + v * h.nz];

/** Turn about y that takes +x along u and +z along v. */
export const harbourYaw = (h: Harbour): number => Math.atan2(h.nx, h.nz);

const moleLayouts = (kind: HarbourKind, w: number, r: number, rng: Rng): Harbour['moles'] => {
  const m = rng() < 0.5 ? 1 : -1;
  const flip = (pts: [number, number][]): [number, number][] => pts.map(([u, v]) => [u * m, v]);
  const crest = range(rng, 2.4, 3.4);
  if (kind === 'outport') {
    return rng() < 0.5
      ? [{ points: flip([[-w, 0], [-w * 0.9, r * 0.45], [-w * 0.55, r * 0.62]]), crest: 2, concrete: false }]
      : [];
  }
  switch (Math.floor(rng() * 4)) {
    case 0:
      return [{ points: flip([[-w, -4], [-w * 1.05, r * 0.5], [-w * 0.7, r * 0.88], [-w * 0.1, r], [w * 0.3, r * 0.98]]), crest, concrete: false }];
    case 1:
      return [
        { points: flip([[-w, -4], [-w, r * 0.7], [-w * 0.3, r]]), crest, concrete: false },
        { points: flip([[w, -4], [w * 1.02, r * 0.62], [w * 0.4, r * 0.82]]), crest, concrete: false },
      ];
    case 2:
      return [{ points: flip([[-w, -4], [-w, r * 0.92], [w * 0.15, r * 0.92]]), crest: crest + 0.4, concrete: true }];
    default:
      return [
        { points: flip([[-w * 1.1, -4], [-w * 0.8, r * 0.6], [w * 0.2, r]]), crest, concrete: rng() < 0.4 },
        { points: flip([[w, -4], [w * 0.95, r * 0.45]]), crest: crest - 0.6, concrete: false },
      ];
  }
};

/** Plans quays, pontoons, moles, berths and houses. */
export const buildHarbour = (kind: HarbourKind, x: number, z: number, nx: number, nz: number, rng: Rng): Harbour => {
  const town = kind === 'town';
  const halfWidth = town ? 125 : { marina: 75, fishing: 85, outport: 45 }[kind as Exclude<HarbourKind, 'town'>];
  const reach = town ? 190 : { marina: 120, fishing: 130, outport: 70 }[kind as Exclude<HarbourKind, 'town'>];
  const structures: Structure[] = [];
  const boats: MooredBoat[] = [];
  const buildings: Building[] = [];

  const quayLen = halfWidth * (kind === 'outport' ? 1 : 1.35);
  const timber = kind === 'outport' || (kind === 'marina' && rng() < 0.4);
  structures.push({ kind: timber ? 'timber' : 'concrete', u: 0, v: -4, lu: quayLen, lv: 8, top: town ? 1.7 : 1.35, height: timber ? 0.35 : 9 });
  if (town || kind === 'marina') {
    const n = town ? 2 : 1;
    for (let i = 0; i < n; i++) {
      const u = town ? 55 + i * 34 : halfWidth * 0.42;
      const len = town ? 62 : 48;
      structures.push({ kind: 'pontoon', u, v: len / 2, lu: 2.4, lv: len, top: 0.55, height: 0.9 });
      for (let k = 0; k < Math.floor(len / 7); k++) {
        const v = 8 + k * 6.6;
        for (const side of [-1, 1]) {
          structures.push({ kind: 'pontoon', u: u + side * 4.4, v: v + 3, lu: 6.4, lv: 0.6, top: 0.5, height: 0.5 });
          if (rng() < 0.72) boats.push({ u: u + side * 5.2, v, along: false, seed: Math.floor(rng() * 1e6) });
        }
      }
    }
  }
  if (kind === 'fishing') {
    structures.push({ kind: 'concrete', u: -halfWidth * 0.45, v: 14, lu: 7, lv: 30, top: 1.6, height: 9 });
    boats.push({ u: -halfWidth * 0.45 + 6, v: 14, along: false, seed: Math.floor(rng() * 1e6) });
  }
  const rows = town ? 5 : 2;
  for (let r = 0; r < rows; r++) {
    const step = town ? 15 : 13;
    for (let u = -quayLen / 2 + 5; u < quayLen / 2; u += step) {
      if (rng() < 0.14) continue;
      const shed = r === 0 && (kind === 'fishing' || kind === 'outport' || rng() < 0.45);
      buildings.push({ u: u + range(rng, -1.5, 1.5), v: -15 - r * 17 + range(rng, -1.5, 1.5), kind: shed ? 'shed' : 'house', rot: (rng() < 0.5 ? 0 : Math.PI / 2) + range(rng, -0.06, 0.06), seed: Math.floor(rng() * 1e6) });
    }
  }
  return { kind, x, z, nx, nz, halfWidth, reach, depth: town ? 8 : 5, moles: moleLayouts(town ? 'marina' : kind, halfWidth, reach, rng), structures, boats, buildings };
};

const segDistance = (px: number, py: number, a: [number, number], b: [number, number]): number => {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const t = clamp(((px - a[0]) * dx + (py - a[1]) * dy) / (dx * dx + dy * dy));
  return Math.hypot(px - a[0] - dx * t, py - a[1] - dy * t);
};

/** Bends the land: digs the basin, levels the quay and heaps up the moles. */
export const applyHarbour = (h: Harbour, x: number, z: number, height: number, noise: Noise2D): number => {
  const [u, v] = toLocal(h, x, z);
  const w = h.halfWidth;
  if (Math.abs(u) > w * 1.6 || v < -w * 1.4 || v > h.reach * 1.5) return height;
  const side = 1 - smoothstep(w * 0.92, w * 1.35, Math.abs(u));
  const basin = side * smoothstep(-1.5, 0.5, v) * (1 - smoothstep(h.reach * 0.95, h.reach * 1.35, v));
  if (basin > 0) {
    const bed = -h.depth + noise.get(x / 23, z / 23) * 1.4;
    height = Math.min(height, height + (Math.min(bed, height) - height) * basin);
  }
  const apron = side * (1 - smoothstep(-1.5, 0.5, v)) * smoothstep(-w * 1.25, -w * 0.55, v);
  if (apron > 0) height += ((h.structures[0]?.top ?? 1.4) - 0.12 + Math.max(0, -v - 12) * 0.075 - height) * apron;
  for (const m of h.moles) {
    let d = Infinity;
    for (let i = 1; i < m.points.length; i++) d = Math.min(d, segDistance(u, v, m.points[i - 1]!, m.points[i]!));
    if (d < 26) {
      const rough = m.concrete ? 0.25 : 0.75;
      const crest = m.crest - (m.concrete ? 1.2 : 0) - Math.max(0, d - 1.6) * 0.62 + noise.get(x / 1.9, z / 1.9) * rough + noise.get(x / 4.3, z / 4.3) * rough;
      height = Math.max(height, crest);
    }
  }
  return height;
};

/** 1 on quays and among the houses, where nothing grows. */
export const harbourGround = (h: Harbour, x: number, z: number): number => {
  const [u, v] = toLocal(h, x, z), w = h.halfWidth;
  return Math.max(smoothstep(w * 1.05, w * 0.95, Math.abs(u)) * smoothstep(-w * 0.75, -w * 0.62, v) * smoothstep(h.reach * 1.2, h.reach, v), ...h.moles.map((m) => {
    let d = Infinity;
    for (let i = 1; i < m.points.length; i++) d = Math.min(d, segDistance(u, v, m.points[i - 1]!, m.points[i]!));
    return smoothstep(9, 7, d);
  }));
};
