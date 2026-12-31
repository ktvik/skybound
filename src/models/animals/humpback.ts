import * as THREE from 'three';
import { geometryOf } from '@/core/three';
import { clamp, lerp, smoothstep, TAU } from '@/core/math';
import { Noise2D } from '@/core/noise';

/**
 * Humpback whale in body lengths. x to starboard, y up, z along the spine from the snout (0) to the flukes (1).
 * Proportions after field guides: flippers and span of the flukes are both about a third of the body.
 * `aFin`: how far out along a flipper a corner is, signed by side.
 */
const STATIONS: readonly (readonly [s: number, half: number, top: number, bottom: number])[] = [
  [0, 0.004, -0.004, -0.02], [0.012, 0.026, 0.008, -0.036], [0.04, 0.048, 0.018, -0.056], [0.09, 0.07, 0.03, -0.078], [0.15, 0.086, 0.042, -0.094], [0.19, 0.093, 0.053, -0.101], [0.22, 0.097, 0.056, -0.104],
  [0.3, 0.104, 0.066, -0.108], [0.4, 0.103, 0.073, -0.102], [0.5, 0.092, 0.072, -0.088], [0.6, 0.074, 0.066, -0.07], [0.7, 0.052, 0.054, -0.054], [0.8, 0.031, 0.041, -0.04], [0.88, 0.018, 0.029, -0.029], [0.94, 0.012, 0.018, -0.018], [0.965, 0.006, 0.008, -0.008],
];
const SLATE = new THREE.Color(0x1b2126), WHITE = new THREE.Color(0xd6dad6);

function profile(s: number): [number, number, number] {
  let i = 0;
  while (i < STATIONS.length - 2 && STATIONS[i + 1]![0] < s) i++;
  const a = STATIONS[i]!, b = STATIONS[i + 1]!, p = STATIONS[Math.max(0, i - 1)]!, n = STATIONS[Math.min(STATIONS.length - 1, i + 2)]!, t = clamp((s - a[0]) / (b[0] - a[0]));
  return [1, 2, 3].map((k) => {
    const ma = ((b[k]! - p[k]!) / (b[0] - p[0] || 1)) * (b[0] - a[0]), mb = ((n[k]! - a[k]!) / (n[0] - a[0] || 1)) * (b[0] - a[0]);
    return (2 * t ** 3 - 3 * t * t + 1) * a[k]! + (t ** 3 - 2 * t * t + t) * ma + (3 * t * t - 2 * t ** 3) * b[k]! + (t ** 3 - t * t) * mb;
  }) as [number, number, number];
}

export function humpback(seed: number): THREE.BufferGeometry {
  const noise = new Noise2D(seed), pos: number[] = [], col: number[] = [], fin: number[] = [], index: number[] = [], c = new THREE.Color();
  const push = (x: number, y: number, z: number, white: number, f = 0): number => {
    c.copy(SLATE).lerp(WHITE, clamp(white));
    pos.push(x, y, z); col.push(c.r, c.g, c.b); fin.push(f);
    return pos.length / 3 - 1;
  };
  const sheet = (nu: number, nv: number, at: (u: number, v: number) => number, flip = false): void => {
    const o: number[] = [];
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) o.push(at(i / nu, j / nv));
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const a = o[j * (nu + 1) + i]!, b = o[j * (nu + 1) + i + 1]!, d = o[(j + 1) * (nu + 1) + i]!, e = o[(j + 1) * (nu + 1) + i + 1]!;
      if (flip) index.push(a, b, d, b, e, d); else index.push(a, d, b, b, d, e);
    }
  };
  // Body, with pleats from chin to navel. The seam runs along the back.
  sheet(44, 72, (u, v) => {
    const s = Math.pow(v, 1.12) * 0.965, [half, top, bottom] = profile(s), a = u * TAU, sn = Math.sin(a), cs = Math.cos(a);
    const under = smoothstep(-0.05, -0.75, cs) * smoothstep(0.56, 0.42, s) * smoothstep(0.01, 0.06, s), pleat = under * (0.5 + 0.5 * Math.cos(a * 26)) * 0.0035;
    // Flat between the blowholes and the jaw, full further back.
    const n = lerp(0.8, 1, smoothstep(0.04, 0.3, s)), x = Math.sign(sn) * Math.pow(Math.abs(sn), n) * (half - pleat);
    let y = (cs > 0 ? top : -bottom) * Math.sign(cs) * Math.pow(Math.abs(cs), lerp(1.25, 1, smoothstep(0.05, 0.25, s)));
    y += pleat + 0.012 * Math.exp(-(((s - 0.205) / 0.014) ** 2)) * smoothstep(0.75, 1, cs);
    // The dorsal fin is a low hook on a hump, two thirds of the way back.
    y += smoothstep(0.93, 1, cs) * (0.03 * Math.exp(-(((s - 0.655) / 0.02) ** 2)) + 0.012 * Math.exp(-(((s - 0.62) / 0.05) ** 2)) + 0.006 * Math.max(0, Math.sin((s - 0.68) * 160)) * smoothstep(0.69, 0.72, s) * smoothstep(0.9, 0.84, s));
    const patches = noise.fbm(s * 9, sn * 2.2 + 4, 3), white = smoothstep(-0.15, 0.45, -cs - 0.62 + patches * 0.9) * smoothstep(0.8, 0.5, s) * 0.75;
    return push(x, y, s, white + 0.05 * noise.fbm(s * 40, a * 5, 2));
  });
  // Flippers: long, knobbly in front, white below and mostly white above.
  for (const side of [-1, 1]) for (const face of [-1, 1]) sheet(20, 7, (u, v) => {
    const chord = 0.07 * Math.sqrt(Math.max(0, 1 - Math.pow(u, 2.6))) * lerp(0.82, 1, smoothstep(0, 0.3, u)) + 0.004, knob = 0.006 * Math.max(0, Math.cos(u * 38)) * smoothstep(0.1, 0.25, u);
    const thick = Math.sin(Math.PI * Math.min(1, Math.pow(v, 0.55))) * 0.011 * (1 - u * 0.7), w = v;
    const x = side * (0.07 + u * 0.29), z = 0.265 + u * 0.1 + u * u * 0.03 - knob * (1 - w) + w * chord;
    const dark = noise.fbm(u * 5 + 9, w * 3 + side * 7, 3);
    return push(x, -0.05 - u * 0.03 + face * thick, z, face < 0 ? 0.95 + dark * 0.2 : 0.75 + dark * 2.2 - smoothstep(0.25, 0, u) * 0.8, side * u);
  }, side * face < 0);
  // Flukes: swept back to pointed tips, a notch in the middle, ragged behind. White below with a pattern of their own.
  for (const face of [-1, 1]) sheet(36, 8, (u, v) => {
    const q = u * 2 - 1, a = Math.abs(q), lead = 0.93 + 0.012 * a + 0.062 * Math.pow(a, 1.5), trail = 0.988 + 0.022 * smoothstep(0, 0.16, a) + 0.004 * smoothstep(0.7, 1, a) - 0.012 * Math.sin(a * Math.PI) + 0.0016 * Math.sin(a * 70);
    const z = lerp(lead, Math.max(trail, lead + 0.0015), v), thick = Math.sin(Math.PI * Math.min(1, Math.pow(v, 0.6))) * lerp(0.012, 0.0015, Math.pow(a, 0.5));
    const mark = noise.fbm(a * 4 + 20, v * 2.4 + Math.sign(q) * 0.3, 3);
    return push(q * 0.165, face * thick, z, face < 0 ? 0.75 + mark * 2.6 - smoothstep(0.75, 1, v) * 0.9 - smoothstep(0.25, 0.05, a) * 0.8 : 0.02);
  }, face < 0);
  // Knobs on the head, each with a hair in it.
  const knob = (x: number, y: number, z: number, r: number): void => {
    const g = new THREE.IcosahedronGeometry(r, 1), p = g.attributes.position!;
    const o = pos.length / 3;
    for (let i = 0; i < p.count; i++) { push(x + p.getX(i), y + p.getY(i) * 0.7, z + p.getZ(i), 0.06); index.push(o + i); }
  };
  for (let i = 0; i < 9; i++) knob(0, profile(0.02 + i * 0.018)[1] + 0.001, 0.02 + i * 0.018, 0.0045);
  for (const side of [-1, 1]) for (let i = 0; i < 9; i++) {
    const s = 0.018 + i * 0.019, [half, top] = profile(s);
    knob(side * half * 0.62, top * 0.72 + 0.001, s, 0.004);
    if (i % 2) knob(side * half * 0.97, -0.012, s + 0.006, 0.0042);
  }
  return geometryOf({ position: [pos, 3], color: [col, 3], aFin: [fin, 1] }, index);
}
