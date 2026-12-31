import * as THREE from 'three';
import { clamp } from '@/core/math';
import type { Body, Space } from '@/physics/space';
import { airDensity } from '../aero';

const P = new THREE.Vector3(), D = new THREE.Vector3(), F = new THREE.Vector3(), V = new THREE.Vector3(), W = new THREE.Vector3();

/** Round emergency parachute: a drag body at the end of an elastic bridle. */
export class RoundReserve {
  readonly body: Body;
  /** 0..1 inflation. */
  open = 0;
  tension = 0;
  readonly anchor = new THREE.Vector3(0, 0.45, 0.05);

  /** @param length bridle plus lines, m @param dragArea CD times area when open, m2 */
  constructor(private readonly space: Space, private readonly length = 6, private readonly dragArea = 46) {
    // Most of the inertia is air caught in the canopy; only the fabric has weight.
    this.body = space.body({ mass: 14, inertia: [14, 14, 14], weight: 2.2 / 14 });
  }

  /** Thrown clear of the pilot, into the airflow. */
  throw(pilot: Body, air: THREE.Vector3): void {
    const b = this.body, away = D.copy(air).negate().normalize();
    b.position.copy(pilot.point(this.anchor, P)).addScaledVector(away, 1.2);
    b.velocity.copy(pilot.velocity).addScaledVector(away, 9).add(F.set(2.5, 0, 0).applyQuaternion(pilot.quaternion));
    this.space.write(b);
  }

  forces(pilot: Body, wind: THREE.Vector3, h: number): void {
    const b = this.body;
    V.copy(b.velocity).sub(wind);
    const v = V.length(), rho = airDensity(b.position.y);
    pilot.point(this.anchor, P);
    D.copy(b.position).sub(P);
    const l = Math.max(D.length(), 0.01);
    D.multiplyScalar(1 / l);
    // Fills only once the lines are stretched and air flows in from below.
    if (l > this.length * 0.93) this.open = clamp(this.open + h * v * 0.085);
    F.copy(V).multiplyScalar(-0.5 * rho * v * (0.25 + this.dragArea * this.open ** 2));
    // Slots in the skirt give a gentle, alternating side force.
    b.push(F);
    const rate = W.copy(b.velocity).sub(pilot.velocityAt(P, V)).dot(D);
    this.tension = l > this.length ? Math.max(0, 5200 * (l - this.length) + 160 * rate) : 0;
    b.push(F.copy(D).multiplyScalar(this.tension), undefined, -1);
    pilot.push(F, P);
  }

  dispose(): void { this.space.remove([this.body]); }
}
