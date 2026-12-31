import * as THREE from 'three';
import { clamp, lerp, smoothstep } from '@/core/math';
import { Space, type Body } from '@/physics/space';

/**
 * Flight model for crafts without a canopy: lift and drag polars that stay valid through
 * the stall, plus stability derivatives given as angular accelerations at a reference
 * speed. They become forces and torques on a rigid body in Rapier, which integrates the
 * motion. A craft is described by numbers, not code.
 *
 * Body axes follow three.js: forward -Z, right +X, up +Y.
 */
export interface AeroConfig {
  /** All-up mass, kg. */
  mass: number;
  /** Moments of inertia about right, up and back axes, kg m2. */
  inertia: readonly [number, number, number];
  /** Reference area, m2. */
  area: number;
  /** Speed at which the moment coefficients below apply, m/s. */
  vRef: number;
  cl0: number;
  clAlpha: number;
  /** Angle of attack where the wing stalls, rad. */
  stall: number;
  cd0: number;
  /** Induced drag factor: CD = cd0 + k * CL^2. */
  k: number;
  /** Flat-plate behaviour after the stall. */
  clPlate: number;
  cdPlate: number;
  /** Side force per radian of slip. */
  cySlip: number;
  /** Angle of attack flown hands-off, rad. */
  trim: number;
  pitchStiff: number;
  pitchDamp: number;
  rollDamp: number;
  /** Rolls away from a slip: dihedral, or pendulum stability under a canopy. */
  rollStab: number;
  yawStiff: number;
  yawDamp: number;
}

/** Everything the controls can change, rewritten every step by the craft. */
export interface AeroInput {
  /** Shift of trimmed angle of attack, rad. */
  dTrim: number;
  /** Angular acceleration at vRef, rad/s2. Positive = right. */
  roll: number;
  yaw: number;
  dCl: number;
  dCd: number;
  /** Extra drag area in any direction, m2 (drogue, reserve). */
  dragArea: number;
  /** Scales wing area (canopy inflation, folded tips). */
  areaScale: number;
  /** Newtons along body forward. */
  thrust: number;
  /** Extra force in world axes, N (tow rope). */
  force: THREE.Vector3;
  /** Extra torque in world axes, N m (rotor head). */
  torque: THREE.Vector3;
  /** Wings-level assistance, rad/s2 per rad of bank. */
  level: number;
  /** Assisted flight: hold this bank (rad, right positive) instead of a roll rate. */
  bankTarget: number | null;
  /** Flown without help: leave out what only makes sense near level flight. */
  free: boolean;
}

export const neutralInput = (): AeroInput => ({
  dTrim: 0, roll: 0, yaw: 0, dCl: 0, dCd: 0, dragArea: 0, areaScale: 1, thrust: 0, force: new THREE.Vector3(), torque: new THREE.Vector3(), level: 0, bankTarget: null, free: false,
});

export function resetInput(i: AeroInput): void {
  i.dTrim = i.roll = i.yaw = i.dCl = i.dCd = i.dragArea = i.thrust = i.level = 0;
  i.areaScale = 1;
  i.bankTarget = null;
  i.force.set(0, 0, 0);
  i.torque.set(0, 0, 0);
}

export const GRAVITY = 9.81;
/** ISA density, kg/m3. */
export const airDensity = (altitude: number): number => 1.225 * Math.exp(-Math.max(altitude, 0) / 9200);

/** The craft itself: a Rapier body plus flight telemetry. Everything else in `space` hangs on it. */
export class RigidBody {
  readonly space = new Space(GRAVITY);
  readonly core: Body = this.space.body({ mass: 1, inertia: [1, 1, 1] });
  readonly position = new THREE.Vector3();
  readonly velocity = new THREE.Vector3();
  readonly quaternion = new THREE.Quaternion();
  /** Body rates, rad/s. x = pitch up, y = yaw left, z = roll left. */
  readonly omega = new THREE.Vector3();
  // Telemetry from the latest step.
  airspeed = 0;
  alpha = 0;
  beta = 0;
  gForce = 1;
  stalled = 0;
  readonly air = new THREE.Vector3();

  /** Hand the state below to the engine; launches and ground contact edit it directly. */
  sync(): void {
    const { core } = this;
    core.position.copy(this.position);
    core.quaternion.copy(this.quaternion);
    core.velocity.copy(this.velocity);
    core.spin.copy(this.omega).applyQuaternion(this.quaternion);
    this.space.write(core);
  }
  /** Read the state back after the engine has moved it. */
  fetch(): void {
    const { core } = this;
    this.position.copy(core.position);
    this.quaternion.copy(core.quaternion);
    this.velocity.copy(core.velocity);
    core.toLocal(this.omega.copy(core.spin));
  }

  get forward(): THREE.Vector3 { return new THREE.Vector3(0, 0, -1).applyQuaternion(this.quaternion); }
  get up(): THREE.Vector3 { return new THREE.Vector3(0, 1, 0).applyQuaternion(this.quaternion); }
  /** Bank to the right, rad. */
  get bank(): number {
    const r = new THREE.Vector3(1, 0, 0).applyQuaternion(this.quaternion);
    return Math.atan2(-r.y, this.up.y);
  }
  get pitch(): number { return Math.asin(clamp(this.forward.y, -1, 1)); }
  /** How fast it turns about the vertical, rad/s, left positive. */
  get spin(): number { return this.omega.dot(new THREE.Vector3(0, 1, 0).applyQuaternion(this.quaternion.clone().invert())); }
  /** Compass heading, rad; 0 = -Z. */
  get heading(): number { const f = this.forward; return Math.atan2(f.x, -f.z); }
}

const vb = new THREE.Vector3();
const lift = new THREE.Vector3();
const drag = new THREE.Vector3();
const total = new THREE.Vector3();
const moment = new THREE.Vector3();
const inv = new THREE.Quaternion();
const before = new THREE.Quaternion();
let lastV = 0;

function liftCoefficient(c: AeroConfig, alpha: number, stalled: number): number {
  return lerp(c.cl0 + c.clAlpha * alpha, c.clPlate * Math.sin(2 * alpha), stalled);
}

/**
 * Advance one fixed step. `wind` is the local air velocity. Attitude is left alone while `held`.
 * `extra` loads whatever else shares the space, such as a canopy that was cut away.
 */
export function stepAero(b: RigidBody, c: AeroConfig, input: AeroInput, wind: THREE.Vector3, dt: number, held = false, extra?: (h: number) => void): void {
  inv.copy(b.quaternion).invert();
  b.air.copy(b.velocity).sub(wind);
  vb.copy(b.air).applyQuaternion(inv);
  const v = b.air.length();
  const sv = Math.max(v, 0.01);
  const alpha = Math.atan2(-vb.y, -vb.z);
  const beta = Math.asin(clamp(vb.x / sv, -1, 1));
  const stalled = smoothstep(c.stall, c.stall + 0.13, Math.abs(alpha));
  const cl = liftCoefficient(c, alpha, stalled) + input.dCl * (1 - stalled);
  const sa = Math.sin(alpha);
  const cd = c.cd0 + input.dCd + lerp(c.k * cl * cl, c.cdPlate * sa * sa, stalled) + c.cySlip * 0.35 * beta * beta;
  const q = 0.5 * airDensity(b.position.y) * v * v;
  const qS = q * c.area * input.areaScale;

  drag.copy(vb).multiplyScalar(-1 / sv);
  // Lift acts at right angles to the airflow, in the plane of symmetry.
  lift.set(0, -vb.z, vb.y);
  if (lift.lengthSq() > 1e-6) lift.normalize();
  total.set(0, 0, 0)
    .addScaledVector(lift, qS * cl)
    .addScaledVector(drag, qS * cd + q * input.dragArea);
  total.x -= qS * c.cySlip * beta;
  total.z -= input.thrust;
  // Structure and lines give a little; keep opening shocks survivable.
  const limit = c.mass * GRAVITY * 7;
  if (total.length() > limit) total.setLength(limit);
  b.gForce = total.length() / (c.mass * GRAVITY);
  // How fast the flight path itself curves in the plane of symmetry, rad/s: what a loop is made of.
  const curve = clamp((total.y / c.mass - GRAVITY * b.up.y) / Math.max(v, 8), -1.2, 1.2);
  total.applyQuaternion(b.quaternion).add(input.force);
  if (b.core.mass !== c.mass) b.core.setMass({ mass: c.mass, inertia: c.inertia });
  b.sync();
  const { core, space } = b;
  const go = (torque?: THREE.Vector3): void => {
    space.step(dt, extra ? 4 : 1, (h) => {
      core.push(total);
      if (torque) core.torque.add(torque);
      extra?.(h);
    });
    b.fetch();
  };

  const accel = lastV > 0 ? (v - lastV) / dt : 0;
  lastV = v;
  b.airspeed = v;
  b.alpha = alpha;
  b.beta = beta;
  b.stalled = stalled;
  if (held) {
    before.copy(b.quaternion);
    go();
    b.quaternion.copy(before);
    b.omega.set(0, 0, 0);
    return;
  }

  const s = Math.min(v / c.vRef, 2.2);
  const Q = s * s;
  const ca = Math.max(0, Math.cos(alpha));
  // Pitch up slightly while accelerating: damps the slow porpoising of efficient wings.
  const phugoid = input.free ? 0 : clamp((accel / GRAVITY) * 0.22, -0.06, 0.06) * (1 - stalled);
  const w = b.omega;
  const damping = Math.max(s, 0.25);
  const bank = b.bank;
  const cb = Math.max(Math.cos(bank), 0.35);
  // A banked turn needs a steady nose-up rate; only damp what differs from it.
  // Flown freely the path can curve at any attitude, so there the rate comes from the lift itself, and the
  // tail feels a part of it: the stick asks for an angle of attack, and gets it in a loop as in a turn.
  // Bank says nothing with the nose straight up or down, so in a loop or a steep dive it fades out.
  const flat = input.free ? Math.max(0, 1 - b.forward.y ** 2) : 1;
  const turnRate = input.free ? curve * 0.8 * ca : (GRAVITY / Math.max(v, 5)) * (Math.sin(bank) ** 2) / cb * ca;
  const load = input.bankTarget === null ? 0 : 0.035 * (1 / cb - 1);
  const pitch = Q * c.pitchStiff * Math.sin(c.trim + input.dTrim + phugoid + load - alpha) - damping * c.pitchDamp * (w.x - turnRate);
  const hold = input.bankTarget === null ? 0 : clamp((input.bankTarget - bank) * 6, -4.5, 4.5);
  const rollRight = Q * (input.roll + hold - c.rollStab * beta) + damping * c.rollDamp * w.z - input.level * bank;
  const yawRight = Q * (input.yaw + c.yawStiff * beta * ca * ca) + damping * c.yawDamp * (w.y + (GRAVITY / Math.max(v, 5)) * Math.sin(bank) * ca * flat);
  // Angular accelerations times inertia are the aerodynamic moments.
  go(moment.set(pitch * c.inertia[0], -yawRight * c.inertia[1], -rollRight * c.inertia[2]).applyQuaternion(b.quaternion).add(input.torque));
}

export const resetAeroMemory = (): void => { lastV = 0; };
