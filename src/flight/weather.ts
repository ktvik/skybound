import * as THREE from 'three';
import { clamp, damp, smoothstep } from '@/core/math';
import { Noise2D } from '@/core/noise';
import { hash2, mulberry32, range } from '@/core/random';
import { Storms } from '@/weather/storms';
import type { HeightField } from '@/world/heightField';

export interface WeatherSettings {
  /** Metres per second at 40 m above ground. */
  windSpeed: number;
  /** 0..1 */
  thermals: number;
  /** 0..1 */
  turbulence: number;
}

export interface Thermal {
  x: number;
  z: number;
  radius: number;
  /** Core climb, m/s. */
  strength: number;
  /** Size of the cumulus on top, 0..1. */
  cloud: number;
  seed: number;
}

const CELL = 1500;

/** Moving air: wind gradient, slope lift, lee sink, thermals and gusts. */
export class Weather {
  cloudBase = 1500;
  readonly wind = new THREE.Vector3();
  /** Strength of the thermals under the clouds there are, 0..1. */
  warmth = 1;
  /** How soaked a wing out here has become, 0..1. */
  soak = 0;
  readonly storms = new Storms();
  time = 0;
  private readonly noise: Noise2D;
  private readonly cells = new Map<number, Thermal | null>();
  /** How far the wind has turned to the right 1000 m up, rad. Friction holds it back near the ground. */
  private readonly veer: number;
  private readonly from = new THREE.Vector3();
  /** The way the wind blows, unit vector. */
  get heading(): THREE.Vector3 { return this.from; }
  private slopeX = 0;
  private slopeZ = 0;

  /** @param direction radians; 0 blows straight at the launch slope (towards +Z). */
  constructor(readonly settings: WeatherSettings, private readonly seed: number, direction: number, private readonly field: HeightField) {
    this.noise = new Noise2D(seed + 5);
    this.veer = 0.45 + 0.55 * (hash2(3, 9, seed) % 1000) / 1000;
    this.from.set(Math.sin(direction), 0, Math.cos(direction));
    this.wind.copy(this.from).multiplyScalar(settings.windSpeed);
  }

  /** Has the wind blow another way: 0 is towards +Z, counted towards +X. */
  turn(direction: number): void { this.from.set(Math.sin(direction), 0, Math.cos(direction)); }

  /** Take over what the forecast says just now. */
  apply(s: WeatherSettings, base: number): void {
    Object.assign(this.settings, s);
    this.wind.copy(this.from).multiplyScalar(s.windSpeed);
    this.cloudBase = base;
  }

  /** How alive a thermal is, 0..1. Each has its own rhythm: it grows, holds for some minutes, fades and starts over. */
  vigour(t: Thermal): number {
    const phase = (this.time / (420 + (t.seed % 97) * 5) + ((t.seed >>> 4) & 255) / 255) % 1;
    const alive = smoothstep(0, 0.16, phase) * smoothstep(0.86, 0.62, phase), keep = 0.3 + this.settings.thermals * 0.9;
    return alive * smoothstep(0, 0.18, keep - ((t.seed >>> 8) & 255) / 255) * smoothstep(0, 0.35, this.settings.thermals) * this.warmth;
  }

  private thermalAt(i: number, j: number): Thermal | null {
    const key = i * 1e5 + j;
    let t = this.cells.get(key);
    if (t === undefined) {
      const seed = hash2(i, j, this.seed);
      const rng = mulberry32(seed);
      const present = rng() < 0.72;
      const strength = range(rng, 1.6, 4.4);
      t = present
        ? { x: (i + rng()) * CELL, z: (j + rng()) * CELL, radius: range(rng, 110, 210), strength, cloud: clamp((strength - 1.2) / 3), seed }
        : null;
      this.cells.set(key, t);
    }
    return t;
  }

  /** Living thermals, nearest first. @param reach metres to look each way. */
  thermalsNear(x: number, z: number, max: number, reach = 5 * CELL): Thermal[] {
    const r = Math.ceil(reach / CELL);
    const ci = Math.floor(x / CELL), cj = Math.floor(z / CELL);
    const out: Thermal[] = [];
    for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) {
      const t = this.thermalAt(ci + i, cj + j);
      if (t && this.vigour(t) > 0.02) out.push(t);
    }
    return out.sort((a, b) => (a.x - x) ** 2 + (a.z - z) ** 2 - (b.x - x) ** 2 - (b.z - z) ** 2).slice(0, max);
  }

  /** Thermals lean downwind. */
  thermalCentre(t: Thermal, y: number): { x: number; z: number } {
    return { x: t.x + this.wind.x * y * 0.12, z: t.z + this.wind.z * y * 0.12 };
  }

  /** Slope direction changes slowly along a flight path, so refresh once per frame. */
  prepare(p: THREE.Vector3, dt: number): void {
    this.time += dt;
    const e = 45;
    const gx = (this.field.height(p.x + e, p.z) - this.field.height(p.x - e, p.z)) / (2 * e);
    const gz = (this.field.height(p.x, p.z + e) - this.field.height(p.x, p.z - e)) / (2 * e);
    this.slopeX = damp(this.slopeX, gx, 4, dt);
    this.slopeZ = damp(this.slopeZ, gz, 4, dt);
  }

  /** Like `sample`, but for any point: works out the slope there first. */
  probe(p: THREE.Vector3, agl: number, out: THREE.Vector3): THREE.Vector3 {
    const [x, z] = [this.slopeX, this.slopeZ], e = 45;
    this.slopeX = (this.field.height(p.x + e, p.z) - this.field.height(p.x - e, p.z)) / (2 * e);
    this.slopeZ = (this.field.height(p.x, p.z + e) - this.field.height(p.x, p.z - e)) / (2 * e);
    this.sample(p, agl, out);
    this.slopeX = x;
    this.slopeZ = z;
    return out;
  }

  /** Air velocity at a point `agl` metres above ground. */
  sample(p: THREE.Vector3, agl: number, out: THREE.Vector3): THREE.Vector3 {
    const { settings, wind, noise, time } = this;
    const h = Math.max(agl, 0);
    const gradient = 0.42 + 0.58 * smoothstep(0, 45, h) + h / 5000;
    const gust = 1 + settings.turbulence * 0.35 * noise.get(time * 0.23, p.x / 300);
    out.copy(wind).multiplyScalar(gradient * gust);
    // The direction changes with height: that is all a balloonist has to steer by.
    const turn = this.veer * smoothstep(60, 1100, h), tc = Math.cos(turn), ts = Math.sin(turn), ox = out.x;
    out.x = ox * tc - out.z * ts;
    out.z = ox * ts + out.z * tc;
    // Wind forced up (or down) by the slope beneath.
    let lift = wind.x * this.slopeX + wind.z * this.slopeZ;
    const cap = settings.windSpeed * 0.75;
    lift = clamp(lift, -cap * 0.8, cap) * Math.exp(-h / 230) * smoothstep(0, 14, h);
    out.y += lift * 1.05;
    // Thermals: strong core, sinking ring.
    const s = settings.thermals * this.warmth;
    if (s > 0) {
      const ci = Math.floor(p.x / CELL), cj = Math.floor(p.z / CELL);
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
        const t = this.thermalAt(ci + i, cj + j);
        if (!t) continue;
        const c = this.thermalCentre(t, p.y);
        const q = ((p.x - c.x) ** 2 + (p.z - c.z) ** 2) / (t.radius * t.radius);
        if (q > 7) continue;
        out.y += this.vigour(t) * t.strength * s * 1.4 * (1 - q * 0.8) * Math.exp(-q)
          * smoothstep(20, 220, h) * smoothstep(this.cloudBase + 60, this.cloudBase - 160, p.y);
      }
    }
    const rough = this.storms.air(p, h, this.cloudBase, out);
    const k = Math.min(1.4, settings.turbulence + rough) * (0.35 + settings.windSpeed * 0.07 + s * 0.35) * smoothstep(0, 25, h);
    if (k > 0) {
      const u = time * 0.55;
      out.x += noise.fbm(u, p.z / 60, 2) * k;
      out.y += noise.fbm(u + 40, p.x / 60, 2) * k * 1.1;
      out.z += noise.fbm(u + 80, p.y / 60, 2) * k;
    }
    return out;
  }
}
