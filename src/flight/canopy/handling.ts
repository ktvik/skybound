import * as THREE from 'three';
import { clamp, damp } from '@/core/math';
import type { Suspended } from './suspended';

export interface HandCommands {
  /** Brake handles, 0..1. */
  left: number;
  right: number;
  /** -1..1, right positive. */
  weight: number;
  /** Hold the bank asked for and tame the swinging. */
  assist: boolean;
  /** Running with the wing coming up. */
  kiting: boolean;
  /** Stand still: keep the wing on the ground. */
  waiting: boolean;
}

/**
 * The pilot's hands. Turns commands into brake travel and weight shift and adds the small
 * corrections a trained pilot makes without thinking. It only ever moves lines and body
 * weight; it cannot push the aircraft around.
 */
export class Handling {
  readonly brake: [number, number] = [0, 0];
  shift = 0;
  /** A risers held by hand while raising the wing, 0..1. */
  lift = 0;
  private readonly rest: [THREE.Vector3, THREE.Vector3] = [new THREE.Vector3(), new THREE.Vector3()];

  /** Bank reached with one handle fully pulled, rad. */
  constructor(
    private readonly maxBank: number,
    /** How far the seat lets the body's weight move sideways between the risers, m. */
    private readonly seat = 0.1,
  ) {}

  /** Sideways lean of the body about its middle, rad. */
  get tilt(): number { return this.shift * 0.26; }

  setAnchors(a: readonly [THREE.Vector3, THREE.Vector3]): void { a.forEach((v, i) => this.rest[i]!.copy(v)); }

  update(dt: number, s: Suspended, c: HandCommands): void {
    const wing = s.main;
    if (!wing) return;
    let { left, right } = c;
    let weight = c.weight;
    this.lift = damp(this.lift, c.kiting && s.elevation < 0.9 ? 1 : 0, 8, dt);
    if (wing.spread < 1 || (wing.age < 9 && wing.pressure < 0.7 && !c.waiting && !c.kiting && !s.touching)) {
      // Toggles are still stowed at half brakes while the canopy opens.
      left = right = 0.35;
      weight = 0;
    } else if (c.waiting) left = right = s.elevation > 0.25 ? 1 : 0;
    else if (c.kiting || s.touching) {
      // Keep the wing overhead: catch it when it shoots forward, steer under it when it drifts.
      // Look half a second ahead: the brakes must bite before the wing gets there.
      const soon = s.elevation + Math.max(0, s.elevationRate) * 0.4;
      const catchIt = s.elevation > 0.6 ? clamp((soon - 1.4) * 1.35) : 0;
      const drift = clamp(-(s.bank * 1.6 + s.bankRate * 0.5), -0.6, 0.6);
      left = clamp(Math.max(left, catchIt) + Math.max(0, -drift));
      right = clamp(Math.max(right, catchIt) + Math.max(0, drift));
    } else if (c.assist) {
      const wanted = clamp((right - left) * this.maxBank + weight * this.maxBank * 0.45, -this.maxBank, this.maxBank);
      const turn = clamp((wanted - s.bank) * 1.9 - s.bankRate * 0.9, -0.8, 0.8);
      // Damp surges: brake as the wing dives ahead, let up as it falls back.
      const surge = clamp((s.elevation - 1.62) * 1.1 + s.elevationRate * 0.35, 0, 0.45);
      const both = Math.min(left, right);
      weight = clamp(weight + turn * 0.8, -1, 1);
      // Stay clear of the stall unless both handles are pulled on purpose.
      const most = Math.max(both, 0.72);
      left = clamp(both + surge + Math.max(0, -turn), 0, most);
      right = clamp(both + surge + Math.max(0, turn), 0, most);
    }
    this.brake[0] = damp(this.brake[0], left, 14, dt);
    this.brake[1] = damp(this.brake[1], right, 14, dt);
    this.shift = damp(this.shift, weight, 6, dt);
    wing.brake[0] = this.brake[0];
    wing.brake[1] = this.brake[1];
    // Leaning over turns the harness, which brings the pilot's weight closer to one riser.
    const c1 = Math.cos(this.tilt), s1 = Math.sin(this.tilt);
    // With the weight to one side that riser hangs lower, which pulls down and warps that half of the wing.
    // With help the hands do this part of the turn.
    const aside = c.assist || s.touching ? 0 : this.shift * this.seat;
    this.rest.forEach((r, i) => wing.anchors[i as 0 | 1].set(r.x * c1 - r.y * s1 - aside, r.x * s1 + r.y * c1, r.z));
  }
}
