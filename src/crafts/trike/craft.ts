import { liftShare } from '@/cloth/flex';
import * as THREE from 'three';
import { feeler } from '../common/aircraft/stickControls';
import type { Controls } from '@/controls/state';
import type { ControlDef } from '@/controls/types';
import { DEG, clamp, damp, smoothstep } from '@/core/math';
import type { AeroConfig } from '@/flight/aero';
import { Instruments } from '../common/aircraft/instruments';
import { v3 } from '../common/build/materials';
import { type Grip } from '../common/pilot/pilot';
import { Microlight, SEATED, belts } from '../common/aircraft/microlight';
import type { FlightEnvironment, Gear } from '../types';
import { SEAT, TrikeModel } from './model';
import { controls } from './controls';

/** Single-surface-fast flex wing with 300 kg under it: stall 55 km/h, trim 85, top about 125. */
const WING: AeroConfig = {
  inertia: [160, 520, 420], mass: 310, area: 14.2, vRef: 23, cl0: 0.3, clAlpha: 4.2, stall: 0.3, cd0: 0.066, k: 0.058, clPlate: 1, cdPlate: 1.4,
  cySlip: 0.5, trim: 0.09, pitchStiff: 6.5, pitchDamp: 5, rollDamp: 3.8, rollStab: 0.8, yawStiff: 3.6, yawDamp: 2,
};

const breeze = new THREE.Vector3();

export class TrikeCraft extends Microlight {
  aero: AeroConfig = WING;
  gear: Gear = { kind: 'wheel', height: 0.95, soft: 1.1, firm: 2.3, limit: 4.6, maxSpeed: 34 };
  private readonly model = new TrikeModel();
  private readonly panel = new Instruments({ at: v3(-0.055, -0.215, -0.757), tilt: 0, scale: 1.2, revs: { max: 6000, step: 500, label: 'rpm ×100' } });
  private readonly thumbs = [new THREE.Vector3(), new THREE.Vector3()] as const;
  private readonly grips = [new THREE.Vector3(), new THREE.Vector3()] as const;
  /** Bar position: right and forward positive, smoothed. */
  private side = 0;
  private fore = 0;

  constructor() {
    super({ thrust: 1550, zero: 58, revs: 5500, radius: 0.84, blades: 3 }, { suit: 0x1c2a45, accent: 0xf26a1b, helmet: 0xf0efea });
    this.motor.object.position.set(0, 0.03, 1.2);
    this.pilot.root.position.copy(SEAT);
    this.pilot.worn.add(belts());
    const face = TrikeModel.panel();
    face.position.set(0, 0, -0.8);
    this.object.add(this.model.object, this.panel.object, face);
    this.feelers = [feeler(0, -0.3, -1.3), feeler(-4.6, 1.6, 1), feeler(4.6, 1.6, 1), feeler(-2.4, 1.6, 0), feeler(2.4, 1.6, 0), feeler(0, 1.6, -1.2), feeler(0, -0.6, 0.5)];
    this.view = { distance: 11, height: 2.8 };
  }

  controls(): ControlDef[] { return controls(this.free); }

  protected applyControls(dt: number, c: Controls, env: FlightEnvironment): void {
    const x = c.get('barX'), y = c.get('barY'), i = this.input;
    i.thrust = this.power(dt, c);
    // The thrust line runs below the wing, so power pushes the carriage forward and the nose up.
    i.dTrim = (y > 0 ? -y * (env.assist ? 0.1 : 0.12) : -y * (env.assist ? 0.085 : 0.2)) + (this.motor.speed - 0.6) * 0.02;
    if (env.assist && this.grounded && this.throttle > 0.4) i.dTrim += 0.07 * smoothstep(14, 18, this.body.airspeed);
    if (env.assist) i.bankTarget = x * 0.8;
    else i.roll = x * 3.6;
    i.yaw = x * 0.25;
    // On the ground the feet steer: push right to go left, so assistance follows the thumb instead.
    this.groundSteer = (env.assist ? x : c.get('pedals')) * 0.5 * clamp(this.body.velocity.length() / 4);
  }

  animate(dt: number, c: Controls): void {
    this.motor.spin(dt);
    const x = c.get('barX'), y = c.get('barY');
    this.side = damp(this.side, x, 5, dt);
    this.fore = damp(this.fore, -y, 5, dt);
    // The bar goes the opposite way of the turn: the wing tilts right, its bar swings left.
    const { wing } = this.model, bank = this.body.bank;
    this.model.tilt(0.05 + this.fore * (this.fore > 0 ? 0.105 : 0.16), -this.side * 0.14 + (this.grounded ? 0 : clamp(-bank * 0.05, -0.05, 0.05)));
    this.model.sail.update(dt, liftShare(this.body, this.aero), breeze.copy(this.body.velocity).sub(this.body.air), this.body.airspeed);
    // Left to itself the wing rocks a little in rough air.
    this.panel.update(dt, this.body, this.motor.rpm);
    if (this.grounded) this.model.roll(this.body.velocity.length() * dt);
    this.model.steer(this.grounded ? x * 25 * DEG : 0);
    this.pilot.to({ ...SEATED, lean: 0.3, leg: 1.33, knee: 0.42, foot: 0.25, straddle: 0.18, legTwist: this.grounded ? -x * 0.08 : 0 }, 10, dt);
    this.pilot.flap(this.body.air, dt);
    for (const i of [0, 1] as const) {
      this.model.barGrip(i ? 1 : -1, this.grips[i]);
    }
    const on = (i: 0 | 1): Grip => ({ in: this.object, at: this.grips[i], swivel: -0.35, thumb: this.thumbs[i].set(i ? -1 : 1, 0, 0).applyEuler(wing.rotation) });
    this.pilot.hold(on(0), on(1));
  }
}
