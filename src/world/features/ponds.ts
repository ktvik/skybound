import { TAU, lerp, smoothstep } from '@/core/math';
import { range, type Rng } from '@/core/random';
import type { LineIndex } from './polyline';
import type { Ground } from './surveyGrid';

/** Small lake with an irregular shore. */
export class Pond {
  private readonly a: number;
  private readonly b: number;
  private readonly c: number;
  constructor(readonly x: number, readonly z: number, readonly y: number, readonly r: number, rng: Rng) {
    this.a = rng() * TAU; this.b = rng() * TAU; this.c = rng() * TAU;
  }

  radius(angle: number): number {
    return this.r * (1 + 0.24 * Math.sin(2 * angle + this.a) + 0.13 * Math.sin(3 * angle + this.b) + 0.06 * Math.sin(5 * angle + this.c));
  }

  /** Metres to the shore; negative on the water. */
  distance(x: number, z: number): number {
    const dx = x - this.x, dz = z - this.z;
    const d = Math.hypot(dx, dz);
    return d > this.r * 1.5 + 90 ? Infinity : d - this.radius(Math.atan2(dz, dx));
  }

  /** Dig the basin and ease its banks into the surrounding land. */
  shape(sd: number, h: number): number {
    if (sd < 0) return this.y - Math.min(3.2, 0.15 - sd * 0.16);
    return lerp(this.y + 0.25 + sd * 0.05, h, smoothstep(0, 75, sd));
  }
}

/** Ponds settle in level hollows, away from rivers and the launch. */
export function planPonds(ground: Ground, rng: Rng, amount: number, rivers: LineIndex): Pond[] {
  const want = Math.round(amount * 9);
  const sites: { x: number; z: number; r: number; score: number }[] = [];
  for (let i = 0; i < 500 && want; i++) {
    const x = range(rng, -5200, 5200), z = range(rng, -5200, 5200), r = 28 + rng() * rng() * 110;
    const h = ground.height(x, z);
    if (h < 5) continue;
    let rough = 0, hollow = 0, keep = 0;
    for (let a = 0; a < 6; a++) {
      const c = Math.cos((a / 6) * TAU), s = Math.sin((a / 6) * TAU);
      rough = Math.max(rough, Math.abs(ground.height(x + c * r * 1.2, z + s * r * 1.2) - h));
      hollow += ground.height(x + c * (r + 160), z + s * (r + 160)) - h;
      keep = Math.max(keep, ground.reserved(x + c * r * 1.5, z + s * r * 1.5));
    }
    if (rough > 2 + r * 0.075 || keep > 0) continue;
    if (rivers.query(x, z) < Infinity && rivers.hit.d < r * 1.4 + 40) continue;
    sites.push({ x, z, r, score: rough * 3 - hollow / 6 });
  }
  sites.sort((a, b) => a.score - b.score);
  const out: Pond[] = [];
  for (const s of sites) {
    if (out.length >= want) break;
    if (out.some((p) => Math.hypot(p.x - s.x, p.z - s.z) < p.r + s.r + 500)) continue;
    let y = ground.height(s.x, s.z);
    for (let a = 0; a < 8; a++) y = Math.min(y, ground.height(s.x + Math.cos(a * 0.785) * s.r, s.z + Math.sin(a * 0.785) * s.r) + 0.6);
    out.push(new Pond(s.x, s.z, y - 0.4, s.r, rng));
  }
  return out;
}
