import { MeshBuilder, type Finish } from '../kit/meshBuilder';

const WHITE: Finish = { color: 0xeef0ea, rough: 0.9 };

/** Playing field round the origin, laid over the ground: `y` tells its height from the middle. Grass with goals for football, else red clay. */
export function pitch(b: MeshBuilder, long: number, wide: number, y: (u: number, v: number) => number, football: boolean): void {
  b.surface(18, 12, (u, v) => { const p = (u - 0.5) * long, q = (v - 0.5) * wide; return [p, y(p, q), q]; }, { color: football ? 0x35542c : 0x8c4334, rough: 0.95 });
  const line = (p0: number, q0: number, p1: number, q1: number): void => { const len = Math.hypot(p1 - p0, q1 - q0), k = Math.max(1, Math.round(len / 9)); for (let i = 0; i < k; i++) { const t0 = i / k, t1 = (i + 1) / k, pm = p0 + (p1 - p0) * (t0 + t1) / 2, qm = q0 + (q1 - q0) * (t0 + t1) / 2; b.box(len / k, 0.05, 0.16, { x: pm, y: y(pm, qm) + 0.05, z: qm, ry: Math.atan2(-(q1 - q0), p1 - p0) }, WHITE); } };
  const P = long / 2 - 2, Q = wide / 2 - 2;
  for (const m of [-1, 1]) { line(-P, m * Q, P, m * Q); line(m * P, -Q, m * P, Q); }
  line(0, -Q, 0, Q);
  const r = Math.min(9.15, Q * 0.4);
  for (let i = 0; i < 20; i++) line(Math.cos(i * 0.314) * r, Math.sin(i * 0.314) * r, Math.cos((i + 1) * 0.314) * r, Math.sin((i + 1) * 0.314) * r);
  if (football) for (const m of [-1, 1]) {
    const d = Math.min(16.5, P * 0.32), g = Math.min(20, Q * 0.62), h0 = y(m * P, 0);
    line(m * P, -g, m * (P - d), -g); line(m * P, g, m * (P - d), g); line(m * (P - d), -g, m * (P - d), g);
    b.rod([m * P, h0, -3.66], [m * P, h0 + 2.44, -3.66], 0.06, 0.06, WHITE, 6).rod([m * P, h0, 3.66], [m * P, h0 + 2.44, 3.66], 0.06, 0.06, WHITE, 6).rod([m * P, h0 + 2.44, -3.66], [m * P, h0 + 2.44, 3.66], 0.06, 0.06, WHITE, 6);
  }
}
