import { type Finish, type MeshBuilder, Pattern } from '../kit/meshBuilder';
import { mulberry32 } from '@/core/random';

type P3 = readonly [x: number, y: number, z: number];
const WHITE: Finish = { color: 0xf0efe9, rough: 0.6 }, POST: Finish = { color: 0x7b6c58, rough: 0.9 }, WIRE: Finish = { color: 0x8b8f92, rough: 0.5, metal: 0.7 }, HEDGE: Finish = { color: 0x35522a, rough: 0.95 };
const ROCK = [0x8a8880, 0x77756e, 0x9a978d, 0x6b6a63];

/** One straight piece between two points on the ground, of each kind the maps know. */
const PIECE: Record<string, (b: MeshBuilder, a: P3, c: P3, seed: number) => void> = {
  /** White pickets on two rails, a metre high. */
  picket(b, a, c) {
    const l = Math.hypot(c[0] - a[0], c[2] - a[2]), ry = Math.atan2(a[2] - c[2], c[0] - a[0]), n = Math.max(1, Math.round(l / 0.17)), at = (t: number, y: number): P3 => [a[0] + (c[0] - a[0]) * t, a[1] + (c[1] - a[1]) * t + y, a[2] + (c[2] - a[2]) * t];
    b.box(0.12, 1.5, 0.12, { x: a[0], y: a[1] + 0.4, z: a[2], ry }, WHITE);
    for (const y of [0.32, 0.8]) b.rod([...at(0, y)], [...at(1, y)], 0.04, 0.04, WHITE, 4);
    for (let i = 0; i < n; i++) { const [x, y, z] = at((i + 0.5) / n, 0.55); b.box(0.085, 0.92, 0.025, { x, y, z, ry }, WHITE); }
  },
  /** Dry stone wall, as the farms of the south-west have them. */
  wall(b, a, c, seed) {
    const l = Math.hypot(c[0] - a[0], c[2] - a[2]), n = Math.max(1, Math.round(l / 0.55)), rng = mulberry32(seed), nx = (c[2] - a[2]) / l, nz = (a[0] - c[0]) / l;
    for (let i = 0; i < n; i++) for (const [side, y, r] of [[-0.24, 0.12, 0.36], [0.24, 0.12, 0.36], [0, 0.55, 0.32]] as const) {
      const t = (i + rng()) / n, o = side + (rng() - 0.5) * 0.12, s = r * (0.8 + rng() * 0.45);
      b.box(s * 1.7, s * 1.3, s * 1.5, { x: a[0] + (c[0] - a[0]) * t + nx * o, y: a[1] + (c[1] - a[1]) * t + y, z: a[2] + (c[2] - a[2]) * t + nz * o, ry: rng() * 3, rx: (rng() - 0.5) * 0.6 }, { color: ROCK[Math.floor(rng() * ROCK.length)]!, rough: 0.95, pattern: Pattern.stone });
    }
  },
  /** Posts and wire netting. */
  fence(b, a, c) {
    b.rod([a[0], a[1] - 0.3, a[2]], [a[0], a[1] + 1.15, a[2]], 0.055, 0.05, POST, 6);
    for (const y of [0.25, 0.6, 1.05]) b.rod([a[0], a[1] + y, a[2]], [c[0], c[1] + y, c[2]], 0.012, 0.012, WIRE, 3);
  },
  hedge(b, a, c) {
    const l = Math.hypot(c[0] - a[0], c[2] - a[2]);
    b.rounded(l + 0.3, 1.9, 1.1, 0.35, { x: (a[0] + c[0]) / 2, y: (a[1] + c[1]) / 2 + 0.8, z: (a[2] + c[2]) / 2, ry: Math.atan2(a[2] - c[2], c[0] - a[0]) }, HEDGE);
  },
};

/** Fence along points on the ground that lie `spacing` apart. A gate is a roofed portal with white leaves, drawn across the opening. */
export function fence(b: MeshBuilder, kind: string, p: readonly P3[], seed = 1): void {
  if (kind === 'gate') { gate(b, p[0]!, p.at(-1)!); return; }
  const piece = PIECE[kind] ?? PIECE.fence!;
  for (let i = 1; i < p.length; i++) piece(b, p[i - 1]!, p[i]!, seed * 97 + i);
  const e = p.at(-1)!;
  if (kind === 'picket') b.box(0.12, 1.5, 0.12, { x: e[0], y: e[1] + 0.4, z: e[2] }, WHITE);
  else if (kind === 'fence') b.rod([e[0], e[1] - 0.3, e[2]], [e[0], e[1] + 1.15, e[2]], 0.055, 0.05, POST, 6);
}
/** How far apart the points of each kind should lie, m. */
export const SPACING: Record<string, number> = { picket: 2.4, wall: 4, fence: 3, hedge: 2, gate: 100 };

function gate(b: MeshBuilder, a: P3, c: P3): void {
  const x = (a[0] + c[0]) / 2, z = (a[2] + c[2]) / 2, y = Math.min(a[1], c[1]), l = Math.hypot(c[0] - a[0], c[2] - a[2]), ry = Math.atan2(a[2] - c[2], c[0] - a[0]), dx = (c[0] - a[0]) / l, dz = (c[2] - a[2]) / l;
  for (const m of [-1, 1]) {
    b.box(0.3, 1.7, 0.3, { x: x + dx * m * (l / 2 - 0.15), y: y + 0.55, z: z + dz * m * (l / 2 - 0.15), ry }, WHITE).box(0.4, 0.08, 0.4, { x: x + dx * m * (l / 2 - 0.15), y: y + 1.44, z: z + dz * m * (l / 2 - 0.15), ry }, WHITE);
    // The leaves stand open, turned in towards the church.
    const n = Math.round((l / 2 - 0.4) / 0.17);
    for (let i = 0; i < n; i++) { const o = 0.2 + i * 0.17, px = x + dx * m * (l / 2 - 0.35), pz = z + dz * m * (l / 2 - 0.35); b.box(0.025, 0.95 + i * 0.012, 0.085, { x: px + dz * o, y: y + 0.62, z: pz - dx * o, ry }, WHITE); }
  }
}
