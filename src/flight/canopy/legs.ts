import * as THREE from 'three';
import { clamp, turnTo } from '@/core/math';
import type { Body } from '@/physics/space';
import { GRAVITY } from '../aero';

const F = new THREE.Vector3(), along = new THREE.Vector3(), up = new THREE.Vector3(), turn = new THREE.Vector3();
/** Grip of boots on grass. */
const GRIP = 0.85;

/**
 * Pace of a forward launch, m/s: a few quick steps to snap the lines tight and peel the wing
 * off the ground, steady while it fills and climbs, then flat out once it is overhead.
 */
export const launchPace = (elevation: number): number => (elevation < 0.35 ? 5 : elevation < 0.75 ? 3 : 3 + 4.5 * clamp((elevation - 0.75) / 0.5));

/** Standing, running and braking: forces from the ground through the pilot's legs. */
export class Legs {
  /** Origin to soles when standing, m. */
  stance = 1;
  /** Direction the pilot wants to face, rad. */
  heading = 0;
  /** Wanted ground speed, m/s. */
  pace = 0;
  /** Push along the ground the legs can give, N. */
  power = 460;
  /** Share of the grip used to slow down. */
  brake = 1;
  /** Load carried by the legs, N. */
  load = 0;

  /** True while the soles touch. `floor` is the ground height below the pilot. */
  forces(b: Body, floor: number, normal: THREE.Vector3): boolean {
    const squat = this.stance - (b.position.y - floor);
    const m = b.mass;
    // On tiptoe the pilot can still balance, but not carry anything.
    if (squat < 0) { this.load = 0; if (squat > -0.25) this.balance(b, 0.55 * (1 + squat / 0.25)); return false; }
    const vn = b.velocity.dot(normal);
    // Knees and hips: a well damped spring that carries at most about six times body weight.
    this.load = clamp((m * GRAVITY / 0.05) * squat - 2 * Math.sqrt((m * m * GRAVITY) / 0.05) * vn, 0, m * GRAVITY * 6);
    F.copy(normal).multiplyScalar(this.load);
    // Friction towards the wanted velocity, never more than grip or muscles allow.
    along.set(Math.sin(this.heading), 0, -Math.cos(this.heading));
    along.addScaledVector(normal, -along.dot(normal)).normalize();
    up.copy(along).multiplyScalar(this.pace).sub(b.velocity);
    up.addScaledVector(normal, -up.dot(normal)).multiplyScalar(m * 9);
    const limit = GRIP * this.load * (this.pace > 0 ? 1 : this.brake), ahead = up.dot(along);
    if (this.pace > 0 && ahead > this.power) up.addScaledVector(along, this.power - ahead);
    if (up.length() > limit) up.setLength(limit);
    b.push(F.add(up));
    this.balance(b, clamp(this.load / (m * GRAVITY), 0.55, 1));
    return true;
  }

  /** Ankles and hips keep the body upright and facing the right way. */
  private balance(b: Body, share: number): void {
    up.set(0, 1, 0).applyQuaternion(b.quaternion);
    turn.crossVectors(up, F.set(0, 1, 0)).multiplyScalar(1300 * share);
    F.set(0, 0, -1).applyQuaternion(b.quaternion);
    const yaw = Math.atan2(F.x, -F.z), off = turnTo(yaw, this.heading);
    turn.y -= off * 160 * share;
    b.torque.add(turn).addScaledVector(b.spin, -130 * share);
  }
}
