// Ported from the boat simulator.
import { Vector3 } from 'three';
import { clamp, lerp } from '@/core/math';
import { MeshBuilder, Pattern, type Finish, type P3 } from '../../kit/meshBuilder';
import { halfBeam, hullPoint, keelY, sheerY, type HullLines } from './hull';

export type PartName = 'rudder' | 'tiller' | 'wheel' | 'outboard' | 'oarL' | 'oarR' | 'prop' | `boom${number}` | `gaff${number}` | `yard${number}`;
export interface MovingPart { name: PartName; mesh: MeshBuilder; pivot: Vector3 }
export interface BoatModel { body: MeshBuilder; parts: MovingPart[]; fenders?: FenderSpec[] }
export interface FenderSpec { x: number; y: number; z: number; s: number }

export const F = {
  gel: { color: 0xeef0ee, rough: 0.16 } as Finish,
  gelMatte: { color: 0xe4e5e1, rough: 0.6 } as Finish,
  nonskid: { color: 0xd3d4ce, rough: 0.85, pattern: Pattern.concrete } as Finish,
  glass: { color: 0x0d1418, rough: 0.05, metal: 0.25, glow: 0.35 } as Finish,
  steel: { color: 0xc9ced2, rough: 0.18, metal: 1 } as Finish,
  alu: { color: 0xb9bec2, rough: 0.38, metal: 0.85 } as Finish,
  black: { color: 0x14171a, rough: 0.5 } as Finish,
  rubber: { color: 0x1c1f22, rough: 0.88 } as Finish,
  teak: { color: 0xa97b4b, rough: 0.72, pattern: Pattern.teak } as Finish,
  varnish: { color: 0x9a5a24, rough: 0.2, pattern: Pattern.clinker } as Finish,
  oak: { color: 0x7d5430, rough: 0.5, pattern: Pattern.timber } as Finish,
  spar: { color: 0xb8803f, rough: 0.3 } as Finish,
  rope: { color: 0xd9d2bf, rough: 0.95 } as Finish,
  tar: { color: 0x2a2420, rough: 0.85 } as Finish,
  wire: { color: 0x8f969b, rough: 0.35, metal: 0.9 } as Finish,
  cushion: { color: 0x2f3e50, rough: 0.9, pattern: Pattern.canvas } as Finish,
  orange: { color: 0xe2571f, rough: 0.55 } as Finish,
  bronze: { color: 0x9a7438, rough: 0.35, metal: 0.9 } as Finish,
};
export const paint = (color: number, rough = 0.2, pattern: Finish['pattern'] = Pattern.none): Finish => ({ color, rough, pattern });

const wl = (h: HullLines, t: number, y: number): number => clamp((y - keelY(h, t)) / (sheerY(h, t) - keelY(h, t)));

const seam = (h: HullLines, t: number, s: number): number => Math.min(1, s / 0.02) * Math.min(1, Math.max(0, 0.9995 - t) / 0.004) * (h.transom < 0.15 ? Math.min(1, t / 0.004) : 1);

/** Hull with bottom paint, boot stripe and topsides; `strakes` gives clinker planking. */
export const shell = (b: MeshBuilder, h: HullLines, o: { side: Finish; bottom?: Finish; stripe?: Finish; strakes?: number; off?: number; stripeAt?: number }): void => {
  const off = o.off ?? 0, st = o.stripeAt ?? 0.09;
  const NT = Math.max(20, Math.min(44, Math.round(h.length * 2.4)));
  const n = o.strakes ?? 0;
  for (const m of [-1, 1]) {
    const band = (lo: (t: number) => number, hi: (t: number) => number, rows: number, f: Finish, uv: [number, number]): void => {
      b.surface(NT, rows, (u, v) => {
        const t = u * 0.9995;
        const s = lerp(lo(t), hi(t), v);
        const [x, y, z] = hullPoint(h, t, s);
        const k = n ? (1 - ((s * n) % 1)) * 0.012 * Math.min(1, h.length / 5) : 0;
        return [off + m * (x + k) * seam(h, t, s), y, z];
      }, f, uv);
    };
    band(() => 0, (t) => wl(h, t, 0.02), 8, o.bottom ?? o.side, [h.length, n ? n * 0.4 : 1]);
    if (o.stripe) {
      band((t) => wl(h, t, 0.02), (t) => wl(h, t, st), 2, o.stripe, [h.length, 0.1]);
      band((t) => wl(h, t, st), () => 1, n ? n * 2 : 10, o.side, [h.length, n ? n * 0.65 : h.freeboard]);
    } else band((t) => wl(h, t, 0.02), () => 1, n ? n * 2 : 10, o.side, [h.length, n ? n * 0.65 : h.freeboard]);
  }
  const post = (t: number, r: number): void => { b.tube(Array.from({ length: 9 }, (_, i) => { const [, y, z] = hullPoint(h, t, i / 8); return [off, y, z] as P3; }), r, o.side, 6); };
  const thick = 0.008 + h.length * 0.0022;
  post(0.998, thick);
  if (h.transom < 0.15) post(0.002, thick);
  if (h.transom >= 0.15) b.surface(12, 36, (u, v) => { const [x, y, z] = hullPoint(h, 0, v * v); return [off + (u * 2 - 1) * (x + 0.004), y, z - 0.004]; }, o.side, [h.beam, h.freeboard]);
};

/** Deck between two stations, open in the middle where `inner` says so. */
export const deck = (b: MeshBuilder, h: HullLines, t0: number, t1: number, f: Finish, o: { inner?: (t: number) => number; drop?: number; camber?: number; off?: number } = {}): void => {
  const { drop = 0.02, camber = 0.03, off = 0 } = o;
  const seg = Math.max(6, Math.round((t1 - t0) * 30));
  const at = (t: number, x: number): P3 => { const hb = halfBeam(h, t); return [off + x, sheerY(h, t) - drop + camber * (1 - (x / (hb + 0.001)) ** 2) * h.beam * 0.5, hullPoint(h, t, 1)[2]]; };
  const len = (t1 - t0) * h.length;
  for (const m of [-1, 1]) b.surface(seg, 6, (u, v) => {
    const t = lerp(t0, t1, u), hb = halfBeam(h, t) - 0.01, inn = Math.min(o.inner?.(t) ?? 0, hb);
    return at(t, m * lerp(inn, hb, v));
  }, f, [len, h.beam / 2]);
};

/** Inside and floor of an open boat. */
export const interior = (b: MeshBuilder, h: HullLines, sole: number, side: Finish, floor: Finish, o: { t0?: number; t1?: number; inset?: number } = {}): void => {
  const { t0 = 0.012, t1 = 0.965, inset = 0.045 } = o;
  const NT = 26;
  const w = (t: number, y: number): number => { const s = wl(h, t, y); return Math.max(0, hullPoint(h, t, s)[0] - inset); };
  const zAt = (t: number, y: number): number => hullPoint(h, t, wl(h, t, y))[2] + (t > 0.9 ? 0.05 : 0);
  const bot = (t: number): number => Math.max(sole, keelY(h, t) + 0.05);
  for (const m of [-1, 1]) b.surface(NT, 6, (u, v) => { const t = lerp(t0, t1, u), y = lerp(bot(t), sheerY(h, t) - 0.01, v); return [m * w(t, y), y, zAt(t, y)]; }, side, [h.length, h.freeboard * 4]);
  b.surface(NT, 4, (u, v) => { const t = lerp(t0, t1, u); return [(v * 2 - 1) * w(t, bot(t)), bot(t), zAt(t, bot(t))]; }, floor, [h.length, h.beam]);
  for (const t of [t0, t1]) b.surface(8, 4, (u, v) => { const y = lerp(bot(t), sheerY(h, t) - 0.01, v); return [(u * 2 - 1) * w(t, y), y, zAt(t, y)]; }, side, [h.beam, h.freeboard * 4]);
};

export const gunwale = (b: MeshBuilder, h: HullLines, r: number, f: Finish, o: { off?: number; up?: number; out?: number; t0?: number; t1?: number } = {}): void => {
  for (const m of [-1, 1]) {
    const pts: P3[] = [];
    for (let i = 0; i <= 14; i++) { const t = lerp(o.t0 ?? 0, o.t1 ?? 0.998, i / 14); const [x, y, z] = hullPoint(h, t, 1); pts.push([(o.off ?? 0) + m * (x + (o.out ?? 0)), y + (o.up ?? 0), z]); }
    b.tube(pts, r, f, 7);
  }
  if (h.transom >= 0.15 && !(o.t0 ?? 0)) { const [x, y, z] = hullPoint(h, 0, 1); b.rod([(o.off ?? 0) - x, y + (o.up ?? 0), z], [(o.off ?? 0) + x, y + (o.up ?? 0), z], r, r, f, 7); }
};

export const lifelines = (b: MeshBuilder, h: HullLines, height: number, o: { off?: number; t0?: number; t1?: number; pulpit?: boolean; sides?: number[]; step?: number } = {}): void => {
  const { off = 0, t0 = 0.05, t1 = 0.93, sides = [-1, 1], step = 2 } = o;
  const n = Math.max(2, Math.round(((t1 - t0) * h.length) / step));
  const p = (t: number, m: number, y: number): P3 => { const [x, sy, z] = hullPoint(h, t, 1); return [off + m * Math.max(0.05, x - 0.07), sy + y, z + 0.05]; };
  for (const m of sides) {
    for (let i = 0; i <= n; i++) { const t = lerp(t0, t1, i / n); b.rod(p(t, m, -0.02), p(t, m, height), 0.013, 0.011, F.steel, 6); }
    for (const y of [height - 0.01, height * 0.5]) b.tube(Array.from({ length: n + 1 }, (_, i) => p(lerp(t0, t1, i / n), m, y)), 0.005, F.wire, 4);
  }
  if (o.pulpit !== false) for (const y of [height, height * 0.5]) b.tube([p(t1, -1, y), p(0.985, -1, y + 0.03), p(0.985, 1, y + 0.03), p(t1, 1, y)], 0.014, F.steel, 6);
};

export const cleat = (b: MeshBuilder, x: number, y: number, z: number, s = 1): void => {
  b.rod([x, y, z], [x, y + 0.05 * s, z], 0.018 * s, 0.018 * s, F.steel, 6).rod([x, y + 0.055 * s, z - 0.11 * s], [x, y + 0.055 * s, z + 0.11 * s], 0.014 * s, 0.014 * s, F.steel, 6);
};
export const winch = (b: MeshBuilder, x: number, y: number, z: number, s = 1): void => { b.rod([x, y, z], [x, y + 0.16 * s, z], 0.075 * s, 0.055 * s, F.steel, 12); };
export const fender = (list: FenderSpec[], x: number, y: number, z: number, s = 1): void => { list.push({ x, y, z, s }); };
export const coil = (b: MeshBuilder, x: number, y: number, z: number, r = 0.18, f: Finish = F.rope): void => {
  for (let k = 0; k < 3; k++) b.tube(Array.from({ length: 10 }, (_, i) => [x + Math.cos(i * 0.628) * (r - k * 0.03), y + 0.012 + k * 0.012, z + Math.sin(i * 0.628) * (r - k * 0.03)] as const), 0.011, f, 5, true);
};

export const wheelPart = (r: number, at: P3, tilt: number, f: Finish = F.black): MovingPart => {
  const w = new MeshBuilder();
  const c = Math.cos(tilt), s = Math.sin(tilt);
  const pt = (a: number, q: number): P3 => [Math.sin(a) * q, Math.cos(a) * q * c, Math.cos(a) * q * s];
  w.tube(Array.from({ length: 16 }, (_, i) => pt((i / 16) * 6.283, r)), Math.max(0.014, r * 0.035), f, 7, true);
  for (let i = 0; i < 5; i++) w.rod([0, 0, 0], pt((i / 5) * 6.283, r), 0.012, 0.01, F.steel, 6);
  w.sphere(0.04, {}, F.steel);
  return { name: 'wheel', mesh: w, pivot: new Vector3(...at) };
};
export const shipWheel = (r: number, at: P3): MovingPart => {
  const w = new MeshBuilder();
  const pt = (a: number, q: number): P3 => [Math.sin(a) * q, Math.cos(a) * q, 0];
  for (const q of [r, r * 0.86, r * 0.25]) w.tube(Array.from({ length: 16 }, (_, i) => pt((i / 16) * 6.283, q)), 0.035, F.varnish, 7, true);
  for (let i = 0; i < 8; i++) w.rod(pt((i / 8) * 6.283, 0), pt((i / 8) * 6.283, r * 1.26), 0.022, 0.018, F.varnish, 7);
  return { name: 'wheel', mesh: w, pivot: new Vector3(...at) };
};

export const outboard = (at: P3, s: number, color = 0x1a1d20): MovingPart => {
  const m = new MeshBuilder();
  const c: Finish = { color, rough: 0.22 };
  m.rounded(0.42 * s, 0.5 * s, 0.62 * s, 0.12 * s, { y: 0.78 * s, z: 0.18 * s }, c);
  m.rounded(0.36 * s, 0.16 * s, 0.54 * s, 0.05 * s, { y: 0.48 * s, z: 0.18 * s }, { color: 0x8b9095, rough: 0.35 });
  m.box(0.425 * s, 0.045 * s, 0.4 * s, { y: 0.82 * s, z: 0.18 * s }, { color: 0xd9dcde, rough: 0.3 });
  m.box(0.13 * s, 0.95 * s, 0.28 * s, { y: 0, z: 0.14 * s }, c);
  m.box(0.22 * s, 0.02 * s, 0.42 * s, { y: -0.42 * s, z: 0.22 * s }, c);
  m.rod([0, -0.62 * s, -0.08 * s], [0, -0.62 * s, 0.34 * s], 0.075 * s, 0.06 * s, c, 10);
  m.prism([[-0.02 * s, 0], [0.18 * s, 0], [0.1 * s, -0.24 * s], [0.02 * s, -0.24 * s]], -0.012 * s, 0.012 * s, { y: -0.66 * s, z: 0.1 * s, ry: -Math.PI / 2 }, c);
  m.box(0.16 * s, 0.36 * s, 0.16 * s, { y: 0.32 * s, z: -0.1 * s }, F.alu);
  for (let i = 0; i < 3; i++) { const a = (i / 3) * 6.283; m.box(0.09 * s, 0.17 * s, 0.015 * s, { x: Math.sin(a) * 0.1 * s, y: -0.62 * s + Math.cos(a) * 0.1 * s, z: 0.37 * s, rz: -a, ry: 0.5 }, F.steel); }
  return { name: 'outboard', mesh: m, pivot: new Vector3(...at) };
};
export const propeller = (at: P3, r: number, blades = 3): MovingPart => {
  const m = new MeshBuilder();
  m.rod([0, 0, -r * 0.35], [0, 0, r * 0.4], r * 0.2, r * 0.08, F.bronze, 10);
  for (let i = 0; i < blades; i++) { const a = (i / blades) * 6.283; m.box(r * 0.5, r * 0.8, r * 0.05, { x: Math.sin(a) * r * 0.5, y: Math.cos(a) * r * 0.5, rz: -a, ry: 0.6 }, F.bronze); }
  return { name: 'prop', mesh: m, pivot: new Vector3(...at) };
};
export const foilPart = (name: PartName, pts: readonly (readonly [number, number])[], thick: number, at: P3, f: Finish, extra?: (m: MeshBuilder) => void): MovingPart => {
  const m = new MeshBuilder();
  m.prism(pts.map(([z, y]) => [z, y] as const), -thick / 2, thick / 2, { ry: -Math.PI / 2 }, f);
  extra?.(m);
  return { name, mesh: m, pivot: new Vector3(...at) };
};

export interface RigOptions { z: number; foot: number; top: number; r: number; spreaders?: number[]; spread?: number; chain: P3; fore?: P3; foreAt?: number; aft?: P3; f?: Finish; wire?: number }
/** Mast with spreaders, shrouds and stays. */
export const mastRig = (b: MeshBuilder, o: RigOptions): void => {
  const w = o.wire ?? 0.009;
  b.rod([0, o.foot, o.z], [0, o.top, o.z + (o.top - o.foot) * 0.02], o.r, o.r * 0.72, o.f ?? F.alu, 12);
  const zAt = (y: number): number => o.z + (y - o.foot) * 0.02;
  const hound = o.foreAt ?? o.top;
  for (const m of [-1, 1]) {
    let prev: P3 = [m * o.chain[0], o.chain[1], o.chain[2]];
    for (const k of o.spreaders ?? []) {
      const y = lerp(o.foot, o.top, k), tip: P3 = [m * (o.spread ?? 0.9) * (1 - k * 0.25), y + 0.05, zAt(y) + 0.22];
      b.rod([0, y, zAt(y)], tip, 0.03, 0.018, o.f ?? F.alu, 6);
      b.rod(prev, tip, w, w, F.wire, 4);
      b.rod(prev, [0, y - 0.1, zAt(y)], w * 0.8, w * 0.8, F.wire, 4);
      prev = tip;
    }
    b.rod(prev, [0, hound, zAt(hound)], w, w, F.wire, 4);
  }
  if (o.fore) b.rod(o.fore, [0, hound, zAt(hound) - 0.05], w * 1.2, w * 1.2, F.wire, 5);
  if (o.aft) b.rod(o.aft, [0, o.top, zAt(o.top)], w, w, F.wire, 4);
  b.sphere(0.06, { y: o.top + 0.1, z: zAt(o.top) }, { color: 0xffffff, glow: 2.4, rough: 0.3 });
};
export const boomPart = (i: number, at: P3, len: number, r: number, f: Finish = F.alu, extra?: (m: MeshBuilder) => void): MovingPart => {
  const m = new MeshBuilder();
  m.rod([0, 0, 0.06], [0, len * 0.03, len + 0.15], r, r * 0.85, f, 10);
  extra?.(m);
  return { name: `boom${i}`, mesh: m, pivot: new Vector3(...at) };
};

/** Superstructure from a side profile, with a rounded roof. */
export const cabin = (b: MeshBuilder, pts: readonly { z: number; w: number; y0: number; y1: number }[], f: Finish, o: { crown?: number; tuck?: number; off?: number } = {}): void => {
  const { crown = 0.08, tuck = 0.86, off = 0 } = o;
  const at = (u: number): { z: number; w: number; y0: number; y1: number } => {
    const k = u * (pts.length - 1), i = Math.min(pts.length - 2, Math.floor(k)), t = k - i, a = pts[i]!, c = pts[i + 1]!;
    return { z: lerp(a.z, c.z, t), w: lerp(a.w, c.w, t), y0: lerp(a.y0, c.y0, t), y1: lerp(a.y1, c.y1, t) };
  };
  b.surface((pts.length - 1) * 5, 20, (u, v) => {
    const q = at(u), s = v * 2 - 1, a = Math.abs(s);
    const roof = Math.min(1, a / 0.55), side = Math.max(0, (a - 0.55) / 0.45);
    const x = lerp(q.w * tuck * Math.sin(roof * Math.PI * 0.5 * 0.98), q.w, side);
    const y = side > 0 ? lerp(q.y1 - crown * 0.55, q.y0, side) : q.y1 + crown * (1 - roof * roof) - crown * 0.55 * Math.pow(roof, 6);
    return [off + Math.sign(s) * x, y, q.z];
  }, f, [Math.abs(pts[pts.length - 1]!.z - pts[0]!.z), pts[0]!.w * 2]);
  for (const q of [pts[0]!, pts[pts.length - 1]!]) if (q.y1 - q.y0 > 0.05) b.surface(8, 2, (u, v) => [off + (u * 2 - 1) * lerp(q.w, q.w * tuck, v), lerp(q.y0, q.y1 - crown * 0.3 * Math.abs(u * 2 - 1), v), q.z], f, [q.w * 2, q.y1 - q.y0]);
};

export const windscreen = (b: MeshBuilder, z: number, y0: number, h: number, w: number, sweep: number, lean: number): void => {
  const p = (u: number, v: number): P3 => { const a = (u * 2 - 1); return [a * w * (1 - v * 0.08), y0 + v * h, z + Math.pow(Math.abs(a), 2.6) * sweep + v * lean]; };
  b.surface(16, 2, p, F.glass, [w * 2, h]);
  b.tube(Array.from({ length: 13 }, (_, i) => p(i / 12, 1)), 0.016, F.steel, 6);
  for (const u of [0, 0.3, 0.7, 1]) b.rod(p(u, 0), p(u, 1), 0.013, 0.013, F.steel, 5);
};
export const seat = (b: MeshBuilder, x: number, y: number, z: number, w: number, f: Finish = F.cushion): void => {
  b.rounded(w, 0.14, 0.5, 0.05, { x, y: y + 0.42, z }, f).rounded(w, 0.55, 0.12, 0.05, { x, y: y + 0.72, z: z + 0.24, rx: 0.12 }, f).box(w * 0.7, 0.36, 0.36, { x, y: y + 0.18, z }, F.gelMatte);
};
export const navLights = (b: MeshBuilder, x: number, y: number, z: number, stern: P3): void => {
  b.sphere(0.045, { x: -x, y, z }, { color: 0xff2a1a, glow: 3, rough: 0.3 }).sphere(0.045, { x, y, z }, { color: 0x18ff70, glow: 3, rough: 0.3 }).sphere(0.04, { x: stern[0], y: stern[1], z: stern[2] }, { color: 0xffffff, glow: 3, rough: 0.3 });
};

export const thrusterTunnel = (b: MeshBuilder, h: HullLines, th: { t: number; radius: number }, off = 0): void => {
  const y = -h.draft * 0.55, s = wl(h, th.t, y), [x, , z] = hullPoint(h, th.t, s), r = th.radius;
  for (const m of [-1, 1]) {
    b.rod([off + m * (x - r * 0.6), y, z], [off + m * (x + 0.012), y, z], r * 1.12, r * 1.12, F.alu, 18).rod([off + m * (x - r * 0.5), y, z], [off + m * (x + 0.016), y, z], r * 0.96, r * 0.96, { color: 0x07090b, rough: 0.9 }, 18);
    for (let i = 0; i < 4; i++) { const a = (i / 4) * Math.PI; b.rod([off + m * (x + 0.02), y + Math.cos(a) * r * 0.9, z + Math.sin(a) * r * 0.9], [off + m * (x + 0.02), y - Math.cos(a) * r * 0.9, z - Math.sin(a) * r * 0.9], r * 0.11, r * 0.11, F.bronze, 5); }
  }
};

/** Well with benches and coamings. */
export const cockpit = (b: MeshBuilder, z0: number, z1: number, w: number, sole: number, top: number, f: Finish, floor: Finish): void => {
  const L = z1 - z0, z = (z0 + z1) / 2;
  b.box(w * 2, 0.04, L, { y: sole, z }, floor);
  for (const m of [-1, 1]) {
    b.box(0.03, top - sole, L, { x: m * w, y: (top + sole) / 2, z }, f);
    b.box(0.46, 0.05, L * 0.72, { x: m * (w - 0.24), y: sole + 0.42, z: z - L * 0.12 }, floor).box(0.03, 0.42, L * 0.72, { x: m * (w - 0.47), y: sole + 0.21, z: z - L * 0.12 }, f);
    b.rounded(0.12, 0.2, L * 0.86, 0.05, { x: m * (w + 0.08), y: top + 0.08, z: z - L * 0.05 }, f);
  }
  b.box(w * 2, top - sole, 0.03, { y: (top + sole) / 2, z: z0 }, f);
};
