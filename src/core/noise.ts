import { clamp, TAU } from './math';
import { mulberry32 } from './random';

/** Seeded 2D gradient noise plus the fractal variants used by the landscapes. */
export class Noise2D {
  private readonly perm = new Uint8Array(512);
  private readonly gx = new Float32Array(256);
  private readonly gy = new Float32Array(256);

  constructor(seed: number) {
    const rng = mulberry32(seed);
    const p = Array.from({ length: 256 }, (_, i) => i);
    for (let i = 255; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [p[i], p[j]] = [p[j]!, p[i]!];
    }
    for (let i = 0; i < 512; i++) this.perm[i] = p[i & 255]!;
    for (let i = 0; i < 256; i++) {
      const a = rng() * TAU;
      this.gx[i] = Math.cos(a);
      this.gy[i] = Math.sin(a);
    }
  }

  /** Roughly -1..1. */
  get(x: number, y: number): number {
    const xf = Math.floor(x);
    const yf = Math.floor(y);
    const X = xf & 255;
    const Y = yf & 255;
    const u = x - xf;
    const v = y - yf;
    const { perm, gx, gy } = this;
    const a = perm[X]! + Y;
    const b = perm[X + 1]! + Y;
    const g00 = perm[a]!, g01 = perm[a + 1]!, g10 = perm[b]!, g11 = perm[b + 1]!;
    const n00 = gx[g00]! * u + gy[g00]! * v;
    const n10 = gx[g10]! * (u - 1) + gy[g10]! * v;
    const n01 = gx[g01]! * u + gy[g01]! * (v - 1);
    const n11 = gx[g11]! * (u - 1) + gy[g11]! * (v - 1);
    const su = u * u * u * (u * (u * 6 - 15) + 10);
    const sv = v * v * v * (v * (v * 6 - 15) + 10);
    const x0 = n00 + su * (n10 - n00);
    const x1 = n01 + su * (n11 - n01);
    return (x0 + sv * (x1 - x0)) * 1.5;
  }

  /** Fractal sum; soft rolling shapes. Roughly -1..1. */
  fbm(x: number, y: number, octaves: number, gain = 0.5, lacunarity = 2.03): number {
    let sum = 0, amp = 1, norm = 0;
    for (let i = 0; i < octaves; i++) {
      sum += amp * this.get(x, y);
      norm += amp;
      amp *= gain;
      // Rotate every octave to hide the lattice.
      const nx = (x * 0.8 - y * 0.6) * lacunarity + 17.3;
      y = (x * 0.6 + y * 0.8) * lacunarity - 9.1;
      x = nx;
    }
    return sum / norm;
  }

  /** Ridged multifractal; sharp crests and eroded-looking valleys. 0..1. */
  ridged(x: number, y: number, octaves: number, gain = 0.5, sharpness = 2): number {
    let sum = 0, amp = 0.5, weight = 1, norm = 0;
    for (let i = 0; i < octaves; i++) {
      let n = 1 - Math.abs(this.get(x, y));
      n = Math.pow(n, sharpness) * weight;
      weight = clamp(n * 1.6);
      sum += n * amp;
      norm += amp;
      amp *= gain;
      const nx = (x * 0.8 - y * 0.6) * 2.07 + 31.7;
      y = (x * 0.6 + y * 0.8) * 2.07 + 11.9;
      x = nx;
    }
    return sum / norm;
  }
}
