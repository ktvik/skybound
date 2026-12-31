import { disposeTree, UP } from '@/core/three';
import type { Gaze } from './pilot/gaze';
import type { Pilot } from './pilot/pilot';
import * as THREE from 'three';
import type { Controls } from '@/controls/state';
import type { ControlDef } from '@/controls/types';
import { DEG, clamp, damp } from '@/core/math';
import { GRAVITY, RigidBody, neutralInput, resetAeroMemory, resetInput, stepAero, type AeroConfig } from '@/flight/aero';
import type { ChaseView, Craft, FlightEnvironment, Gear, Outcome, Posture, Touchdown, Wingtip } from '../types';

const wind = new THREE.Vector3();
const normal = new THREE.Vector3();
const tmp = new THREE.Vector3();
const side = new THREE.Vector3();
const euler = new THREE.Euler();
const target = new THREE.Quaternion();
const slopeQ = new THREE.Quaternion();
const AFT = new THREE.Vector3(0, 0, 1);

/**
 * Behaviour every craft shares: integration, ground contact, run-out and landing
 * evaluation. Subclasses supply an AeroConfig, map controls to AeroInput, and animate.
 */
export abstract class BaseCraft implements Craft {
  readonly object = new THREE.Group();
  readonly body = new RigidBody();
  readonly input = neutralInput();
  abstract aero: AeroConfig;
  abstract gear: Gear;
  readonly wingtip?: Wingtip;
  free = false;
  phase = 'flight';
  grounded = false;
  attached = false;
  posture: Posture | null = null;
  launching = false;
  touchdown: Touchdown | null = null;
  ready = 1;
  run = 0;
  view: ChaseView = { distance: 14, height: 3.5 };
  engine = 0;
  readonly size: number = 10;
  message: string | null = null;
  swap = false;
  /** Wheel or foot braking, 0..1, set by applyControls. */
  protected brake = 0;
  /** Yaw rate while on the ground, rad/s, right positive. */
  protected groundSteer = 0;
  feelers: readonly THREE.Vector4[] = [new THREE.Vector4(0, 0, 0, 0.5)];
  /** Height where the craft hangs after a collision or splashdown. */
  private restY = 0;
  protected airTime = 0;
  protected agl = 0;

  constructor() { resetAeroMemory(); }

  abstract controls(): ControlDef[];
  /** Translate control positions into `this.input`. */
  protected abstract applyControls(dt: number, c: Controls, env: FlightEnvironment): void;
  abstract animate(dt: number, c: Controls, env: FlightEnvironment): void;

  /** The person flying; crafts without one answer `look` and `eyes` themselves. */
  protected get figure(): Pilot | null { return null; }
  get reach(): number { return 35 * DEG; }
  get tilt(): number { return 80 * DEG; }
  get level(): number { return 0; }
  get helmeted(): boolean { return this.figure?.helmeted ?? false; }
  look(gaze: Gaze | null): void { this.figure?.look(gaze, this.reach); }
  eyes(view: THREE.Quaternion, out: THREE.Vector3): THREE.Vector3 { return this.figure?.eyes(view, out) ?? out.copy(this.object.position); }

  save(): Record<string, unknown> { return {}; }
  restore(_data: Record<string, unknown>): void { /* optional */ }

  step(dt: number, c: Controls, env: FlightEnvironment): void {
    const { body, input, gear } = this;
    resetInput(input);
    this.free = input.free = !env.assist;
    this.applyControls(dt, c, env);
    env.afterControls(dt);
    if (this.attached) return;
    const p = body.position;
    const ground = env.field.height(p.x, p.z);
    const water = env.field.surfaceLevel(p.x, p.z, ground);
    const floor = Math.max(ground, water);
    this.agl = p.y - floor - gear.height;
    env.weather.sample(p, this.agl, wind);

    this.move(dt, env, floor, water >= ground);
  }

  /** One step of motion. The default is a single rigid body with wheel or foot contact. */
  protected move(dt: number, env: FlightEnvironment, floor: number, wet: boolean): void {
    if (this.stopped) {
      this.settle(dt, floor);
      return;
    }
    // On the ground the attitude is held by the pilot's legs or the wheel.
    stepAero(this.body, this.aero, this.input, wind, dt, this.grounded, this.companions);
    this.airTime += dt;
    this.contact(dt, env, floor, wet);
  }

  /** Forces on other bodies that share the craft's space. */
  protected companions?: (h: number) => void;

  protected get stopped(): boolean {
    const o = this.touchdown?.outcome;
    return o === 'crash' || o === 'water' || o === 'tree';
  }

  collide(what: 'tree' | 'building'): void {
    if (this.stopped) return;
    const { velocity, position } = this.body;
    const speed = velocity.length();
    // A soft wing at low speed ends up hanging in the branches.
    const caught = what === 'tree' && this.gear.kind === 'feet' && speed < 17;
    this.touchdown = { sink: Math.max(0, -velocity.y), speed, outcome: caught ? 'tree' : 'crash' };
    this.restY = position.y - 0.8;
    velocity.multiplyScalar(0.25);
  }

  protected contact(dt: number, env: FlightEnvironment, floor: number, wet: boolean): void {
    const { body, gear } = this;
    const p = body.position, v = body.velocity;
    if (p.y > floor + gear.height) {
      if (this.grounded && p.y > floor + gear.height + 0.05) {
        this.grounded = false;
        this.airTime = 0;
      }
      return;
    }
    if (!wet) env.field.normal(p.x, p.z, normal);
    else normal.copy(UP);
    const vn = v.dot(normal);
    if (!this.grounded && this.airTime > 1.2) this.evaluate(-vn, wet);
    if (this.stopped) return;
    this.grounded = true;
    p.y = floor + gear.height;
    if (vn < 0) v.addScaledVector(normal, -vn);

    // Rolling resistance along the nose, strong grip sideways.
    const f = body.forward;
    f.addScaledVector(normal, -f.dot(normal)).normalize();
    side.crossVectors(f, normal);
    const vs = v.dot(side), vf = v.dot(f);
    const grip = gear.kind === 'wheel' ? 9 : 5;
    v.addScaledVector(side, -vs * Math.min(1, grip * dt));
    let mu = gear.kind === 'skid' ? 0.4 : gear.kind === 'wheel' ? 0.018 + this.brake * 0.32 : this.run > 0 ? 0.02 : 0.42 + this.brake * 0.2;
    if (gear.kind === 'feet' && this.run <= 0 && vf < 1) mu = 1.2; // standing still on a slope
    const drop = mu * GRAVITY * normal.y * dt;
    v.addScaledVector(f, -Math.sign(vf) * Math.min(Math.abs(vf), drop));
    if (this.run > 0 && vf < 7.4) v.addScaledVector(f, this.run * 4.2 * dt * clamp((7.4 - vf) / 2));

    // Ease towards a wings-level attitude aligned with the slope.
    const heading = body.heading + this.groundSteer * dt;
    euler.set(0, -heading, 0);
    target.setFromEuler(euler);
    slopeQ.setFromUnitVectors(UP, normal);
    target.premultiply(slopeQ);
    if (gear.kind === 'feet') {
      // The wing flies at its own angle above the runner.
      const air = tmp.copy(v).sub(wind);
      const path = Math.atan2(air.y, Math.max(Math.hypot(air.x, air.z), 0.5));
      euler.set(path + this.aero.trim + 0.03, -heading, 0, 'YXZ');
      target.setFromEuler(euler);
      euler.order = 'XYZ';
    } else {
      if (gear.kind === 'wheel') euler.set(this.aero.trim * 0.6 + this.input.dTrim * clamp(body.airspeed / this.aero.vRef) * 0.7, 0, 0);
      else euler.set(0, 0, 0);
      target.multiply(slopeQ.setFromEuler(euler));
      if (this.wingtip) target.multiply(slopeQ.setFromAxisAngle(AFT, this.wingtip.lean));
    }
    body.quaternion.slerp(target, 1 - Math.exp(-dt * 7));
    body.omega.set(0, 0, 0);
  }

  protected evaluate(sink: number, water: boolean): void {
    const { body, gear } = this;
    const speed = body.velocity.length();
    const tilt = Math.abs(body.bank);
    let outcome: Outcome;
    if (water) outcome = sink > 9 ? 'crash' : 'water';
    else if (sink > gear.limit || speed > gear.maxSpeed || tilt > 55 * DEG) outcome = 'crash';
    else if (sink > gear.firm || speed > gear.maxSpeed * 0.85) outcome = 'hard';
    else outcome = sink > gear.soft ? 'good' : 'perfect';
    this.touchdown = { sink, speed, outcome };
  }

  /** Slide to a stop after a crash or ditching. */
  protected settle(dt: number, floor: number): void {
    const { body, gear } = this;
    body.velocity.multiplyScalar(Math.exp(-dt * 3));
    body.velocity.y = 0;
    body.position.addScaledVector(body.velocity, dt);
    if (this.touchdown?.outcome === 'tree') {
      body.position.y = damp(body.position.y, Math.max(this.restY, floor + gear.height), 2, dt);
      body.airspeed = damp(body.airspeed, 0, 3, dt);
      this.engine = 0;
      return;
    }
    const rest = floor + (this.touchdown?.outcome === 'water' ? Math.min(gear.height, 0.4) : gear.height * 0.55);
    body.position.y = damp(body.position.y, rest, 6, dt);
    body.airspeed = damp(body.airspeed, 0, 3, dt);
    this.engine = 0;
  }

  dispose(): void {
    this.body.space.dispose();
    disposeTree(this.object);
  }
}
