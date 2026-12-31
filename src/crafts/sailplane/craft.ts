import * as THREE from 'three';
import { liftShare } from '@/cloth/flex';
import { feeler } from '../common/aircraft/stickControls';
import type { Controls } from '@/controls/state';
import type { ControlDef } from '@/controls/types';
import { DEG, clamp, damp, smoothstep } from '@/core/math';
import type { AeroConfig } from '@/flight/aero';
import { shoulders, type Gaze } from '../common/pilot/gaze';
import { BaseCraft } from '../common/baseCraft';
import type { FlightEnvironment, Gear } from '../types';
import { Instruments } from '../common/aircraft/instruments';
import { SailplaneModel } from './model';
import { controls } from './controls';

/** Fibreglass 15 m class: best glide about 40 near 100 km/h. */
const GLIDER: AeroConfig = {
  inertia: [560, 2500, 2000], mass: 390, area: 10.8, vRef: 28, cl0: 0.36, clAlpha: 5.6, stall: 0.185, cd0: 0.0102, k: 0.0165, clPlate: 1, cdPlate: 1.6,
  cySlip: 0.55, trim: 0.075, pitchStiff: 9, pitchDamp: 6, rollDamp: 5.4, rollStab: 1.4, yawStiff: 5.2, yawDamp: 2.4,
};

/** Roll with a wingtip skid on the ground, measured on the model. */
const TIP_DOWN = 7.6 * DEG;
const NECK_TOP = new THREE.Vector3();
const tilt = new THREE.Euler(0, 0, 0, 'YXZ');

export class SailplaneCraft extends BaseCraft {
  aero: AeroConfig = GLIDER;
  gear: Gear = { kind: 'wheel', height: 0.6, soft: 0.9, firm: 1.9, limit: 4.2, maxSpeed: 48 };
  readonly wingtip = { lean: TIP_DOWN, rest: TIP_DOWN, held: false };
  private readonly panel = new Instruments({ at: new THREE.Vector3(0, -0.0178, -1.1318), tilt: -0.2557, wool: new THREE.Vector3(0, 0.203, -1.09) });
  private gaze: Gaze | null = null;
  private twist = 0;
  private airbrake = 0;
  /** Which wing drops when it gets too slow: 1 left, -1 right. */
  private low = 1;
  private flap = 0;
  private wheel = 1;
  private byHand = false;
  private pitchStick = 0;

  private constructor(private readonly model: SailplaneModel) {
    super();
    this.object.add(model.object, this.panel.object);
    this.feelers = [feeler(0, 0, -1.4), feeler(-7.2, 0.4, 0), feeler(7.2, 0.4, 0), feeler(-3.6, 0.2, 0), feeler(3.6, 0.2, 0), feeler(0, 0.8, 3.6)];
    this.view = { distance: 13.5, height: 2.9 };
  }

  static async load(): Promise<SailplaneCraft> { return new SailplaneCraft(await SailplaneModel.load()); }

  controls(): ControlDef[] { return controls(this.free); }

  protected applyControls(dt: number, c: Controls, env: FlightEnvironment): void {
    const x = c.get('stickX'), y = c.get('stickY'), rud = c.get('rudder'), i = this.input;
    this.airbrake = damp(this.airbrake, c.get('airbrake'), 6, dt);
    this.flap = damp(this.flap, c.get('flaps'), 4, dt);
    // Taking over by hand leaves the wheel where it is.
    if (this.free && !this.byHand) c.set('gearUp', this.wheel < 0.5 ? 1 : 0);
    this.byHand = this.free;
    this.wheel = clamp(this.wheel + ((c.or('gearUp', !this.free && this.agl > (this.wheel < 0.5 ? 60 : 120) ? 1 : 0) > 0.5) && !this.grounded ? -dt : dt) * 0.6);
    this.gear.height = this.wheel > 0.5 ? 0.6 : 0.36;
    this.pitchStick = y;
    // The full travel of the elevator reaches from inverted flight to the stall.
    const [fore, back] = env.assist ? [0.085, 0.075] : [0.2, 0.13];
    i.dTrim = (y > 0 ? y * back : y * fore) + c.get('trim') * 0.028 - this.flap * 0.012 - this.airbrake * 0.012;
    i.dCl = this.flap * 0.13 - this.airbrake * 0.2;
    i.dCd = Math.max(0, this.flap) ** 2 * 0.0035 + (this.flap < 0 ? -0.0006 : 0) + this.airbrake * 0.062 + this.wheel * 0.0022;
    const w = this.wingtip, { body } = this;
    if (!w.held) {
      // Below walking pace the ailerons have nothing to work with and one wing goes down, by its own weight.
      const bite = this.grounded || this.attached ? smoothstep(2.5, 5.5, body.airspeed) : 1;
      if (this.grounded && bite > 0.5 && Math.abs(body.bank) > 0.02) this.low = body.bank < 0 ? 1 : -1;
      w.lean = damp(w.lean, w.rest * this.low * (1 - bite), 2.2, dt);
    }
    if (this.attached) body.quaternion.setFromEuler(tilt.set(this.aero.trim * 0.6, -body.heading, w.lean));
    if (env.assist) i.bankTarget = x * 1.0;
    else i.roll = x * 4.9;
    // Ailerons drag the nose the wrong way; assistance adds matching rudder.
    i.yaw = rud * 1.25 - (env.assist ? 0 : x * 0.35);
    this.brake = Math.max(c.get('wheelBrake'), this.airbrake > 0.92 ? 0.6 : 0, this.wheel < 0.5 ? 1 : 0);
    this.groundSteer = (rud + (env.assist ? x * 0.5 : 0)) * 0.35 * clamp(this.body.airspeed / 6);
  }

  animate(dt: number, c: Controls): void {
    this.panel.update(dt, this.body);
    // Held by the crew or by the ground the wings hang as built.
    this.model.flex.update(dt, this.object, this.attached ? 0 : liftShare(this.body, this.aero));
    this.twist = damp(this.twist, this.gaze ? shoulders(this.gaze.yaw, this.reach) : 0, 9, dt);
    this.model.turn(this.twist);
    // From further off while the crew is at work.
    const crewed = this.attached || this.wingtip.held;
    this.view = { distance: crewed ? 20 : 13.5, height: crewed ? 1.6 : 2.9 };
    this.model.pose(
      c.get('stickX') * 20 * DEG,
      (this.pitchStick * 9 + c.get('trim') * 2) * DEG,
      c.get('rudder') * 26 * DEG,
      this.flap * 6 * DEG,
      this.airbrake,
      this.wheel,
    );
  }

  /** Shoulder straps are tight, but there is room to look back past the wing. */
  override get reach(): number { return 28 * DEG; }
  override look(gaze: Gaze | null): void {
    this.gaze = gaze;
    this.model.inside(gaze !== null);
  }
  override eyes(view: THREE.Quaternion, out: THREE.Vector3): THREE.Vector3 {
    const { object } = this;
    NECK_TOP.set(-Math.sin(this.twist) * 0.05, 0.12, -0.45).applyQuaternion(object.quaternion).add(object.position);
    return out.set(0, 0.115, -0.07).applyQuaternion(view).add(NECK_TOP);
  }
  override save(): Record<string, unknown> { return { wheel: this.wheel }; }
}
