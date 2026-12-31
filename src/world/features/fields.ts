/**
 * The patchwork of fields, defined once for the CPU (crops, tractors) and once for
 * the terrain shader. Keep both halves identical.
 */
const fract = (v: number): number => v - Math.floor(v);

export function hash12(x: number, y: number): number {
  let a = fract(x * 0.1031), b = fract(y * 0.1031), c = fract(x * 0.1031);
  const d = a * (b + 33.33) + b * (c + 33.33) + c * (a + 33.33);
  a += d; b += d; c += d;
  return fract((a + b) * c);
}

function vnoise(x: number, y: number): number {
  const i = Math.floor(x), j = Math.floor(y);
  let u = x - i, v = y - j;
  u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
  const a = hash12(i, j), b = hash12(i + 1, j), c = hash12(i, j + 1), d = hash12(i + 1, j + 1);
  return a + (b - a) * u + (c + (d - c) * u - a - (b - a) * u) * v;
}

export type Crop = 'pasture' | 'wheat' | 'green' | 'soil' | 'stubble' | 'rape' | 'meadow';

export interface Plot {
  crop: Crop;
  /** Metres to the nearest plot edge. */
  edge: number;
  /** World position of the plot centre. */
  cx: number;
  cz: number;
  /** Row direction: true along the plot's local y. */
  alongY: boolean;
  width: number;
  depth: number;
  /** Same number for every point on the plot. */
  id: number;
  /** Unique per plot, 0..1. */
  tone: number;
}

/** 1 for a mix of crops, 0 where all farmland is grass. */
let arable = 1;
export function setArable(share: number): void { arable = share; }

const C = 0.83, S = 0.557;
export const PLOT_DEPTH = 210;

export function plotAt(x: number, z: number): Plot {
  // TURN * p with the column-major matrix (C, S, -S, C).
  let u = C * x - S * z, v = S * x + C * z;
  const n = vnoise(u / 160, v / 160), m = vnoise(u / 160 + 7, v / 160 + 7);
  u += 14 * n; v += 14 * m;
  const row = Math.floor(v / PLOT_DEPTH);
  const w = 130 + 190 * hash12(row, 3);
  const offset = hash12(row, 9) * 7;
  const c = u / w + offset;
  const col = Math.floor(c);
  const k = hash12(col, row) * (0.28 + 0.72 * arable), tone = hash12(col + 41, row + 41);
  const fx = c - col, fy = v / PLOT_DEPTH - row;
  const crop: Crop = k < 0.28 ? 'pasture' : k < 0.46 ? 'wheat' : k < 0.6 ? 'green' : k < 0.74 ? 'soil' : k < 0.86 ? 'stubble' : k < 0.92 ? 'rape' : 'meadow';
  const pu = (col + 0.5 - offset) * w - 7, pv = (row + 0.5) * PLOT_DEPTH - 7;
  return {
    crop, tone, width: w, depth: PLOT_DEPTH, id: (row + 512) * 1024 + col + 512, alongY: tone <= 0.5,
    edge: Math.min(Math.min(fx, 1 - fx) * w, Math.min(fy, 1 - fy) * PLOT_DEPTH),
    cx: C * pu + S * pv, cz: -S * pu + C * pv,
  };
}

/** Local plot axes in world space, for driving along rows. */
export const PLOT_U = { x: C, z: -S };
export const PLOT_V = { x: S, z: C };

export const FIELDS_GLSL = /* glsl */ `
const mat2 TURN = mat2(.83, .557, -.557, .83);
struct Plot { float k, tone, edge, row; vec2 centre, across; };
Plot plotAt(vec2 world) {
  vec2 p = TURN * world;
  p += 14. * vec2(vnoise(p / 160.), vnoise(p / 160. + 7.));
  float row = floor(p.y / 210.);
  float w = 130. + 190. * hash12(vec2(row, 3.));
  float offset = hash12(vec2(row, 9.)) * 7.;
  float x = p.x / w + offset;
  vec2 id = vec2(floor(x), row);
  Plot o;
  o.k = hash12(id);
  o.tone = hash12(id + 41.);
  float fx = x - id.x, fy = p.y / 210. - row;
  o.edge = min(min(fx, 1. - fx) * w, min(fy, 1. - fy) * 210.);
  o.row = o.tone > .5 ? p.x : p.y;
  o.across = o.tone > .5 ? vec2(.83, -.557) : vec2(.557, .83);
  vec2 c = vec2((id.x + .5 - offset) * w, (row + .5) * 210.) - 7.;
  o.centre = vec2(.83 * c.x + .557 * c.y, -.557 * c.x + .83 * c.y);
  return o;
}`;
