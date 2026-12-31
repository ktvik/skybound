import * as THREE from 'three';
import { clamp, damp, lerp, smoothstep } from '@/core/math';
import { Pilot, POSES, RIG, type Pose } from '@/crafts/common/pilot/pilot';
import type { Craft } from '@/crafts/types';
import type { HeightField } from '@/world/heightField';

/** Where the hand holds the left wingtip, in the glider's space. */
const TIP = new THREE.Vector3(-7.36, 0.42, 0.1);
/** The runner stands just outside the tip. */
const OUT = 0.34;
/** Seconds to bend down and take hold, then to raise the wing. */
const GRAB = 0.8, RAISE = 1.5;
/** Running speed where the tip leaves the hand, m/s. */
const LET_GO = 5.6;
const STOOP: Required<Pose> = { lean: 0, spine: -0.62, head: 0.35, arm: 0.6, spread: 0.2, elbow: 0.3, leg: 1.35, straddle: 0.16, knee: 1.95, armTwist: 0, legTwist: 0, foot: 0.6, footTwist: 0 };

const hand = new THREE.Vector3(), natural = new THREE.Vector3(), spot = new THREE.Vector3();

/**
 * Ground crew at the wingtip. The glider rests on one wing until its pilot is ready; then the
 * runner lifts the tip, signals to the tow pilot and runs along until the ailerons take over.
 */
export class WingRunner {
  /** 0 waiting, then seconds since asked to raise the wing. */
  private time = 0;
  private asked = false;
  private released = false;
  private speed = 0;
  private stride = 0;
  private waving = 0;
  private bend = 0;
  private hold = 0;
  private wave = 0;
  private readonly place = new THREE.Vector3();
  private heading = 0;
  private readonly body = new Pilot({ suit: 0x2b333d, accent: 0xd9e23a, helmet: 0xf1efe8, bare: true });
  /** 0 arms down, 1 "take up slack" low swings, 2 "all out" swings above the head. */
  signal: 0 | 1 | 2 = 0;

  constructor(private readonly craft: Craft, private readonly field: HeightField, private readonly scene: THREE.Scene) {
    this.body.root.rotation.order = 'YXZ';
    scene.add(this.body.root);
  }

  /** The pilot is ready: raise the wing. */
  raise(): void { this.asked = true; }
  /** Wings level and held. */
  get level(): boolean { return this.time > GRAB + RAISE; }

  /** Physics step: the hand decides how the wing leans. */
  step(dt: number): void {
    const { wingtip, body } = this.craft;
    if (!wingtip) return;
    if (this.asked) this.time += dt;
    wingtip.held = this.asked && this.time > GRAB && !this.released;
    if (wingtip.held) wingtip.lean = wingtip.rest * (1 - smoothstep(GRAB, GRAB + RAISE, this.time));
    if (this.asked && !this.released && Math.hypot(body.velocity.x, body.velocity.z) > LET_GO) {
      this.released = true;
      this.speed = LET_GO;
      this.signal = 0;
    }
  }

  animate(dt: number): void {
    const { craft, body, place } = this, { wingtip } = craft;
    if (!this.released) {
      spot.copy(TIP).setX(TIP.x - OUT).applyQuaternion(craft.object.quaternion).add(craft.object.position);
      place.copy(spot);
      this.heading = craft.body.heading;
      this.speed = Math.hypot(craft.body.velocity.x, craft.body.velocity.z);
    } else {
      // Slows down and stays to watch.
      this.speed = Math.max(0, this.speed - 1.9 * dt);
      place.x += Math.sin(this.heading) * this.speed * dt;
      place.z -= Math.cos(this.heading) * this.speed * dt;
    }
    if (place.distanceToSquared(craft.object.position) > 1200 ** 2) { body.root.visible = false; return; }

    const low = wingtip ? clamp(wingtip.lean / wingtip.rest) : 0;
    this.bend = damp(this.bend, this.asked && !this.released ? (this.time < GRAB ? 1 : low) : 0, 7, dt);
    this.hold = damp(this.hold, this.asked && !this.released ? 1 : 0, 8, dt);
    const pose: Pose = { ...POSES.stand };
    for (const k of Object.keys(STOOP) as (keyof Pose)[]) pose[k] = lerp(pose[k] ?? 0, STOOP[k], this.bend);
    body.to(pose, Infinity, dt);
    body.flap(this.released ? spot.set(0, 0, 0) : craft.body.velocity, dt);

    // Keep the soles on the grass while the knees bend.
    const { leg, knee } = body.current, reach = RIG.thigh * Math.cos(leg) + RIG.shin * Math.cos(knee - leg);
    const back = RIG.thigh * Math.sin(leg) - RIG.shin * Math.sin(knee - leg);
    const x = place.x - Math.sin(this.heading) * back, z = place.z + Math.cos(this.heading) * back;
    body.root.position.set(x, this.field.height(x, z) + RIG.stance - (RIG.thigh + RIG.shin - reach), z);
    body.root.rotation.y = -this.heading;

    const pace = clamp(this.speed / 4.5);
    this.stride += dt * (pace > 0.03 ? 4 + this.speed * 1.35 : 0);
    if (pace > 0.03) body.runCycle(this.stride, pace * 0.95);
    // Free arm: low swings to take up slack, high swings for full power.
    this.waving = damp(this.waving, this.signal ? 1 : 0, 6, dt);
    this.wave += dt * 7;
    const swing = Math.sin(this.wave), high = this.signal === 2;
    const arm = high ? 2.7 : 0.25, spread = high ? 0.15 + 0.5 * swing : 0.55 + 0.45 * swing;
    body.arm(0, lerp(0.15 + Math.sin(this.stride) * 0.7 * pace, arm, this.waving), lerp(0.25 + pace, 0.15, this.waving), lerp(0.12, spread, this.waving));
    if (this.hold > 0.02) {
      hand.copy(TIP).applyQuaternion(craft.object.quaternion).add(craft.object.position);
      body.fist(1, this.scene, natural);
      body.grip(1, this.scene, hand.lerpVectors(natural, hand, this.hold), 0.9);
    } else if (pace > 0.03) body.arm(1, 0.15 - Math.sin(this.stride) * 0.7 * pace, 0.25 + pace, 0.12);
  }

  dispose(): void { this.scene.remove(this.body.root); }
}
