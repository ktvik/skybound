import * as THREE from 'three';
import type { Controls } from '@/controls/state';
import type { ControlDef } from '@/controls/types';
import { clamp, damp, lerp } from '@/core/math';
import type { AeroConfig } from '@/flight/aero';
import type { CanopySpec } from '@/flight/canopy/canopy';
import { PARAGLIDER } from '../common/canopy/canopies';
import { CanopyCraft, handles } from '../common/canopy/canopyCraft';
import type { CanopyStyle } from '../common/canopy/canopyMesh';
import { CARABINERS, buildHarness } from '../common/canopy/container';
import { Pilot, POSES, RIG } from '../common/pilot/pilot';
import type { FlightEnvironment, Gear } from '../types';
import { Paramotor } from './model/paramotor';
import { controls } from './controls';

/** Pilot and harness falling without a wing: feet first, about 200 km/h at the end. */
const FALLING: AeroConfig = {
  mass: 92.8, inertia: [9, 4, 9], area: 0.62, vRef: 50, cl0: 0, clAlpha: 0.3, stall: 0.3, cd0: 0.5, k: 0.3, clPlate: 0.3, cdPlate: 0.9,
  cySlip: 0.3, trim: 1.5, pitchStiff: 3, pitchDamp: 3, rollDamp: 4, rollStab: 2, yawStiff: 0.6, yawDamp: 2,
};
/** Static thrust of the paramotor, N. */
const POWER = 450;
const ORANGE = 0xe85a14, NAVY = 0x16263a, CREAM = 0xf1eee4;

const STYLE: CanopyStyle = {
  cells: 46, riser: 0.46,
  // Sheathed main lines, thinner above the fork, as school and leisure wings have them; one colour to each row.
  gauge: [0.00185, 0.0012, 0.00185, 0.001], dye: [0xc22a1c, 0xd9a21a, 0x2b57a8, 0xe0701c],
  // Chevron: cream leading edge, orange body, navy tips.
  pattern: (s, c, top) => {
    const a = Math.abs(s);
    if (!top) return a > 0.72 ? NAVY : CREAM;
    const v = c + a * 0.62;
    return v < 0.3 ? CREAM : v < 0.36 ? NAVY : a > 0.74 ? NAVY : v > 0.92 && v < 1 ? CREAM : ORANGE;
  },
};

export class ParagliderCraft extends CanopyCraft {
  aero: AeroConfig;
  gear: Gear = { kind: 'feet', height: RIG.stance, soft: 1.4, firm: 2.8, limit: 5.2, maxSpeed: 16 };
  readonly kites = true;
  private readonly spec: CanopySpec;
  private readonly motor: Paramotor | null;
  private stride = 0;
  /** Set when a saved flight continues in the air. */
  private airborne = false;

  constructor(powered: boolean) {
    super(new Pilot({ suit: 0x2c3a4a, accent: 0xe85a14, helmet: 0xf3f3ef }), CARABINERS, 0.6);
    this.aero = powered ? { ...FALLING, mass: 118, inertia: [13, 6, 13] } : FALLING;
    // A heavier pilot flies the next size up.
    this.spec = powered ? { ...PARAGLIDER, span: 11.9, rootChord: 2.95, tipChord: 0.92, fabric: 5.6, airMass: 10 } : PARAGLIDER;
    this.body.core.setMass({ mass: this.aero.mass, inertia: this.aero.inertia });
    // Legs and lap are ahead of the hips, so the point he balances about is too.
    this.pilot.root.position.z = 0.07;
    this.ready = 0;
    this.pilot.worn.add(buildHarness(ORANGE, powered));
    this.motor = powered ? new Paramotor() : null;
    if (this.motor) {
      this.motor.object.position.set(0, 0.24, 0.42);
      this.pilot.worn.add(this.motor.object);
      this.rig.dragArea = 0.75;
    }
    this.view = { distance: 15, height: 4.2 };
  }

  controls(): ControlDef[] {
    if (this.rig.round) return [];
    if (this.released) return [{ id: 'reserve', widget: 'press', label: 'control.reserve', tone: 'danger', keys: { inc: ['KeyR', 'Space'] } }];
    return controls(this.free, !!this.motor);
  }

  /** The wing is laid out the first time the ground beneath is known. */
  private rigUp(env: FlightEnvironment): void {
    if (this.rig.main || this.released) return;
    this.pilot.to(this.airborne ? POSES.seated : POSES.stand, Infinity, 0);
    this.rig.legs.heading = this.body.heading;
    this.wear(this.spec, STYLE, this.airborne ? 'fly' : env.field);
    if (this.airborne) return;
    // Let it settle on the grass before anyone looks.
    const p = this.body.position, normal = env.field.normal(p.x, p.z, new THREE.Vector3());
    for (let i = 0; i < 120; i++) {
      this.rig.prepare(1 / 120, env.weather, env.field, 0);
      this.hands.update(1 / 120, this.rig, { left: 0, right: 0, weight: 0, assist: false, kiting: false, waiting: true });
      this.rig.step(1 / 120, env.field.height(p.x, p.z), normal);
    }
  }

  protected commands(c: Controls): { left: number; right: number; weight: number } {
    const [l, r] = handles(c), brakes = c.on('holdRear') ? 0 : 1;
    return { left: Math.max(l, c.get('brakeL') * brakes), right: Math.max(r, c.get('brakeR') * brakes), weight: c.get('weight') };
  }

  protected applyControls(dt: number, c: Controls, env: FlightEnvironment): void {
    this.rigUp(env);
    if (this.motor) {
      if (c.on('engine') && !this.touchdown && !this.released) this.engine = this.motor.rpm;
      else this.engine = damp(this.engine, 0, 3, dt);
      this.rig.thrust = this.released ? 0 : Math.max(0, this.motor.rpm - 0.22) / 0.78 * POWER;
      this.rig.torque = this.rig.thrust * 0.035;
    }
    if (c.consume('cutaway') && !this.grounded && !this.released) this.cutaway();
    if (c.consume('reserve') && !this.grounded && !this.rig.round) this.pullReserve();
    const wing = this.rig.main;
    if (!wing) return;
    if (this.needsRelay(dt)) {
      this.dropMain();
      this.rigUp(env);
      this.message = 'message.relay';
      return;
    }
    this.groundSteer = (c.get('brakeR') - c.get('brakeL') + c.get('steerX')) * 0.8 + c.get('weight') * 0.4;
    this.steer(dt, c, env);
    const speed = Math.max(c.get('speed'), -c.get('steerY') * 0.8), trim = c.get('trimmer'), lift = this.hands.lift;
    wing.ears = damp(wing.ears, c.on('ears') ? 1 : 0, 2.5, dt);
    // Manoeuvres from a safety course: one side pulled in by its A lines, and the B lines pulled down.
    wing.tuck.forEach((v, k) => { wing.tuck[k as 0 | 1] = damp(v, c.on(k ? 'tuckR' : 'tuckL') ? 1 : 0, 5, dt); });
    wing.parachutal = damp(wing.parachutal, c.on('bStall') ? 1 : 0, c.on('bStall') ? 3 : 5, dt);
    // Speed bar shortens the front risers; open trimmers lengthen the rear ones.
    const rear = c.on('holdRear') ? [c.get('brakeL'), c.get('brakeR')] : [0, 0];
    for (const [side, p] of wing.pull.entries()) this.spec.accelerate.forEach((a, row) => { p[row as 0 | 1 | 2] = a * speed + [0.16, 0.04, 0][row]! * lift - [0, 0.012, 0.035][row]! * trim + [0, 0.05, 0.15][row]! * rear[side]!; });
  }

  protected openReserve(): void {
    this.throwRound();
    this.phase = 'reserve';
    // Feet together and roll: a round reserve comes down at five to six metres per second.
    this.gear = { ...this.gear, soft: 4, firm: 6.2, limit: 8 };
    this.message = 'message.reserve';
  }

  animate(dt: number, c: Controls, env: FlightEnvironment): void {
    this.rigUp(env);
    this.motor?.update(dt, c.on('engine') && this.engine >= 0 && !this.released, c.get('throttle'));
    const up = this.grounded || this.attached, { rig } = this;
    const pose = up ? { ...POSES.stand, arm: lerp(0.5, 2.2, this.ready), elbow: 0.7 } : rig.main ? POSES.seated : { ...POSES.hanging, arm: rig.round ? 2.2 : 0.9 };
    this.pilot.to(pose, up ? 9 : 3.2, dt);
    this.pilot.flap(this.body.air, dt);
    const ground = Math.hypot(this.body.velocity.x, this.body.velocity.z);
    if (up && ground > 0.4) {
      this.stride += dt * (4 + ground * 1.5);
      this.pilot.runCycle(this.stride, clamp(ground / 4));
    }
    this.drape(dt);
  }

  override save(): Record<string, unknown> { return { released: this.released }; }
  override restore(d: Record<string, unknown>): void {
    this.airborne = true;
    if (d.released) { this.released = true; this.phase = 'freefall'; this.pullReserve(); }
  }
}
