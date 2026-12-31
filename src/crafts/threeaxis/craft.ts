import * as THREE from 'three';
import { feeler } from '../common/aircraft/stickControls';
import type { Controls } from '@/controls/state';
import type { ControlDef } from '@/controls/types';
import { DEG, clamp, damp, smoothstep } from '@/core/math';
import type { AeroConfig } from '@/flight/aero';
import type { Gaze } from '../common/pilot/gaze';
import { Instruments } from '../common/aircraft/instruments';
import { v3 } from '../common/build/materials';
import { THUMB_UP } from '../common/pilot/pilot';
import { Microlight, SEATED, belts } from '../common/aircraft/microlight';
import type { FlightEnvironment, Gear } from '../types';
import { SEAT, ThreeAxisModel } from './model';
import { controls } from './controls';

/** Two-seat high-wing microlight at 440 kg: stall about 65 km/h with flaps, cruise 150. */
const PLANE: AeroConfig = {
  inertia: [780, 1350, 880], mass: 440, area: 12.4, vRef: 32, cl0: 0.33, clAlpha: 4.9, stall: 0.26, cd0: 0.042, k: 0.05, clPlate: 1, cdPlate: 1.5,
  cySlip: 0.5, trim: 0.055, pitchStiff: 8, pitchDamp: 5.4, rollDamp: 5.6, rollStab: 1.5, yawStiff: 5, yawDamp: 2.6,
};

export class ThreeAxisCraft extends Microlight {
  aero: AeroConfig = PLANE;
  gear: Gear = { kind: 'wheel', height: 0.95, soft: 1, firm: 2.1, limit: 4.4, maxSpeed: 44 };
  private readonly model = new ThreeAxisModel();
  private readonly panel = new Instruments({ at: v3(-0.29, -0.035, -0.826), tilt: 0, scale: 1.45, revs: { max: 6000, step: 500, label: 'rpm ×100' } });
  private flap = 0;
  private pitchStick = 0;
  private readonly hands = [new THREE.Vector3(), new THREE.Vector3()] as const;

  constructor() {
    super({ thrust: 1900, zero: 82, revs: 5500, radius: 0.86, blades: 3 }, { suit: 0x33475c, accent: 0xc4262b, helmet: 0x1d2c46, bare: true }, 0xc4262b);
    this.motor.object.position.set(0, -0.03, -2.06);
    this.pilot.root.position.copy(SEAT);
    this.pilot.worn.add(belts());
    this.object.add(this.model.object, this.panel.object);
    this.feelers = [feeler(0, 0, -1.8), feeler(-4.5, 0.7, 0), feeler(4.5, 0.7, 0), feeler(-2.4, 0.7, 0), feeler(2.4, 0.7, 0), feeler(0, 0.6, 3.6), feeler(0, -0.6, 0)];
    this.view = { distance: 11.5, height: 2.6 };
  }

  controls(): ControlDef[] { return controls(this.free); }

  protected applyControls(dt: number, c: Controls, env: FlightEnvironment): void {
    const x = c.get('stickX'), y = c.get('stickY'), rud = c.get('rudder'), i = this.input, v = this.body.airspeed;
    i.thrust = this.power(dt, c);
    this.flap = damp(this.flap, c.get('flaps') / 2, 2, dt);
    this.pitchStick = y;
    // Full power lifts the nose a little: the wing sits above the thrust line and the slipstream loads the tail.
    i.dTrim = (y > 0 ? y * (env.assist ? 0.11 : 0.21) : y * (env.assist ? 0.1 : 0.19)) + c.get('trim') * 0.035 + this.flap * 0.02 + (this.motor.speed - 0.7) * 0.012;
    // Assistance raises the nose for you once the wing can carry.
    if (env.assist && this.grounded && this.throttle > 0.4) i.dTrim += 0.09 * smoothstep(20, 25, v);
    i.dCl = this.flap * 0.5;
    i.dCd = this.flap * 0.045;
    if (env.assist) i.bankTarget = x * 0.85;
    else i.roll = x * 6;
    // Slipstream keeps the rudder alive at walking pace and pulls the nose left at full power.
    const wash = this.motor.running ? this.motor.speed : 0;
    i.yaw = rud * 1.5 - (env.assist ? 0 : x * 0.3 + wash * 0.12 * clamp(1.4 - v / 40));
    this.groundSteer = (rud + (env.assist ? x : 0)) * 0.5 * clamp(this.body.velocity.length() / 4);
  }

  animate(dt: number, c: Controls): void {
    this.motor.spin(dt);
    const x = c.get('stickX'), rud = c.get('rudder');
    this.model.pose(x * 20 * DEG, (this.pitchStick * 22 + c.get('trim') * 4) * DEG, rud * 25 * DEG, this.flap * 36 * DEG, this.throttle);
    if (this.grounded) this.model.roll(this.body.velocity.length() * dt);
    this.panel.update(dt, this.body, this.motor.rpm);
    this.pilot.to({ ...SEATED, lean: 0.2, leg: 1.55, knee: 0.62, foot: 0.15, legTwist: rud * 0.07 }, 10, dt);
    this.pilot.hold({ in: this.model.lever, at: this.hands[0].set(0, 0.14, 0.02), swivel: -0.3, thumb: THUMB_UP }, { in: this.model.stick, at: this.hands[1].set(0.01, 0.39, 0.035), swivel: -0.35, thumb: THUMB_UP });
  }

  override look(gaze: Gaze | null): void {
    super.look(gaze);
    this.model.inside(gaze !== null);
  }
}
