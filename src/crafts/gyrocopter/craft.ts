import * as THREE from 'three';
import { feeler } from '../common/aircraft/stickControls';
import type { Controls } from '@/controls/state';
import type { ControlDef } from '@/controls/types';
import { clamp, damp } from '@/core/math';
import type { AeroConfig } from '@/flight/aero';
import { Rotor } from '@/flight/rotor';
import type { Gaze } from '../common/pilot/gaze';
import { Instruments } from '../common/aircraft/instruments';
import { v3 } from '../common/build/materials';
import { THUMB_UP } from '../common/pilot/pilot';
import { Microlight, SEATED, belts } from '../common/aircraft/microlight';
import type { FlightEnvironment, Gauge, Gear, StartStep } from '../types';
import { GyroModel, HUB, ROTOR_RADIUS, SEAT } from './model';
import { controls } from './controls';

/** Fuselage and tail only; the rotor does the lifting. */
const BODY: AeroConfig = {
  inertia: [390, 520, 150], mass: 430, area: 2, vRef: 28, cl0: 0, clAlpha: 0.7, stall: 0.6, cd0: 0.15, k: 0, clPlate: 0.5, cdPlate: 1.6,
  cySlip: 1.3, trim: 0, pitchStiff: 3.2, pitchDamp: 2.4, rollDamp: 0.9, rollStab: 0, yawStiff: 4.5, yawDamp: 2.4,
};
/** Safe to go, revs per minute. */
const READY = 200;
/** Rotor head: neutral tilt back and full stick travel, rad. */
const NEUTRAL = 0.075, TRAVEL_BACK = 0.12, TRAVEL_FORE = 0.085, TRAVEL_SIDE = 0.13;

const axis = new THREE.Vector3(), force = new THREE.Vector3(), arm = new THREE.Vector3(), air = new THREE.Vector3(), rate = new THREE.Vector3();

export class GyrocopterCraft extends Microlight {
  aero: AeroConfig = BODY;
  gear: Gear = { kind: 'wheel', height: 0.95, soft: 1.3, firm: 2.7, limit: 5, maxSpeed: 36 };
  readonly rotor = new Rotor({ radius: ROTOR_RADIUS, solidity: 0.4, pitch: 0.062, slope: 5.8, drag: 0.0105, inertia: 160 });
  private readonly model = new GyroModel();
  private readonly panel = new Instruments({ at: v3(-0.05, -0.11, -1.262), tilt: 0, scale: 1.35, revs: { max: 500, step: 50, label: 'rotor ×100' } });
  private readonly hands = [new THREE.Vector3(), new THREE.Vector3()] as const;
  private spinning = false;
  private tiltBack = NEUTRAL;
  private tiltRight = 0;
  private blowBack = 0;
  /** Speed held for the pilot when flying with assistance, m/s. */
  private hold = 27;

  constructor() {
    super({ thrust: 2640, zero: 69, revs: 5500, radius: 0.86, blades: 3 }, { suit: 0x24282e, accent: 0xf2b412, helmet: 0x16181c });
    this.motor.object.position.set(0, 0.03, 1.38);
    this.pilot.root.position.copy(SEAT);
    this.pilot.worn.add(belts());
    this.object.add(this.model.object, this.panel.object);
    this.feelers = [feeler(0, -0.3, -1.6, 0.4), feeler(-3.9, 1.8, 0.2, 0.4), feeler(3.9, 1.8, 0.2, 0.4), feeler(0, 1.8, -3.8, 0.4), feeler(0, 1.6, 3.6, 0.4), feeler(0, 0, 2.5, 0.4)];
    this.view = { distance: 11.5, height: 2.9 };
  }

  override get gauge(): Gauge { return { label: 'hud.rotor', value: Math.round(this.rotor.rpm / 5) * 5, unit: 'rpm' }; }

  override readonly startSteps: readonly StartStep[] = [
    ...this.engineStart,
    { label: 'action.preRotate', hint: 'hint.preRotate', mode: 'hold', press: (on) => { this.spinning = on; }, done: () => this.rotor.rpm >= READY },
  ];

  controls(): ControlDef[] { return controls(this.free); }

  protected applyControls(dt: number, c: Controls, env: FlightEnvironment): void {
    const x = c.get('stickX'), y = c.get('stickY'), rud = c.get('rudder'), { body, input: i, rotor } = this;
    i.thrust = this.power(dt, c);
    const q = body.quaternion, v = body.airspeed;
    rate.copy(body.omega); // x pitch up, z roll left

    let back = NEUTRAL + (y > 0 ? y * TRAVEL_BACK : y * TRAVEL_FORE), right = x * TRAVEL_SIDE;
    if (!env.assist) back += c.get('trim') * 0.03;
    if (env.assist) {
      if (this.attached) back = NEUTRAL;
      // On the run the stick belongs fully back, so the air can get at the rotor.
      else if (this.grounded) back = NEUTRAL + TRAVEL_BACK * (this.throttle > 0.3 ? 1 : 0);
      else {
        // Stick sets speed and bank; the rotor head is moved as a pilot would to get there.
        const want = this.hold - y * (y > 0 ? 16 : 29);
        const nose = clamp((v - want) * 0.022, -0.36, 0.2) + clamp(this.throttle - 0.55, -0.55, 0.45) * 0.1;
        back = NEUTRAL + clamp((nose - body.pitch) * 0.55 - rate.x * 0.22, -TRAVEL_FORE, TRAVEL_BACK);
        right = clamp((x * 0.75 - body.bank) * 0.32 + rate.z * 0.14, -TRAVEL_SIDE, TRAVEL_SIDE);
      }
    }
    this.tiltBack = damp(this.tiltBack, back, 12, dt);
    this.tiltRight = damp(this.tiltRight, right, 12, dt);

    // The disc is blown back by forward speed and lags behind when the body turns, which steadies everything.
    this.blowBack = 0.19 * Math.min(rotor.advance, 0.6);
    const lag = rotor.omega > 8 ? 3.2 / rotor.omega : 0;
    const b = this.tiltBack + this.blowBack - lag * rate.x, r = this.tiltRight + lag * rate.z;
    axis.set(Math.sin(r), 1, Math.sin(b)).normalize().applyQuaternion(q);
    air.copy(this.attached ? air.set(0, 0, 0) : body.air);
    const drive = this.spinning && this.attached && this.motor.running ? 620 * clamp(1.25 - rotor.rpm / 330) : 0;
    rotor.step(dt, axis, air, body.position.y, drive);
    rotor.force(force);
    if (this.stopped) { rotor.omega *= Math.exp(-dt); return; }
    i.force.add(force);
    i.torque.crossVectors(arm.copy(HUB).applyQuaternion(q), force);
    // Slipstream over the rudder; its own weight keeps the pendulum upright.
    i.yaw = rud * (1.7 + 1.2 * this.motor.speed * clamp(2 - v / 14)) * (v < 20 ? clamp(20 / Math.max(v, 5), 1, 3) : 1);
    this.groundSteer = (rud + (env.assist ? x : 0)) * 0.55 * clamp(body.velocity.length() / 4);
    // Pulling the disc back brakes the roll-out.
    if (this.grounded && this.throttle < 0.05) this.brake = Math.max(this.brake, 0.12);
  }

  override look(gaze: Gaze | null): void {
    super.look(gaze);
    this.model.inside(gaze !== null);
  }

  animate(dt: number, c: Controls): void {
    this.motor.spin(dt);
    const x = c.get('stickX'), y = c.get('stickY'), rud = c.get('rudder');
    this.model.pose((this.tiltRight / TRAVEL_SIDE) * 0.8 + x * 0.2, ((this.tiltBack - NEUTRAL) / TRAVEL_BACK) * 0.8 + y * 0.2, rud, this.throttle,
      this.tiltRight, this.tiltBack, this.blowBack, this.rotor.angle, this.rotor.omega);
    if (this.grounded) this.model.roll(this.body.velocity.length() * dt);
    this.panel.update(dt, this.body, this.rotor.rpm);
    this.pilot.to({ ...SEATED, lean: 0.26, leg: 1.4, knee: 0.55, foot: 0.2, legTwist: rud * 0.08 }, 10, dt);
    this.pilot.flap(this.body.air, dt);
    this.pilot.hold({ in: this.model.lever, at: this.hands[0].set(0, 0.16, 0.02), swivel: -0.3, thumb: THUMB_UP }, { in: this.model.stick, at: this.hands[1].set(0.01, 0.47, 0.07), swivel: -0.3, thumb: THUMB_UP });
  }

  override save(): Record<string, unknown> { return { ...super.save(), rotor: this.rotor.omega }; }
  override restore(d: Record<string, unknown>): void { super.restore(d); this.rotor.omega = Number(d.rotor) || 36; }
}
