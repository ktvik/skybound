import * as THREE from 'three';
import { clamp, TAU } from '@/core/math';
import { airDensity } from './aero';

export interface RotorSpec {
  /** Radius and total blade width (blades times chord), m. */
  radius: number; solidity: number;
  /** Fixed blade pitch, rad; lift slope per rad; profile drag. */
  pitch: number; slope: number; drag: number;
  /** Moment of inertia about the shaft, kg m2. */
  inertia: number;
}

/**
 * Free-wheeling rotor. Air blowing up through the disc keeps it turning, and the turning blades carry
 * the aircraft. Blade-element thrust and momentum-theory inflow, with the energy balance deciding the revs:
 * what the air gives (thrust times through-flow) minus what the blades lose to drag.
 */
export class Rotor {
  /** rad/s */
  omega = 0;
  /** Angle for drawing, rad. */
  angle = 0;
  thrust = 0;
  /** Shaft in world axes, up. */
  readonly axis = new THREE.Vector3(0, 1, 0);
  private inflow = 1;

  constructor(readonly spec: RotorSpec) {}

  get rpm(): number { return this.omega * 9.549; }
  set rpm(v: number) { this.omega = v / 9.549; }
  /** Tip speed ratio: forward speed over tip speed. */
  advance = 0;

  /**
   * @param axis disc normal, world
   * @param air velocity of the hub through the air, world
   * @param drive torque from the pre-rotator, N m
   */
  step(dt: number, axis: THREE.Vector3, air: THREE.Vector3, altitude: number, drive = 0): number {
    const { radius: R, solidity: b, pitch, slope, drag, inertia } = this.spec;
    const rho = airDensity(altitude), area = Math.PI * R * R;
    this.axis.copy(axis);
    // Up through the disc is positive.
    const through = -air.dot(axis);
    const across = Math.sqrt(Math.max(0, air.lengthSq() - through * through));
    const tip = Math.max(this.omega * R, 0.5);
    // Relax the inflow towards its momentum value; the extra term covers the windmill state in a vertical descent.
    const hover = Math.max(this.thrust, 0) / (2 * rho * area);
    const speed = Math.sqrt(across * across + (through - this.inflow) ** 2 + 0.33 * hover + 0.5);
    this.inflow += (hover / speed - this.inflow) * Math.min(1, dt * 12);
    const lift = 0.5 * rho * slope * b * R * (pitch * (tip * tip / 3 + across * across / 2) + tip * (through - this.inflow) / 2);
    this.thrust = clamp(lift, -500, 26000);
    this.advance = clamp(across / tip, 0, 2);
    const loss = (rho * b * R * drag / 8) * tip ** 3 * (1 + 4.65 * this.advance ** 2) + 14 * this.omega;
    const power = this.thrust * (through - this.inflow) - loss + drive * this.omega;
    this.omega = clamp(this.omega + (power / (Math.max(this.omega, 1.5) * inertia)) * dt + (this.omega < 1.5 ? (drive / inertia) * dt : 0), 0, 62);
    this.angle = (this.angle + this.omega * dt) % TAU;
    return this.thrust;
  }

  /** World force of the rotor on its hub. */
  force(out: THREE.Vector3): THREE.Vector3 { return out.copy(this.axis).multiplyScalar(this.thrust); }
}
