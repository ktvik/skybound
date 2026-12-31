import type { Finish, MeshBuilder } from './meshBuilder';

/** Larger pieces that turn up in many buildings and structures. */
const WHITE: Finish = { color: 0xf2f1ec, rough: 0.6 }, GREY: Finish = { color: 0x9aa2a6, rough: 0.55 }, DARK: Finish = { color: 0x4b5256, rough: 0.6 }, YELLOW: Finish = { color: 0xe0a51c, rough: 0.45 };

/** House body under a ridge roof. The ridge runs along x. */
export function gabled(b: MeshBuilder, x0: number, x1: number, z: number, w: number, eaves: number, ridge: number, wall: Finish, roof: Finish): void {
  // In short lengths: depth is reckoned at the corners, and one long wall would cut through the windows in front of it.
  const n = Math.max(1, Math.round((x1 - x0) / 3)), l = (x1 - x0) / n;
  for (let i = 0; i < n; i++) b.box(l, eaves + 1.5, w, { x: x0 + (i + 0.5) * l, y: (eaves - 1.5) / 2, z }, wall);
  b.prism([[-w / 2, eaves], [w / 2, eaves], [0, ridge]], x0, x1, { z, ry: Math.PI / 2 }, wall);
  const slope = Math.hypot(w / 2 + 0.5, (ridge - eaves) * (1 + 1 / w)), tilt = Math.atan2(ridge - eaves, w / 2);
  for (const m of [-1, 1]) b.box(x1 - x0 + 0.9, 0.22, slope, { x: (x0 + x1) / 2, y: (eaves + ridge) / 2 - 0.12 * Math.cos(tilt) + 0.1, z: z + m * (w / 4 + 0.2), rx: m * tilt }, roof);
}

/** Four-sided roof that curves in from `r0` to `r1`. */
export const pyramid = (b: MeshBuilder, x: number, z: number, y0: number, y1: number, r0: number, r1: number, f: Finish): MeshBuilder => b.surface(4, 1, (u, v) => { const a = (u * 4 + 0.5) * (Math.PI / 2), r = (v ? r1 : r0) * Math.SQRT2; return [x + Math.cos(a) * r, v ? y1 : y0, z - Math.sin(a) * r]; }, f, [r0 * 8, y1 - y0]);

/** Lattice tower on a square foot: half width at each height, painted in bands. */
export function lattice(b: MeshBuilder, half: (y: number) => number, height: number, panels: number, colours: readonly Finish[]): void {
  let y0 = 0;
  for (let i = 0; i < panels; i++) {
    const y1 = height * (1 - (1 - (i + 1) / panels) ** 1.25), a = half(y0), c = half(y1), f = colours[Math.floor((y1 / height) * 6.99) % colours.length]!, leg = 0.07 + 0.012 * a * 2;
    const p = (k: number, r: number, y: number): [number, number, number] => [k === 0 || k === 3 ? -r : r, y, k < 2 ? -r : r];
    for (let k = 0; k < 4; k++) {
      const m = (k + 1) % 4;
      b.rod(p(k, a, y0), p(k, c, y1), leg * 1.6, leg * 1.5, f, 5).rod(p(k, a, y0), p(m, c, y1), leg * 0.7, leg * 0.7, f, 4).rod(p(m, a, y0), p(k, c, y1), leg * 0.7, leg * 0.7, f, 4).rod(p(k, c, y1), p(m, c, y1), leg * 0.7, leg * 0.7, f, 4);
    }
    y0 = y1;
  }
}

/** Travelling jib crane of a shipyard: portal, tower, cab and a lattice jib. */
export function yardCrane(b: MeshBuilder, x: number, z: number, height: number, jib: number, angle: number, f: Finish): void {
  const c = Math.cos(angle), s = Math.sin(angle), out = (r: number, y: number, o = 0): [number, number, number] => [x + c * r - s * o, y, z + s * r + c * o];
  for (const m of [-1, 1]) for (const k of [-1, 1]) b.rod([x + m * 3.6, 0, z + k * 3.6], [x + m * 1.5, 9, z + k * 1.5], 0.42, 0.36, f, 6);
  b.box(4, 1, 4, { x, y: 9.3, z }, f).rod([x, 9, z], [x, height, z], 1.15, 1.05, f, 14).box(3.4, 2.6, 3, { x: x + c * 1.6, y: height + 0.6, z: z + s * 1.6, ry: -angle }, WHITE).box(5, 2.2, 3, { x: x - c * 3.6, y: height + 0.5, z: z - s * 3.6, ry: -angle }, GREY);
  const n = Math.round(jib / 3), tip = height + jib * 0.52;
  for (const o of [-0.7, 0.7]) for (const u of [0, 1.3]) b.rod(out(2, height + 1 + u, o), out(jib, tip + u * 0.2, o * 0.4), 0.13, 0.1, f, 4);
  for (let k = 0; k < n; k++) { const t = k / n, q = (k + 1) / n, y = (v: number, u: number): number => height + 1 + (tip - height - 1) * v + u * (1 - v * 0.8); b.rod(out(2 + (jib - 2) * t, y(t, 0), 0.7 * (1 - t * 0.6)), out(2 + (jib - 2) * q, y(q, 1.3), -0.7 * (1 - q * 0.6)), 0.06, 0.06, f, 4).rod(out(2 + (jib - 2) * t, y(t, 1.3), -0.7 * (1 - t * 0.6)), out(2 + (jib - 2) * q, y(q, 0), 0.7 * (1 - q * 0.6)), 0.06, 0.06, f, 4); }
  b.rod(out(-3, height + 7), out(jib, tip), 0.05, 0.05, DARK, 4).rod(out(0, height), out(-3, height + 7), 0.2, 0.16, f, 6).rod(out(jib, tip), out(jib, 9), 0.035, 0.035, DARK, 4).box(0.6, 1, 0.6, { x: x + c * jib, y: 8.6, z: z + s * jib }, YELLOW);
}
