import type { Finish, MeshBuilder } from '../../kit/meshBuilder';

/** Half the cross-section: from the skirt up the side to the middle of the roof, [x, y]. */
export type Section = readonly (readonly [number, number])[];

/** How the body closes in front: over `length` metres it narrows and the roof comes down, and ends in a face of its own. */
export interface Nose {
  length: number;
  /** Share of the width and of the height above the chin that is gone at the tip. */
  narrow: number;
  drop: number;
  /** Above 1 the change comes late: a blunt front. */
  curve: number;
  /** Height the roof line falls towards, m. */
  chin: number;
}
export interface Shape { length: number; section: Section; front?: Nose; back?: Nose }

/** A band of the section, from one height to another, in its own colour. The last one takes in the roof. */
export interface Band { to: number; finish: Finish }

export const BLACK: Finish = { color: 0x0c0f12, rough: 0.12 }, RUBBER: Finish = { color: 0x16181a, rough: 0.9 }, UNDER: Finish = { color: 0x24272a, rough: 0.85 }, ROOF: Finish = { color: 0x8b9194, rough: 0.55, metal: 0.3 };
const LAMP: Finish = { color: 0xfff3d8, rough: 0.2, glow: 0.8 }, TAIL: Finish = { color: 0x9c1512, rough: 0.25 };

/** Half width of the side at a height. */
export function widthAt(section: Section, y: number): number {
  for (let i = 1; i < section.length; i++) { const a = section[i - 1]!, b = section[i]!; if (y <= b[1]) return a[0] + (b[0] - a[0]) * Math.max(0, (y - a[1]) / (b[1] - a[1] || 1)); }
  return section.at(-1)![0];
}
/** Height of the roof at a distance from the middle. */
export function roofAt(section: Section, x: number): number {
  for (let i = section.length - 1; i > 0; i--) { const a = section[i]!, b = section[i - 1]!; if (Math.abs(x) <= b[0]) return a[1] + (b[1] - a[1]) * ((Math.abs(x) - a[0]) / (b[0] - a[0] || 1)); }
  return section[0]![1];
}

/** Skin of a rail vehicle: everything is given on the plain body and follows it round the nose. */
export class Body {
  private readonly top: number;
  constructor(private readonly b: MeshBuilder, readonly shape: Shape) { this.top = shape.section.at(-1)![1]; }

  /** Where a point of the straight body ends up, `out` metres outside the skin. */
  at(x: number, y: number, z: number): [number, number, number] {
    const { length, front, back } = this.shape, half = length / 2;
    for (const [n, t] of [[front, front && (-half + front.length - z) / front.length], [back, back && (z - half + back.length) / back.length]] as const) {
      if (!n || !t || t <= 0) continue;
      const k = Math.min(1, t) ** n.curve, fall = y > n.chin ? 1 - n.drop * k : 1;
      return [x * (1 - n.narrow * Math.min(1, t) ** (n.curve * 1.5)), y > n.chin ? n.chin + (y - n.chin) * fall : y, z];
    }
    return [x, y, z];
  }

  /** Stations along the body: close together where it curves. */
  private cuts(z0: number, z1: number): number[] {
    const { length, front, back } = this.shape, half = length / 2, out = [z0];
    const add = (from: number, to: number, n: number): void => { for (let i = 0; i <= n; i++) { const z = from + ((to - from) * i) / n; if (z > z0 + 1e-3 && z < z1 - 1e-3) out.push(z); } };
    if (front) add(-half, -half + front.length, 9);
    if (back) add(half - back.length, half, 9);
    return [...out, z1].sort((a, b) => a - b);
  }

  /** Sides and roof in bands of colour, and flat ends. */
  hull(bands: readonly Band[]): this {
    const { section, length } = this.shape, z = this.cuts(-length / 2, length / 2);
    let from = section[0]![1];
    for (const band of bands) {
      const to = Math.min(band.to, this.top), line: [number, number][] = [[widthAt(section, from), from]];
      for (const p of section) if (p[1] > from + 1e-3 && p[1] < to - 1e-3) line.push([p[0], p[1]]);
      line.push(to >= this.top ? [0, this.top] : [widthAt(section, to), to]);
      for (const m of [-1, 1]) this.b.surface(line.length - 1, z.length - 1, (u, v) => { const p = line[Math.round(u * (line.length - 1))]!; return this.at(m * p[0], p[1], z[Math.round(v * (z.length - 1))]!); }, band.finish);
      for (const end of [-1, 1]) {
        // The ends: a strip from side to side for each piece of the band.
        this.b.surface(1, line.length - 1, (u, v) => { const p = line[Math.round(v * (line.length - 1))]!; return this.at((u * 2 - 1) * p[0], p[1], (end * length) / 2); }, band.finish);
      }
      from = to;
    }
    return this;
  }

  /** A panel on both sides, flush with the skin: glass, doors, lettering. `slant` moves the top along, m. */
  panel(z0: number, z1: number, y0: number, y1: number, f: Finish, out = 0.012, slant = 0, sides: readonly number[] = [-1, 1]): this {
    const { section } = this.shape, z = this.cuts(z0, z1), rows = [y0, ...section.map((p) => p[1]).filter((y) => y > y0 + 0.02 && y < y1 - 0.02), y1];
    for (const m of sides) this.b.surface(rows.length - 1, z.length - 1, (u, v) => {
      const y = rows[Math.round(u * (rows.length - 1))]!;
      return this.at(m * (widthAt(section, y) + out), y, z[Math.round(v * (z.length - 1))]! + slant * ((y - y0) / (y1 - y0)));
    }, f);
    return this;
  }
  /** Windows in a row with posts between them. */
  windows(z0: number, z1: number, n: number, y0: number, y1: number, post = 0.22, f: Finish = BLACK): this {
    const w = (z1 - z0) / n;
    for (let i = 0; i < n; i++) this.panel(z0 + i * w + post / 2, z0 + (i + 1) * w - post / 2, y0, y1, f, 0.03);
    return this;
  }
  /** Double door with a dark joint and glass in the leaves. */
  door(z: number, w: number, y0: number, y1: number, f: Finish): this {
    this.panel(z - w / 2 - 0.05, z + w / 2 + 0.05, y0 - 0.04, y1 + 0.05, RUBBER, 0.014).panel(z - w / 2, z - 0.015, y0, y1, f, 0.03).panel(z + 0.015, z + w / 2, y0, y1, f, 0.03);
    for (const m of w > 1.1 ? [-1, 1] : [0]) this.panel(z + (m * w) / 4 - Math.min(0.2, w * 0.18), z + (m * w) / 4 + Math.min(0.2, w * 0.18), y0 + 0.85, y1 - 0.14, BLACK, 0.05);
    return this;
  }
  /** Windscreen over the roof line of a nose: from `t0` to `t1` of its length, `half` metres to each side. */
  screen(t0: number, t1: number, half: number, f: Finish = BLACK, end: 1 | -1 = -1, out = 0.02): this {
    const { length, section, front, back } = this.shape, n = end < 0 ? front! : back!;
    this.b.surface(8, 8, (u, v) => {
      const x = (u * 2 - 1) * half, z = end * (length / 2 - n.length * (1 - (t0 + (t1 - t0) * v))), p = this.at(x, roofAt(section, x), z);
      return [p[0], p[1] + out, p[2] + end * out];
    }, f);
    return this;
  }
  /** Head and tail lights on the face, at a height and a distance from the middle. */
  lights(x: number, y: number, end: 1 | -1 = -1, inset = 0): this {
    for (const m of [-1, 1]) {
      const [px, py, pz] = this.at(m * x, y, end * (this.shape.length / 2 - inset));
      this.b.box(0.26, 0.15, 0.08, { x: px, y: py, z: pz + end * 0.03 }, LAMP).box(0.14, 0.12, 0.07, { x: px * 0.72, y: py, z: pz + end * 0.03 }, TAIL);
    }
    return this;
  }
}

/** Bogie with two axles at a distance from the middle; the wheels stand on the rails. */
export function bogie(b: MeshBuilder, z: number, base = 2.6, r = 0.46): void {
  for (const a of [-base / 2, base / 2]) {
    for (const m of [-1, 1]) b.rod([m * 0.68, r, z + a], [m * 0.82, r, z + a], r, r, { color: 0x5a5e61, rough: 0.35, metal: 0.8 }, 16).box(0.24, 0.3, 0.42, { x: m * 1.02, y: r, z: z + a }, UNDER);
    b.rod([-0.7, r, z + a], [0.7, r, z + a], 0.09, 0.09, UNDER, 6);
  }
  for (const m of [-1, 1]) b.box(0.14, 0.26, base + 0.9, { x: m * 1.04, y: r + 0.22, z }, UNDER).box(0.3, 0.32, 0.5, { x: m * 1.02, y: r + 0.42, z }, RUBBER);
}

/** Boxes with the works between the bogies. */
export function works(b: MeshBuilder, z0: number, z1: number, half: number): void {
  const n = Math.max(1, Math.round((z1 - z0) / 3.1)), w = (z1 - z0) / n;
  for (let i = 0; i < n; i++) b.box(half * 2, 0.55 - (i % 3) * 0.07, w - 0.25, { y: 0.68, z: z0 + (i + 0.5) * w }, UNDER);
}

/** Current collector on the roof at `y`, raised to the wire. */
export function pantograph(b: MeshBuilder, z: number, y: number, wire = 5.5): void {
  const f: Finish = { color: 0x3a3f43, rough: 0.5, metal: 0.6 }, mid = y + (wire - y) * 0.48;
  b.box(1.5, 0.08, 1.7, { y: y + 0.12, z }, f);
  for (const m of [-1, 1]) b.rod([m * 0.5, y + 0.15, z + 0.6], [m * 0.12, mid, z - 0.75], 0.035, 0.03, f, 6).rod([m * 0.12, mid, z - 0.75], [m * 0.4, wire - 0.08, z + 0.2], 0.025, 0.02, f, 6);
  for (const d of [-0.18, 0.18]) b.tube([[-0.95, wire - 0.28, z + 0.2 + d], [-0.7, wire - 0.05, z + 0.2 + d], [0, wire - 0.02, z + 0.2 + d], [0.7, wire - 0.05, z + 0.2 + d], [0.95, wire - 0.28, z + 0.2 + d]], 0.022, f, 5);
}

/** Dark bellows between two cars. */
export const bellows = (b: MeshBuilder, z: number, half: number, top: number): void => { b.box(half * 2, top - 0.75, 0.5, { y: (top + 0.75) / 2, z }, RUBBER); };

/** Boxes of gear along the roof. */
export function roofGear(b: MeshBuilder, spots: readonly (readonly [z: number, length: number, half: number])[], y: number, f: Finish = ROOF): void {
  for (const [z, l, w] of spots) b.rounded(w * 2, 0.34, l, 0.08, { y: y + 0.12, z }, f);
}
