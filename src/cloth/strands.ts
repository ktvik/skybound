import * as THREE from 'three';
import { smoothstep } from '@/core/math';
import { ASLEEP, detail, grip, seen, stepsFor } from './detail';

const mid = new THREE.Vector3();

/**
 * Lines and ropes between two moving points. A taut one is a straight stroke, as good as rigid. The more slack there is, the more its own
 * weight and the wind have their way with it.
 */
export class Strands {
  /** Points of all strands one after the other, world. Ends included. */
  private readonly at: Float64Array;
  private readonly was: Float64Array;
  private readonly awake: Uint8Array;
  private clock = 0;

  /** @param links straight pieces in each @param sail how readily the wind takes them, 1/m: half the density of air times drag, thickness and one over the weight per metre */
  constructor(count: number, readonly links: number, private readonly sail: number) {
    this.at = new Float64Array(count * (links + 1) * 3);
    this.was = new Float64Array(count * (links + 1) * 3);
    this.awake = new Uint8Array(count);
  }

  tick(dt: number): void { this.clock = (this.clock + dt) % 6283; }

  /**
   * Moves one strand and writes its points.
   * @param length of the line itself, m
   * @param out `links + 1` points, the first and last being the ends
   * @param shares length of each piece compared with the others
   * @param floor height of the ground at a point, or null
   */
  pull(i: number, dt: number, from: THREE.Vector3, to: THREE.Vector3, length: number, wind: THREE.Vector3, floor: ((x: number, z: number) => number) | null, out: readonly THREE.Vector3[], shares?: readonly number[]): void {
    const { links, at, was, sail } = this, gap = from.distanceTo(to), slack = length - gap, a = i * (links + 1) * 3, end = a + links * 3;
    const share = (k: number): number => shares?.[k] ?? 1 / links;
    const gain = smoothstep(0.002, 0.03, slack / Math.max(gap, 0.5)) * seen(mid.copy(from).lerp(to, 0.5), 1.6 + gap * 0.05);
    let t = 0;
    out[0]!.copy(from);
    for (let k = 1; k < links; k++) out[k]!.lerpVectors(from, to, (t += share(k - 1)));
    out[links]!.copy(to);
    if (gain < ASLEEP) { this.awake[i] = 0; return; }
    if (!this.awake[i] || Math.abs(at[a]! - from.x) + Math.abs(at[a + 2]! - from.z) > 30) {
      this.awake[i] = 1;
      for (let k = 0; k <= links; k++) { out[k]!.toArray(at, a + k * 3); out[k]!.toArray(was, a + k * 3); }
    }
    const steps = stepsFor(dt);
    if (steps) {
      const s = dt / steps, f = grip(gain), fx = at[a]!, fy = at[a + 1]!, fz = at[a + 2]!, ex = at[end]!, ey = at[end + 1]!, ez = at[end + 2]!;
      detail.points += links;
      for (let n = 1; n <= steps; n++) {
        const q = n / steps;
        // Whirls of rough air pass along the line.
        const sway = 0.22 * Math.hypot(wind.x, wind.y, wind.z);
        for (let k = 1; k < links; k++) {
          const o = a + k * 3, wx = wind.x + sway * Math.sin(this.clock * 5.1 + i * 2.7 + k * 0.8), wy = wind.y, wz = wind.z + sway * Math.sin(this.clock * 4.3 + i * 1.9 + k * 1.1);
          let vx = (at[o]! - was[o]!) / s - wx, vy = (at[o + 1]! - was[o + 1]!) / s - wy, vz = (at[o + 2]! - was[o + 2]!) / s - wz;
          const keep = Math.exp(-sail * Math.hypot(vx, vy, vz) * s);
          vx = vx * keep + wx; vy = vy * keep + wy - 9.81 * s; vz = vz * keep + wz;
          was[o] = at[o]!; was[o + 1] = at[o + 1]!; was[o + 2] = at[o + 2]!;
          at[o] = at[o]! + vx * s; at[o + 1] = at[o + 1]! + vy * s; at[o + 2] = at[o + 2]! + vz * s;
        }
        at[a] = fx + (from.x - fx) * q; at[a + 1] = fy + (from.y - fy) * q; at[a + 2] = fz + (from.z - fz) * q;
        at[end] = ex + (to.x - ex) * q; at[end + 1] = ey + (to.y - ey) * q; at[end + 2] = ez + (to.z - ez) * q;
        for (let pass = 0; pass < 8; pass++) for (let m = 0; m < links; m++) {
          // From both ends in turn, so neither side lags behind.
          const k = pass % 2 ? links - 1 - m : m, o = a + k * 3, r = o + 3, x = at[r]! - at[o]!, y = at[r + 1]! - at[o + 1]!, z = at[r + 2]! - at[o + 2]!, l = Math.sqrt(x * x + y * y + z * z), rest = share(k) * Math.max(length, gap);
          if (l <= rest) continue;
          const p = k === 0 ? 0 : 1, w = k === links - 1 ? 0 : 1, c = (l - rest) / (l * Math.max(1, p + w));
          at[o] = at[o]! + x * c * p; at[o + 1] = at[o + 1]! + y * c * p; at[o + 2] = at[o + 2]! + z * c * p;
          at[r] = at[r]! - x * c * w; at[r + 1] = at[r + 1]! - y * c * w; at[r + 2] = at[r + 2]! - z * c * w;
        }
        t = 0;
        for (let k = 1; k < links; k++) {
          const o = a + k * 3; t += share(k - 1);
          at[o] = at[o]! + (at[a]! + (at[end]! - at[a]!) * t - at[o]!) * f;
          at[o + 1] = at[o + 1]! + (at[a + 1]! + (at[end + 1]! - at[a + 1]!) * t - at[o + 1]!) * f;
          at[o + 2] = at[o + 2]! + (at[a + 2]! + (at[end + 2]! - at[a + 2]!) * t - at[o + 2]!) * f;
          const low = floor ? floor(at[o]!, at[o + 2]!) + 0.03 : -1e9;
          if (at[o + 1]! < low) { at[o + 1] = low; was[o] = was[o]! + (at[o]! - was[o]!) * 0.3; was[o + 2] = was[o + 2]! + (at[o + 2]! - was[o + 2]!) * 0.3; }
        }
      }
    }
    for (let k = 1; k < links; k++) out[k]!.fromArray(at, a + k * 3);
  }
}
