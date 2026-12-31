import * as THREE from 'three';
import { GRAVITY } from '@/flight/aero';
import { BaseLaunch } from '@/launches/common/base';
import type { LaunchContext } from '@/launches/types';
import type { BalloonCraft } from './craft';

/** Time and speed of the push off the rim. */
const PUSH = { time: 0.42, speed: 1.9 };
const out = new THREE.Vector3();

/** The passenger's way out: up on the rim, then off. There is no wind to lie on at first, just the drop. */
export class BasketExit extends BaseLaunch {
  private leaving = -1;
  private readonly from = new THREE.Vector3();
  private readonly drift = new THREE.Vector3();

  constructor(ctx: LaunchContext, private readonly balloon: BalloonCraft) {
    super(ctx);
    this.hint = 'hint.climbOut';
  }

  override onAction(pressed: boolean): void {
    const p = this.balloon.passenger;
    if (!pressed || !p || p.perch < 1 || this.leaving >= 0) return;
    const { body } = this.ctx.craft;
    this.leaving = 0;
    this.action = null;
    this.hint = null;
    this.from.copy(body.position);
    this.drift.copy(body.velocity);
    p.craft.posture!.hands = null;
    this.balloon.letGo();
  }

  override step(dt: number): void {
    const { balloon, ctx: { craft, world } } = this, p = balloon.passenger!, { body } = craft;
    if (this.done) return;
    if (this.leaving < 0) {
      if (balloon.grounded) craft.swap = true; // landed with him still aboard
      const ready = p.perch >= 1;
      this.action = ready ? { label: 'action.jump', mode: 'press' } : null;
      if (ready) this.hint = body.position.y - world.field.top(body.position.x, body.position.z) < 300 ? 'hint.lowJump' : 'hint.leaveBasket';
      return;
    }
    this.leaving += dt;
    const t = this.leaving, fall = Math.max(0, t - 0.1);
    out.set(0, 0, -1).applyQuaternion(body.quaternion).setY(0).normalize();
    body.position.copy(this.from).addScaledVector(this.drift, t).addScaledVector(out, PUSH.speed * t);
    body.position.y -= (GRAVITY * fall * fall) / 2;
    body.velocity.copy(this.drift).addScaledVector(out, PUSH.speed);
    body.velocity.y -= GRAVITY * fall;
    craft.posture!.crouch = 1 - 0.6 * (t / PUSH.time);
    if (t < PUSH.time) return;
    craft.attached = false;
    craft.posture = null;
    this.finish();
  }
}
