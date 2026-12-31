import * as THREE from 'three';
import { clamp } from '@/core/math';
import { ASLEEP, detail, grip, stepsFor } from './detail';

/** What a piece of cloth is made of. */
export interface Fabric {
  /** Mass that has to be moved, cloth and the air that clings to it, kg/m2. Light cloth obeys the air at once. */
  mass: number;
  /** Resistance to being pulled askew, 0..1 per pass. Woven cloth gives along the bias. */
  shear: number;
  /** Resistance to folding, 0..1 per pass: near nothing for a sail of nylon, much for laminate. */
  bend: number;
  /** Friction of air along the surface, compared with across it. */
  skin: number;
  /** Farthest a wholly loose point may stray from the rigid shape, m. */
  reach: number;
  /** Time per step, s; a coarse net of a large cloth can do with longer ones. */
  step?: number;
}
export const NYLON: Fabric = { mass: 0.09, shear: 0.25, bend: 0.02, skin: 0.03, reach: 0.9 };
export const ENVELOPE: Fabric = { mass: 0.13, shear: 0.25, bend: 0.03, skin: 0.03, reach: 1.6, step: 1 / 60 };
export const DACRON: Fabric = { mass: 0.32, shear: 0.6, bend: 0.3, skin: 0.02, reach: 0.12 };
export const CORDURA: Fabric = { mass: 0.3, shear: 0.4, bend: 0.12, skin: 0.03, reach: 0.12 };

const RHO = 1.2, G = 9.81;

/**
 * A sheet of cloth laid over a rigid shape. It is a net of `w` by `h` points held together by threads along and across, on the
 * bias, and over every other point against folding (position based dynamics, Mueller et al. 2007). The rigid shape is worked out
 * by its owner in `guide`; `gain` says for each point how much it is on its own. The physics of flight never sees any of this.
 */
export class Sheet {
  readonly n: number;
  /** Rigid shape, cloth and speed, world space; gain asked for and how much of it is used, per point. */
  readonly guide: Float64Array;
  readonly at: Float64Array;
  private readonly speed: Float64Array;
  private readonly was: Float64Array;
  /** The rigid shape in the frame before. */
  private readonly last: Float64Array;
  readonly gain: Float32Array;
  /** Way out of the cloth, for the sheet and for its rigid shape. */
  readonly normal: Float32Array;
  readonly rigid: Float32Array;
  /** How much the threads round a point are too long for the room they have, 0..1: there the cloth wrinkles. */
  readonly crumple: Float32Array;
  private readonly restU: Float32Array;
  private readonly restV: Float32Array;
  awake = false;
  private top = 0;
  private bottom = 0;
  private clock = 0;

  /** @param around the first column follows the last, as in a balloon */
  constructor(readonly w: number, readonly h: number, readonly fabric: Fabric, readonly around = false) {
    const n = (this.n = w * h);
    const net = (): Float64Array => new Float64Array(n * 3);
    this.guide = net(); this.at = net(); this.speed = net(); this.was = net(); this.last = net();
    this.gain = new Float32Array(n);
    this.normal = new Float32Array(n * 3);
    this.rigid = new Float32Array(n * 3);
    this.crumple = new Float32Array(n);
    this.restU = new Float32Array(n);
    this.restV = new Float32Array(n);
  }

  /** Takes the lengths of the threads from a shape given in `guide`. */
  cut(): this {
    const { w, h, guide, restU, restV } = this;
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const o = j * w + i;
      restU[o] = i + 1 < w || this.around ? gap(guide, o, j * w + ((i + 1) % w)) : 0;
      restV[o] = j + 1 < h ? gap(guide, o, o + w) : 0;
    }
    return this;
  }

  /** Lets the threads be as long as they have ever had to be, for a shape that changes with a pose. */
  ease(): void {
    const { w, h, guide, restU, restV } = this;
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const o = j * w + i;
      if (i + 1 < w) restU[o] = Math.max(restU[o]!, gap(guide, o, o + 1));
      if (j + 1 < h) restV[o] = Math.max(restV[o]!, gap(guide, o, o + w));
    }
  }

  /**
   * @param wind air at the cloth, world, m/s
   * @param ground the cloth stays above this
   * @param across, along how much of the threads' length is out of the bag, 0..1
   * @returns whether any of it is on its own
   */
  update(dt: number, wind: THREE.Vector3, ground: THREE.Plane | null, across = 1, along = 1): boolean {
    // Rows from the first to the last with anything loose in them; the rest is left alone.
    let lo = this.n, hi = -1;
    for (let i = 0; i < this.n; i++) if (this.gain[i]! >= ASLEEP) { if (hi < 0) lo = i; hi = i; }
    this.top = Math.max(0, Math.floor(lo / this.w) - 2);
    this.bottom = Math.min(this.h, Math.floor(hi / this.w) + 2);
    if (hi < 0) { this.awake = false; return false; }
    const { n, guide, at, speed, was, gain } = this, steps = stepsFor(dt, this.fabric.step);
    let far = !this.awake;
    for (let k = 0; !far && k < 3; k++) far = Math.abs(guide[k]! - at[k]!) > 40;
    if (far) { at.set(guide); was.set(guide); speed.fill(0); this.awake = true; }
    if (!steps) return true;
    // The rigid shape moves evenly from where it was in the last frame.
    const s = dt / steps, first = far ? guide.slice() : this.last;
    detail.points += (this.bottom - this.top) * this.w;
    for (let k = 1; k <= steps; k++) {
      this.clock += s;
      this.face(at, this.normal);
      this.blow(s, wind);
      for (let i = 0; i < n * 3; i++) { was[i] = at[i]!; at[i] = at[i]! + speed[i]! * s; }
      for (let pass = 0; pass < 3; pass++) this.hold(across, along);
      const t = k / steps, { reach } = this.fabric;
      for (let i = 0; i < n; i++) {
        const g = gain[i]!, o = i * 3, f = g < ASLEEP ? 1 : grip(g);
        const gx = first[o]! + (guide[o]! - first[o]!) * t, gy = first[o + 1]! + (guide[o + 1]! - first[o + 1]!) * t, gz = first[o + 2]! + (guide[o + 2]! - first[o + 2]!) * t;
        let x = (at[o]! - gx) * (1 - f), y = (at[o + 1]! - gy) * (1 - f), z = (at[o + 2]! - gz) * (1 - f);
        const l = Math.hypot(x, y, z), r = reach * g;
        if (l > r) { const c = r / l; x *= c; y *= c; z *= c; }
        at[o] = gx + x; at[o + 1] = gy + y; at[o + 2] = gz + z;
        if (ground) {
          const under = 0.03 - (ground.normal.x * at[o]! + ground.normal.y * at[o + 1]! + ground.normal.z * at[o + 2]! + ground.constant);
          if (under > 0) {
            at[o] += ground.normal.x * under; at[o + 1] += ground.normal.y * under; at[o + 2] += ground.normal.z * under;
            // Grass holds on to it.
            was[o] = was[o]! + (at[o]! - was[o]!) * 0.35; was[o + 2] = was[o + 2]! + (at[o + 2]! - was[o + 2]!) * 0.35;
          }
        }
        for (let c = 0; c < 3; c++) speed[o + c] = ((at[o + c]! - was[o + c]!) / s) * 0.998;
      }
    }
    this.last.set(guide);
    this.face(at, this.normal);
    this.face(guide, this.rigid);
    this.fold(across, along);
    return true;
  }

  /** Weight, and air that strikes the cloth or sucks at it. Rough air behind a flapping edge comes in eddies. */
  private blow(s: number, wind: THREE.Vector3): void {
    const { n, w, speed, normal, gain, at, fabric, clock } = this, press = (0.5 * RHO * 1.2) / fabric.mass, rub = press * fabric.skin;
    for (let i = 0; i < n; i++) {
      if (gain[i]! < ASLEEP) continue;
      const o = i * 3, nx = normal[o]!, ny = normal[o + 1]!, nz = normal[o + 2]!;
      let x = speed[o]! - wind.x, y = speed[o + 1]! - wind.y, z = speed[o + 2]! - wind.z;
      const v = Math.hypot(x, y, z), u = i % w, r = (i / w) | 0;
      const eddy = v * 0.3 * (Math.sin(clock * (3 + v * 1.9) - r * 1.7 + u * 0.9) * Math.sin(clock * (1.3 + v * 0.6) + u * 0.53 + at[o + 1]! * 0.2) + 0.4 * Math.sin(clock * (7 + v * 3.1) + u * 2.1 - r * 2.7));
      const across = x * nx + y * ny + z * nz - eddy, take = across * (1 - Math.exp(-press * Math.abs(across) * s)), slow = 1 - Math.exp(-rub * v * s);
      x -= x * slow; y -= y * slow; z -= z * slow;
      speed[o] = x + wind.x - nx * take;
      speed[o + 1] = y + wind.y - ny * take - G * s;
      speed[o + 2] = z + wind.z - nz * take;
    }
  }

  /** One pass over the threads. Cloth is all but unstretchable, and only pulls: too short a gap makes it fold. */
  private hold(across: number, along: number): void {
    const { w, h, restU, restV, fabric: { shear, bend }, around } = this;
    for (let j = this.top; j < this.bottom; j++) for (let i = 0; i < w; i++) {
      const o = j * w + i, right = i + 1 < w ? o + 1 : around ? j * w : -1, down = j + 1 < h ? o + w : -1;
      const u = restU[o]! * across, v = restV[o]! * along;
      if (right >= 0) this.thread(o, right, u, 1, 0.12);
      if (down >= 0) this.thread(o, down, v, 1, 0.12);
      if (right >= 0 && down >= 0) { const d = Math.hypot(u, v); this.thread(o, right + w, d, shear, shear * 0.3); this.thread(right, down, d, shear, shear * 0.3); }
      if (bend > 0) {
        const r2 = i + 2 < w ? o + 2 : around ? j * w + ((i + 2) % w) : -1;
        if (r2 >= 0) this.thread(o, r2, 2 * u, 0, bend);
        if (j + 2 < h) this.thread(o, o + 2 * w, 2 * v, 0, bend);
      }
    }
  }
  /** @param pull, push share of the error made good when too long and too short */
  private thread(a: number, b: number, rest: number, pull: number, push: number): void {
    const { at, gain } = this, p = gain[a]! < ASLEEP ? 0 : gain[a]!, q = gain[b]! < ASLEEP ? 0 : gain[b]!;
    if (p + q <= 0) return;
    const i = a * 3, j = b * 3, x = at[j]! - at[i]!, y = at[j + 1]! - at[i + 1]!, z = at[j + 2]! - at[i + 2]!, l = Math.sqrt(x * x + y * y + z * z);
    const e = l - rest, k = ((e > 0 ? pull : push) * e) / (Math.max(l, 1e-6) * (p + q));
    if (k === 0) return;
    at[i] = at[i]! + x * k * p; at[i + 1] = at[i + 1]! + y * k * p; at[i + 2] = at[i + 2]! + z * k * p;
    at[j] = at[j]! - x * k * q; at[j + 1] = at[j + 1]! - y * k * q; at[j + 2] = at[j + 2]! - z * k * q;
  }

  private face(p: Float64Array, out: Float32Array): void {
    const { w, h, around } = this;
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const o = (j * w + i) * 3, l = (j * w + (i ? i - 1 : around ? w - 1 : 0)) * 3, r = (j * w + (i + 1 < w ? i + 1 : around ? 0 : i)) * 3, u = (Math.max(0, j - 1) * w + i) * 3, d = (Math.min(h - 1, j + 1) * w + i) * 3;
      const ax = p[r]! - p[l]!, ay = p[r + 1]! - p[l + 1]!, az = p[r + 2]! - p[l + 2]!, bx = p[d]! - p[u]!, by = p[d + 1]! - p[u + 1]!, bz = p[d + 2]! - p[u + 2]!;
      const x = by * az - bz * ay, y = bz * ax - bx * az, z = bx * ay - by * ax, s = 1 / (Math.sqrt(x * x + y * y + z * z) || 1);
      out[o] = x * s; out[o + 1] = y * s; out[o + 2] = z * s;
    }
  }

  private fold(across: number, along: number): void {
    const { w, h, at, restU, restV, crumple, gain, around } = this;
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const o = j * w + i, r = i + 1 < w ? o + 1 : around ? j * w : o - 1, u = (i + 1 < w || around ? restU[o]! : restU[o - 1]!) * across, d = j + 1 < h ? o + w : o - w, v = (j + 1 < h ? restV[o]! : restV[o - w]!) * along;
      const squeeze = Math.max(0, 1 - gap(at, o, r) / Math.max(u, 1e-4)) + Math.max(0, 1 - gap(at, o, d) / Math.max(v, 1e-4));
      crumple[o] = crumple[o]! + (clamp(squeeze * 2.5) * gain[o]! - crumple[o]!) * 0.25;
    }
  }

  /** How far the cloth is from its rigid shape at a spot of the net (0..1 each way), world, added to `out`. */
  stray(u: number, v: number, out: THREE.Vector3, share = 1): THREE.Vector3 {
    if (!this.awake) return out;
    const { w, h, at, guide, around } = this, x = around ? (((u % 1) + 1) % 1) * w : clamp(u) * (w - 1), y = clamp(v) * (h - 1);
    const i = Math.min(Math.floor(x), around ? w - 1 : w - 2), j = Math.min(Math.floor(y), h - 2), s = x - i, t = y - j, r = (i + 1) % w;
    for (const [o, k] of [[j * w + i, (1 - s) * (1 - t)], [j * w + r, s * (1 - t)], [(j + 1) * w + i, (1 - s) * t], [(j + 1) * w + r, s * t]] as const) {
      const q = k * share;
      out.x += (at[o * 3]! - guide[o * 3]!) * q; out.y += (at[o * 3 + 1]! - guide[o * 3 + 1]!) * q; out.z += (at[o * 3 + 2]! - guide[o * 3 + 2]!) * q;
    }
    return out;
  }
}

const gap = (p: Float64Array, a: number, b: number): number => Math.hypot(p[a * 3]! - p[b * 3]!, p[a * 3 + 1]! - p[b * 3 + 1]!, p[a * 3 + 2]! - p[b * 3 + 2]!);
