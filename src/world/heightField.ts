import * as THREE from 'three';
import { clamp, lerp, smoothstep, TAU } from '@/core/math';
import { Noise2D } from '@/core/noise';
import { mulberry32 } from '@/core/random';
import type { Landscape, LandscapeField, Surface } from '@/landscapes';
import { Features, NO_FEATURES } from './features';
import type { Landform, LandformFactory } from '@/launches/types';
import type { PlaceMap } from '@/maps/common/map';
import { survey } from '@/maps/common/survey';

export interface LandingTarget { x: number; z: number; y: number; radius: number }

/** Distance from the origin where the near landscape gives way to the horizon. */
const NEAR_END = 5200;
const HORIZON_START = 9000;

/**
 * The single source of truth for terrain: rendering, trees, wind and physics all
 * query it. Combines a near landscape, two horizon landscapes and a launch landform.
 */
export class HeightField {
  readonly landform: Landform;
  readonly target: LandingTarget;
  readonly features: Features;
  /** Pods of whales that live here. */
  readonly whales: number;
  /** The map, when this is a real place. */
  readonly map: PlaceMap | null;
  private readonly near: LandscapeField;
  private readonly a: LandscapeField;
  private readonly b: LandscapeField;
  private readonly blend: Noise2D;
  private readonly heading: number;
  private readonly sA: Surface = { forest: 0, farm: 0, sand: 0, snowline: 0 };
  /** Region weights of the most recent query: near, horizon A, horizon B. */
  readonly region = new Float32Array(3);

  constructor(near: Landscape, a: Landscape, b: Landscape, seed: number, landform: LandformFactory) {
    const field = (l: Landscape, salt: number): LandscapeField =>
      l.create({ noise: new Noise2D(seed + salt), noiseB: new Noise2D(seed + salt + 1), rng: mulberry32(seed + salt + 2) });
    this.map = near.map ?? null;
    this.near = field(near, 10);
    this.whales = near.whales ?? 0;
    this.a = field(a, 20);
    this.b = field(b, 30);
    this.blend = new Noise2D(seed + 40);
    const rng = mulberry32(seed + 50);
    this.heading = rng() * TAU;
    this.landform = landform({ base: (x, z) => this.near.height(x, z), noise: new Noise2D(seed + 60), rng });
    const at = this.landform.targetAt;
    this.target = at ? { ...at, y: this.height(at.x, at.z), radius: 18 } : this.findTarget(this.landform.targetDistance);
    const probe: Surface = { forest: 0, farm: 0, sand: 0, snowline: 0 };
    this.features = this.map ? new Features({ height: (x, z) => this.untouched(x, z), reserved: (x, z) => this.reserved(x, z) }, new Noise2D(seed + 70), rng, NO_FEATURES, () => 0, () => 0, { ...survey(this.map), map: this.map }) : new Features(
      { height: (x, z) => this.untouched(x, z), reserved: (x, z) => this.reserved(x, z) },
      new Noise2D(seed + 70), rng, near.features ?? NO_FEATURES,
      (x, z, h, slope) => { this.near.surface(x, z, h, slope, probe); return probe.farm; },
      (x, z, h, slope) => { this.near.surface(x, z, h, slope, probe); return probe.forest; },
    );
  }

  private weights(x: number, z: number): void {
    const r = Math.hypot(x, z);
    if (this.map || r < NEAR_END - 1100) {
      this.region[0] = 1; this.region[1] = this.region[2] = 0;
      return;
    }
    const wobble = this.blend.fbm(x / 4000, z / 4000, 2);
    const t = smoothstep(NEAR_END, HORIZON_START, r + wobble * 1000);
    const side = Math.sin(Math.atan2(z, x) + this.heading + wobble * 0.4);
    const s = smoothstep(-0.22, 0.22, side);
    this.region[0] = 1 - t;
    this.region[1] = t * (1 - s);
    this.region[2] = t * s;
  }

  /** Ground height, with rivers dug and roads built. Sea floor below 0. */
  height(x: number, z: number): number {
    const h = this.untouched(x, z);
    const f = this.features as Features | undefined;
    return f && this.region[0]! > 0 ? f.shape(x, z, h) : h;
  }

  /** Level of water at a point, or -Infinity on dry land. `h` is the ground there. */
  waterLevel(x: number, z: number, h: number): number {
    const fresh = this.features.water(x, z);
    return fresh > h ? fresh : h < 0 ? 0 : -Infinity;
  }

  /** Height of the waves over a spot at sea, set by the world. */
  waves: (x: number, z: number) => number = () => 0;

  /** Same as `waterLevel`, with the sea as it heaves just now. */
  surfaceLevel(x: number, z: number, h: number): number {
    const level = this.waterLevel(x, z, h);
    return level === 0 ? Math.max(this.waves(x, z), h) : level;
  }

  /** Point on the ground. */
  foot(x: number, z: number): THREE.Vector3 { return new THREE.Vector3(x, this.height(x, z), z); }
  /** Whatever one would land on: ground or water surface. */
  top(x: number, z: number): number {
    const h = this.height(x, z);
    return Math.max(h, this.waterLevel(x, z, h));
  }

  /** Terrain before any water or infrastructure is added. */
  private untouched(x: number, z: number): number {
    this.weights(x, z);
    const [n, a, b] = this.region as unknown as [number, number, number];
    let h = 0;
    if (n > 0) h += n * this.near.height(x, z);
    if (a > 0) h += a * this.a.height(x, z);
    if (b > 0) h += b * this.b.height(x, z);
    if (n > 0) {
      h = this.landform.apply(x, z, h);
      const t = this.target as LandingTarget | undefined;
      if (t) {
        const d = Math.hypot(x - t.x, z - t.z);
        if (this.landform.real) { if (d < 60 && !this.landform.strip && !this.landform.asFound) h = lerp(t.y, h, smoothstep(20, 60, d)); }
        else if (d < 260) h = lerp(t.y, h, smoothstep(70, 260, d));
      }
    }
    return h;
  }

  /** Ground cover. Call right after `height` for the same point. */
  surface(x: number, z: number, h: number, slope: number, out: Surface): void {
    this.weights(x, z);
    const s = this.sA;
    out.forest = out.farm = out.sand = out.snowline = 0;
    const fields = [this.near, this.a, this.b];
    for (let i = 0; i < 3; i++) {
      const w = this.region[i]!;
      if (w <= 0) continue;
      fields[i]!.surface(x, z, h, slope, s);
      out.forest += s.forest * w;
      out.farm += s.farm * w;
      out.sand += s.sand * w;
      out.snowline += s.snowline * w;
    }
    const open = 1 - this.reserved(x, z);
    out.forest *= open;
    out.farm *= open;
    if (this.region[0]! > 0.5) this.features.adjustCover(x, z, out);
  }

  /** 1 where nothing may grow or be built (take-off, runway, landing field). */
  clearing(x: number, z: number): number {
    return Math.max(this.reserved(x, z), this.features.clearing(x, z));
  }

  /** Launch site and landing field only. */
  private reserved(x: number, z: number): number {
    const d = Math.hypot(x - this.target.x, z - this.target.z);
    return Math.max(this.landform.clearing(x, z), this.landform.real ? smoothstep(75, 45, d) : smoothstep(200, 110, d));
  }

  normal(x: number, z: number, out: THREE.Vector3, e = 1.5): THREE.Vector3 {
    return out
      .set(this.height(x - e, z) - this.height(x + e, z), 2 * e, this.height(x, z - e) - this.height(x, z + e))
      .normalize();
  }

  /** Picks reasonably flat, dry ground roughly `distance` ahead of take-off. */
  private findTarget(distance: number): LandingTarget {
    let best: LandingTarget = { x: 0, z: -distance, y: Math.max(3, this.untouched(0, -distance)), radius: 40 };
    let score = Infinity;
    for (let i = 0; i < 160; i++) {
      const d = distance * (0.55 + 0.75 * ((i * 0.618) % 1));
      const ang = ((((i * 0.7548) % 1) - 0.5) * Math.PI) / 1.7;
      const x = Math.sin(ang) * d;
      const z = -Math.cos(ang) * d;
      const h = this.untouched(x, z);
      if (h < 4) continue;
      const rough = Math.abs(this.untouched(x + 90, z) - h) + Math.abs(this.untouched(x, z + 90) - h) + Math.abs(this.untouched(x - 90, z - 90) - h);
      const s = rough + Math.abs(d - distance) * 0.02 + Math.abs(ang) * 20 + (h < 9 ? 20 : 0);
      if (s < score) {
        score = s;
        best = { x, z, y: h, radius: 40 };
      }
    }
    best.y = clamp(best.y, 3, 5000);
    return best;
  }
}
