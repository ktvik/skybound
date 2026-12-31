import * as THREE from 'three';
import { UP } from '@/core/three';
import { approach, lerp, smoothstep } from '@/core/math';
import type { Body } from '@/physics/space';
import { POSES, RIG, type Pose } from '../common/pilot/pilot';
import { ParachuteCraft } from '../parachute/craft';
import type { Posture } from '../types';
import { BASKET } from './model/basket';

const turn = new THREE.Quaternion(), at = new THREE.Vector3(), back = new THREE.Quaternion();
/** Knees pulled up to clear the rim, and legs over the outside. */
const TUCKED: Pose = { lean: 0.1, spine: -0.2, head: 0, arm: 0.6, spread: 0.3, elbow: 0.6, leg: 1.75, straddle: 0.12, knee: 2 };
const PERCHED: Pose = { lean: 0.02, spine: -0.08, head: 0.1, arm: 0.2, spread: 0.35, elbow: 0.5, leg: 1.5, straddle: 0.1, knee: 1.35 };
const OUTWARD = -Math.PI / 2, INWARD = Math.PI / 2;
/** Place along the side wall, and hip positions inside the basket and on its rim. */
const ALONG = -0.1, INSIDE = { x: 0.36, y: -BASKET.half + 0.075 + RIG.stance }, RIM = { x: 0.72, y: BASKET.half + 0.15 };

const mix = (a: Pose, b: Pose, t: number): Pose => {
  const out: Record<string, number> = {}, p = a as unknown as Record<string, number>, q = b as unknown as Record<string, number>;
  for (const k of new Set([...Object.keys(p), ...Object.keys(q)])) out[k] = lerp(p[k] ?? 0, q[k] ?? 0, t);
  return out as unknown as Pose;
};

/**
 * A skydiver along for the ride. He holds the mouth open while the balloon fills, climbs in once it
 * stands, and can sit up on the rim and leave at any time. He is a complete craft of his own, so
 * once he has let go he falls and opens his parachute with the same physics as any other jumper.
 */
export class Passenger {
  readonly craft = new ParachuteCraft();
  /** 0 standing on the grass .. 1 in the basket. */
  aboard = 0;
  /** 0 standing in the basket .. 1 sitting on the rim, legs outside. */
  perch = 0;
  wantsOut = false;
  /** Let go: nothing here moves him any more. */
  free = false;
  private facing = INWARD;
  private stride = 0;
  private walked = 0;
  private readonly posture: Posture;
  private readonly grips = [new THREE.Vector3(), new THREE.Vector3()] as const;

  constructor() {
    this.posture = this.craft.posture = { crouch: 1, hands: null, pose: { ...POSES.stand }, view: { distance: 7, height: 1.2 } };
    this.craft.attached = true;
    this.craft.phase = 'aboard';
  }

  /** Climb in; true once inside. */
  board(dt: number): boolean {
    if (this.walked >= 1) this.aboard = approach(this.aboard, 1, dt / 2.4);
    return this.aboard >= 1;
  }

  /**
   * @param tipped 0 upright .. 1 lying on its side
   * @param mouth middle of the mouth in world space; @param ground height of the field
   */
  update(dt: number, basket: Body, velocity: THREE.Vector3, tipped: number, mouth: THREE.Vector3, ground: number): void {
    const { craft, posture } = this;
    if (this.free) return;
    if (this.aboard <= 0 && (tipped > 0 || this.walked < 1)) { this.help(dt, basket, tipped, mouth, ground); return; }
    this.perch = approach(this.perch, this.wantsOut ? 1 : 0, dt / 1.7);
    // Faces the basket while climbing in, then turns to the view.
    const inside = this.aboard >= 1;
    this.facing = approach(this.facing, inside ? OUTWARD : INWARD, dt * 1.9);
    const settled = Math.abs(this.facing - (inside ? OUTWARD : INWARD)) < 0.3;
    // Nobody swings a leg over the rim before he has turned round.
    if (inside && !settled) this.perch = 0;
    const a = this.aboard, p = this.perch, over = inside ? Math.sin(Math.PI * p) : Math.sin(Math.PI * smoothstep(0, 1, a));
    if (inside) at.set(lerp(INSIDE.x, RIM.x, smoothstep(0.25, 0.9, p)), lerp(INSIDE.y, RIM.y, smoothstep(0, 0.8, p)) + over * 0.3, ALONG);
    else at.set(lerp(1.2, INSIDE.x, smoothstep(0.15, 0.85, a)), lerp(-BASKET.half + RIG.stance, INSIDE.y, a) + over * 0.62, ALONG);
    craft.body.quaternion.copy(basket.quaternion).multiply(turn.setFromAxisAngle(UP, this.facing));
    basket.point(at, craft.body.position);
    craft.body.velocity.copy(velocity);
    posture.pose = mix(inside ? mix(POSES.stand, PERCHED, smoothstep(0.55, 1, p)) : POSES.stand, TUCKED, smoothstep(0.25, 0.75, over));
    posture.view = { distance: 7, height: 1.2, azimuth: 0.9 * p };
    this.hold(settled, at, this.facing);
  }

  /** Both hands on the rim either side of him. */
  private hold(on: boolean, hip: THREE.Vector3, facing: number): void {
    if (!on) { this.posture.hands = null; return; }
    back.setFromAxisAngle(UP, facing).invert();
    this.grips.forEach((g, i) => {
      const right = i ? 1 : -1;
      g.set(BASKET.x - 0.02, BASKET.half + 0.04, ALONG + right * 0.3 * (facing < 0 ? 1 : -1)).sub(hip).applyQuaternion(back);
    });
    this.posture.hands = this.grips;
  }

  /** Holds the mouth open for the flame, then walks round to the basket as the envelope goes up. */
  private help(dt: number, basket: Body, tipped: number, mouth: THREE.Vector3, ground: number): void {
    const { craft, posture } = this, go = tipped < 0.8;
    if (go) this.walked = approach(this.walked, 1, dt / 3.4);
    const w = smoothstep(0, 1, this.walked), { position } = basket;
    // The basket faces downwind, so its right side is towards -X.
    at.set(lerp(mouth.x - 2.2, position.x - 1.2, w), ground + RIG.stance, lerp(mouth.z, position.z - ALONG, w));
    const walking = go && this.walked < 1;
    if (walking) this.stride += dt * 7;
    const facing = walking && w > 0.03 && w < 0.95 ? 0 : -Math.PI / 2;
    this.facing = approach(this.facing > 0 ? -Math.PI / 2 : this.facing, facing, dt * 5);
    craft.body.position.copy(at);
    craft.body.quaternion.setFromAxisAngle(UP, this.facing);
    craft.body.velocity.set(0, 0, 0);
    const s = walking ? Math.sin(this.stride) : 0;
    posture.pose = { ...POSES.stand, lean: go ? -0.04 : -0.1, leg: 0.05, legTwist: s * 0.42, armTwist: -s * 0.35, knee: walking ? 0.35 : 0.06 };
    if (go) posture.hands = null;
    else {
      // Edge of the mouth, chest high.
      this.grips[0].set(-0.22, 0.32, -0.42);
      this.grips[1].set(0.22, 0.38, -0.42);
      posture.hands = this.grips;
    }
    // Hand over to the basket's own frame, where he faces it.
    if (this.walked >= 1) this.facing = INWARD;
  }

  /** Straight into the basket, for flights that are picked up again. */
  seat(): void { this.walked = this.aboard = 1; this.facing = OUTWARD; }
}
export const JUMPER_MASS = 92;
