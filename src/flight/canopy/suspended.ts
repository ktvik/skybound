import * as THREE from 'three';
import { UP } from '@/core/three';
import { clamp, damp } from '@/core/math';
import { airDensity, type RigidBody } from '../aero';
import type { Weather } from '../weather';
import type { HeightField } from '@/world/heightField';
import { Canopy, type CanopySpec } from './canopy';
import { Legs } from './legs';
import { RoundReserve } from './roundReserve';

const SUBSTEPS = 4;
const F = new THREE.Vector3(), P = new THREE.Vector3(), up = new THREE.Vector3(), normal = new THREE.Vector3(0, 1, 0);
const across = new THREE.Vector3(), ahead = new THREE.Vector3();

type Air = Pick<Weather, 'sample'>;
type Ground = Pick<HeightField, 'height' | 'normal'>;

/**
 * Pilot and wings as separate bodies joined only by lines. Owns whatever hangs in the
 * craft's Rapier space besides the pilot: the main canopy, a reserve, and a canopy that
 * has been cut away and drifts off on its own.
 */
export class Suspended {
  main: Canopy | null = null;
  round: RoundReserve | null = null;
  readonly loose: Canopy[] = [];
  readonly legs = new Legs();
  /** Drag area of pilot and harness, m2. */
  dragArea = 0.42;
  /** Engine push along the pilot's nose, N, and where it acts. */
  thrust = 0;
  readonly thrustAt = new THREE.Vector3(0, 0.2, 0.3);
  /** Reaction torque of the propeller, N m. */
  torque = 0;
  touching = false;
  /** Wing direction from the pilot in his heading frame: lean to the right, rad. */
  bank = 0;
  /** 0 on the ground behind, PI/2 overhead, more when ahead. */
  elevation = Math.PI / 2;
  bankRate = 0;
  elevationRate = 0;
  private readonly wind = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()] as const;
  readonly air = new THREE.Vector3();

  constructor(private readonly body: RigidBody) {}

  get hanging(): boolean { return this.main !== null || this.round !== null; }

  /** A canopy in the pilot's space, its risers clipped on. */
  private rig(spec: CanopySpec, anchors: readonly [THREE.Vector3, THREE.Vector3]): Canopy {
    this.body.sync();
    const c = new Canopy(spec, this.body.space);
    c.anchors.forEach((a, i) => a.copy(anchors[i]!));
    return c;
  }

  /** A wing already flying (tilt 0) or standing on the ground behind the pilot. */
  attach(spec: CanopySpec, anchors: readonly [THREE.Vector3, THREE.Vector3], tilt = 0, pressure = 1): Canopy {
    const c = this.rig(spec, anchors);
    c.place(this.body.core, tilt, pressure, this.body.core.quaternion);
    this.main = c;
    this.watch(0);
    return c;
  }

  /** A wing laid out flat on the ground behind the pilot, lines slack. */
  layOut(spec: CanopySpec, anchors: readonly [THREE.Vector3, THREE.Vector3], ground: Ground): Canopy {
    const c = this.rig(spec, anchors);
    c.layOut(this.body.core, ground);
    this.main = c;
    this.watch(0);
    return c;
  }

  /** Main canopy leaving its bag into the airflow. */
  deploy(spec: CanopySpec, anchors: readonly [THREE.Vector3, THREE.Vector3]): Canopy {
    const c = this.rig(spec, anchors);
    c.spread = 0.12;
    c.pay = 0.2;
    // The bag trails straight downstream; the span keeps the pilot's left and right.
    up.copy(this.body.air).negate().normalize();
    across.set(1, 0, 0).applyQuaternion(this.body.quaternion);
    across.addScaledVector(up, -across.dot(up)).normalize();
    ahead.crossVectors(across, up);
    const frame = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(across, up, ahead));
    c.place(this.body.core, 0, 0, frame);
    this.main = c;
    return c;
  }

  /** Release the main canopy. It keeps flying, unloaded, until it is out of the way. */
  cut(): void {
    if (!this.main) return;
    this.main.attached = false;
    this.main.age = 0;
    this.loose.push(this.main);
    this.main = null;
  }

  throwReserve(): RoundReserve {
    this.body.sync();
    this.round = new RoundReserve(this.body.space);
    this.round.throw(this.body.core, this.body.air);
    return this.round;
  }

  /** Called for each canopy that has drifted away for good. */
  onGone: (c: Canopy) => void = () => {};

  /** Air and slow states once per step. */
  prepare(dt: number, weather: Air, ground: Ground, agl: number): void {
    const { body, wind } = this, wing = this.main ?? this.loose[0];
    const c = wing ? wing.centre.lengthSq() ? wing.centre : body.position : body.position;
    weather.sample(body.position, agl, this.air);
    if (wing) {
      const half = wing.spec.span * 0.42 * wing.spread, h = Math.max(agl + c.y - body.position.y, 0);
      across.copy(wing.sections.at(-1)!.body.position).sub(wing.sections[0]!.body.position);
      if (across.lengthSq() > 0.01) across.normalize(); else across.set(1, 0, 0);
      wind.forEach((w, i) => weather.sample(P.copy(c).addScaledVector(across, (i - 1) * half), h, w));
    }
    for (const x of [this.main, ...this.loose]) x?.update(dt, x.age < 6 && x.spread < 1 ? 9 : 0.7);
    this.loose.forEach((x) => { if (x.age > 14) { x.dispose(); this.onGone(x); } });
    for (let i = this.loose.length; i--;) if (this.loose[i]!.age > 14) this.loose.splice(i, 1);
    // Contact plane under whatever is nearest the ground.
    const p = wing ? c : body.position;
    ground.normal(p.x, p.z, normal);
    body.space.setGround(P.set(p.x, ground.height(p.x, p.z), p.z), normal);
    for (const x of [this.main, ...this.loose]) x?.ground.setFromNormalAndCoplanarPoint(normal, P);
  }

  /** Forces of everything except the pilot's own aerodynamics in free fall. */
  load(h: number): void {
    const { core } = this.body;
    this.main?.forces(core, this.wind, h);
    for (const l of this.loose) l.forces(core, this.wind, h);
    this.round?.forces(core, this.air, h);
  }

  /** One step hanging under a wing or standing beside it. `floor` null keeps the legs out of it. */
  step(dt: number, floor: number, slope: THREE.Vector3): void {
    const { body } = this, { core } = body, rho = airDensity(body.position.y);
    body.sync();
    let touch = false;
    body.space.step(dt, SUBSTEPS, (h) => {
      this.load(h);
      F.copy(core.velocity).sub(this.air);
      core.push(F.multiplyScalar(-0.5 * rho * this.dragArea * F.length()));
      // Clothing, harness friction and the pilot's own tension calm the swinging.
      core.torque.addScaledVector(core.spin, -12);
      if (this.main) this.align(core);
      if (this.thrust > 0) {
        core.push(F.set(0, 0, -this.thrust).applyQuaternion(core.quaternion), core.point(this.thrustAt, P));
        core.torque.add(F.set(0, 0, this.torque).applyQuaternion(core.quaternion));
      }
      touch = this.legs.forces(core, floor, slope);
    });
    body.fetch();
    this.touching = touch;
    body.air.copy(body.velocity).sub(this.air);
    body.airspeed = body.air.length();
    body.alpha = this.main?.alpha ?? 0;
    body.stalled = this.main?.stalled ?? 0;
    body.gForce = damp(body.gForce, ((this.main?.load ?? 0) + (this.round?.tension ?? 0) + this.legs.load) / (core.mass * 9.81), 12, dt);
    this.watch(dt);
  }

  /** The risers' spread resists twisting; equal and opposite on the wing, so nothing is gained. */
  private align(core: RigidBody['core']): void {
    const c = this.main!, n = c.sections.length, a = c.sections[n / 2 - 1]!.body, b = c.sections[n / 2]!.body;
    across.copy(b.position).sub(a.position).normalize();
    F.set(1, 0, 0).applyQuaternion(core.quaternion);
    up.crossVectors(F, across).setX(0).setZ(0);
    const t = clamp(up.y * 26 - (core.spin.y - (a.spin.y + b.spin.y) / 2) * 9, -40, 40) * clamp(c.spread * 2 - 1);
    core.torque.y += t;
    a.torque.y -= t / 2;
    b.torque.y -= t / 2;
  }

  /** Where the wing stands relative to the pilot. */
  private watch(dt: number): void {
    const c = this.main;
    if (!c) return;
    if (dt === 0) { c.centre.set(0, 0, 0); for (const s of c.sections) c.centre.addScaledVector(s.body.position, 1 / c.sections.length); }
    up.copy(c.centre).sub(this.body.position).normalize();
    const h = this.body.heading;
    const right = up.x * Math.cos(h) + up.z * Math.sin(h), back = -up.x * Math.sin(h) + up.z * Math.cos(h);
    const bank = Math.atan2(right, Math.hypot(up.y, back)), elevation = Math.atan2(up.y, back);
    if (dt > 0) {
      this.bankRate = damp(this.bankRate, (bank - this.bank) / dt, 20, dt);
      this.elevationRate = damp(this.elevationRate, (elevation - this.elevation) / dt, 20, dt);
    }
    this.bank = bank;
    this.elevation = elevation;
  }

  static readonly UP = UP;
}
