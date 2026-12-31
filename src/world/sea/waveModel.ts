import { TAU, clamp, lerp, smoothstep } from '@/core/math';
import { COMPONENTS, FEELERS, SWELL_COUNT, WAVE_COUNT } from './components';

const G = 9.81;
/** How far from land the breakers can reach, m. */
export const SURF = 110;
/** Usual slope of the bed over the last metres to land. */
const BEACH = 0.08;
/** The way in to land counted in waves: the shallower, the closer together, as the root of (g x depth) gives over an evenly rising bed. */
// A breaker is a bore that keeps some three metres a second until it runs up the land, hence the twelve.
export const surfPath = (shore: number): number => (shore > 0 ? Math.sqrt(shore + 12) - Math.sqrt(12) : shore / (2 * Math.sqrt(12)));

/** What decides how the sea behaves at one spot. */
export interface SeaSite {
  /** Height of the bed, m; negative under water. */
  bed: number;
  /** How open the spot is to the swell, 0..1. */
  swell: number;
  /** Room for the wind to raise waves, logarithmic, 0..1. */
  fetch: number;
  /** Distance to the waterline, m; negative on land. */
  shore: number;
}
export type SiteSampler = (x: number, z: number, out: SeaSite) => void;
/** How far the phase of each of the long waves is from that in deep water, and the slope of that: [d, dx, dz] for one after the other. */
export type BendSampler = (x: number, z: number, out: Float32Array) => void;
export interface SeaSample { height: number; nx: number; ny: number; nz: number }

/**
 * Shoaling. `x` is wave number times depth. The bed holds the wave back and its energy must fit into a shorter one: at first
 * it gets a little lower, then ever higher, until it breaks. Fitted to linear theory, Ks = 1 / sqrt(2n tanh kd), within four per cent.
 */
export const shoaling = (x: number): number => (x > 3.4 ? 1 : 0.707 * Math.pow(Math.max(x, 0.04), -0.25) * (1 + 0.27 * x));
/** Shortest peak period a sea of this height can have. The limit is Hs/L = 1/15 up to 8 seconds and 1/25 from 15 seconds on (DNV-RP-C205). */
export const steepestPeriod = (hs: number): number => {
  let T = 8;
  for (let i = 0; i < 6; i++) T = Math.sqrt((hs * TAU) / (G * lerp(1 / 15, 1 / 25, clamp((T - 8) / 7))));
  return T;
};
/** Share of the wave of double the frequency: sharp crests and flat troughs where it gets shallow. */
export const peaking = (x: number, steep: number): number => Math.min(0.28, (0.25 * steep) / Math.max(0.02, x * x * x));

/** What the waves at a spot come to, worked out once for each of them. */
const M = WAVE_COUNT, A = new Float64Array(M), TX = new Float64Array(M), TZ = new Float64Array(M), TH = new Float64Array(M), GX = new Float64Array(M), GZ = new Float64Array(M), PK = new Float64Array(M);

/**
 * Spectrum of Gerstner waves with deep-water dispersion (w^2 = gk). The wind sea follows the JONSWAP shape (Hasselmann et al. 1973),
 * limited by the fully grown sea (Pierson and Moskowitz 1964); the swell comes in from the open sea. Over a shallow bed the waves rise, sharpen
 * and break. `waves.glsl.ts` holds the same formulas, so things float on the sea you see. Ported from the boat simulator.
 */
export class WaveModel {
  /** Per wave: direction x, z, wave number, steepness. */
  readonly a = new Float32Array(WAVE_COUNT * 4);
  /** Per wave: amplitude, phase with time baked in, fetch needed (-1 = swell), angular frequency. */
  readonly b = new Float32Array(WAVE_COUNT * 4);
  private readonly phase = Float64Array.from(COMPONENTS, (c) => c.phase);
  private readonly bent = new Float32Array(FEELERS * 3);
  /** Significant wave heights on open sea, m: up to twenty metres long, and longer. */
  windHs = 0;
  swellHs = 0;
  shorePhase = 0;
  /** Phase for each unit of `surfPath`: 2w / sqrt(g x slope). */
  surf = 1;
  private windDir = 0;
  private swellDir = 0;
  private readonly site: SeaSite = { bed: -50, swell: 1, fetch: 1, shore: 200 };

  constructor(private readonly sample: SiteSampler, private readonly bend: BendSampler | null = null) {}

  /**
   * @param windTo, swellTo the way the waves run, atan2(x, z).
   * @param ax, az where somebody is looking: when the direction turns the sea stays put there.
   */
  update(dt: number, wind: number, windTo: number, swellHs: number, swellTo: number, ax: number, az: number): void {
    const u = Math.max(wind, 0.4), fetch = 80000;
    // The fetch sets the limit in a fresh wind. In a light one the sea is full grown long before, and then the waves are low, short and slow.
    const grown = Math.min(0.0016 * Math.sqrt(fetch / G) * u, 0.0246 * u * u);
    // A young storm builds height faster than length, so the sea is as steep as it can be.
    const mature = Math.max(22 * Math.cbrt((G * G) / (u * fetch)), (0.86 * G) / u), wp = lerp(mature, Math.max(mature, TAU / steepestPeriod(grown)), smoothstep(10, 19, u));
    // High swell is long too.
    const peakLength = 62 + 34 * swellHs, sea: number[] = [], swell: number[] = [];
    let seaE = 0, swellE = 0;
    for (let i = 0; i < WAVE_COUNT; i++) {
      const { k } = COMPONENTS[i]!, w = Math.sqrt(G * k), sigma = w <= wp ? 0.07 : 0.09;
      const peak = Math.pow(3.3, Math.exp(-((w - wp) ** 2) / (2 * sigma * sigma * wp * wp)));
      // Geometrically even bands: energy = S(w) dw, with dw proportional to w.
      const s = Math.pow(w, -5) * Math.exp(-1.25 * Math.pow(wp / w, 4)) * peak * w, d = i < SWELL_COUNT ? Math.exp(-((Math.log(TAU / k / peakLength) / 0.5) ** 2) * 2) : 0;
      sea.push(s); swell.push(d); seaE += s; swellE += d;
    }
    let long = 0, short = 0;
    for (let i = 0; i < WAVE_COUNT; i++) {
      const o = COMPONENTS[i]!, isSwell = i < SWELL_COUNT, was = (isSwell ? this.swellDir : this.windDir) + o.dir, dir = (isSwell ? swellTo : windTo) + o.dir, w = Math.sqrt(G * o.k), j = i * 4;
      // Amplitude^2 = 2 x energy, and Hs = 4 sqrt(energy). A storm sea is so long that much of it falls among the swell.
      const amp = Math.sqrt(2 * ((sea[i]! / seaE) * (grown / 4) ** 2 + (swell[i]! / swellE) * (swellHs / 4) ** 2)), am = clamp(amp * o.k, 0, 0.32) / o.k;
      if (was !== dir) this.phase[i]! += o.k * ((Math.sin(was) - Math.sin(dir)) * ax + (Math.cos(was) - Math.cos(dir)) * az);
      this.phase[i] = (this.phase[i]! - w * dt) % TAU;
      if (isSwell) long += (am * am) / 2; else short += (am * am) / 2;
      this.a.set([Math.sin(dir), Math.cos(dir), o.k, isSwell ? 0.85 : 0.9], j);
      this.b.set([am, this.phase[i]!, isSwell ? -1 : clamp(Math.log2(((TAU / o.k) * 8) / 40) / 7), w], j);
    }
    this.swellHs = 4 * Math.sqrt(long);
    this.windHs = 4 * Math.sqrt(short);
    this.windDir = windTo; this.swellDir = swellTo;
    const pace = lerp(1.05, 0.72, clamp(this.swellHs / 4));
    this.shorePhase = (this.shorePhase + dt * pace) % (TAU * 1000);
    this.surf = (2 * pace) / Math.sqrt(G * BEACH);
  }

  private shoreWave(x: number, z: number, s: SeaSite): number {
    if (s.shore > SURF) return 0;
    // Swell rises before it breaks, a low one the most: about 1.35 H^0.8, after Komar and Gaughan (1972).
    const high = Math.min(7, 1.35 * Math.pow(s.swell * this.swellHs, 0.8) + s.fetch * s.fetch * this.windHs * 0.75);
    const c = 0.5 + 0.5 * Math.sin(this.surf * surfPath(s.shore) + this.shorePhase + Math.sin(x * 0.021 + z * 0.013) * 1.7 + Math.sin(z * 0.047 - x * 0.031) * 0.8);
    // A high sea breaks further out. It flattens at the waterline; the sheet that runs up the beach belongs to the terrain.
    return (c * c * c * 1.25 - 0.22) * high * (s.shore > 0 ? (1 - smoothstep(16, Math.min(SURF, 70 + high * 12), s.shore)) * lerp(0.25, 1, smoothstep(0, 5, s.shore)) : 0.25 * Math.exp(s.shore));
  }

  /** The surface over a fixed spot, found by undoing the sideways motion of the waves. */
  at(x: number, z: number, out: SeaSample, iterations = 2): SeaSample {
    const s = this.site, { a, b, bent } = this;
    this.sample(x, z, s);
    const depth = Math.max(0, -s.bed);
    if (this.bend) this.bend(x, z, bent);
    // Single waves break at 0.78 of the depth (McCowan), and then the significant height is some 0.6 of it.
    const limit = Math.min(1, (0.6 * depth) / Math.max(0.05, Math.hypot(s.swell * this.swellHs, s.fetch * this.windHs)));
    let n = 0;
    // What does not change from one round to the next is worked out once.
    for (let i = 0, j = 0; i < M; i++, j += 4) {
      const k = a[j + 2]!, need = b[j + 2]!, long = i < FEELERS;
      let g = limit;
      if (need < 0) g *= s.swell * shoaling(depth * k);
      else {
        const open = smoothstep(need - 0.28, need + 0.16, s.fetch);
        if (open <= 0) continue;
        g *= open * (long ? shoaling(depth * k) : clamp(depth * k * 1.1 + 0.06));
      }
      const am = b[j]! * g;
      if (am < 0.0015) continue;
      const kx = a[j]!, kz = a[j + 1]!, ex = long ? bent[i * 3 + 1]! : 0, ez = long ? bent[i * 3 + 2]! : 0;
      A[n] = am; TX[n] = k * kx + ex; TZ[n] = k * kz + ez; GX[n] = a[j + 3]! * am * kx; GZ[n] = a[j + 3]! * am * kz;
      TH[n] = b[j + 1]! + (long ? bent[i * 3]! - ex * x - ez * z : 0); PK[n] = long ? peaking(depth * k, am * k) : 0;
      n++;
    }
    let px = x, pz = z;
    for (let it = 0; it < iterations; it++) {
      let dx = 0, dz = 0;
      for (let i = 0; i < n; i++) { const sn = Math.sin(TX[i]! * px + TZ[i]! * pz + TH[i]!); dx -= GX[i]! * sn; dz -= GZ[i]! * sn; }
      px = x - dx; pz = z - dz;
    }
    let h = 0, sx = 0, sz = 0;
    for (let i = 0; i < n; i++) {
      const th = TX[i]! * px + TZ[i]! * pz + TH[i]!, c = Math.cos(th), pk = PK[i]!, d = A[i]! * Math.sin(th) * (1 + 4 * pk * c);
      h += A[i]! * (c + pk * (2 * c * c - 1)); sx -= TX[i]! * d; sz -= TZ[i]! * d;
    }
    const l = Math.hypot(sx, 1, sz);
    out.height = h + this.shoreWave(x, z, s);
    out.nx = -sx / l; out.ny = 1 / l; out.nz = -sz / l;
    return out;
  }
}
