import * as THREE from 'three';
import { UP } from '@/core/three';
import { Strands } from '@/cloth/strands';
import { Cords } from '../common/canopy/cords';
import type { Controls } from '@/controls/state';
import type { ControlDef } from '@/controls/types';
import { DEG, clamp, damp, lerp, smoothstep } from '@/core/math';
import { GRAVITY, type AeroConfig } from '@/flight/aero';
import { HotAir } from '@/flight/hotAir';
import { BaseCraft } from '../common/baseCraft';
import { Pilot, POSES, RIG } from '../common/pilot/pilot';
import type { Launch, LaunchContext } from '@/launches/types';
import type { Craft, FlightEnvironment, Gauge, Gear } from '../types';
import { BASKET, Basket, CORNERS, FRAME_Y, MOTOR, CLEAT } from './model/basket';
import { BasketExit } from './exit';
import { JUMPER_MASS, Passenger } from './passenger';
import { Envelope, MOUTH, RING } from './model/envelope';
import { controls } from './controls';

/** Basket, bottles, burner and pilot; a passenger comes on top. Only mass and inertia matter here. */
const LOAD: AeroConfig = {
  mass: 348, inertia: [170, 130, 170], area: 1.4, vRef: 10, cl0: 0, clAlpha: 0, stall: 1, cd0: 1, k: 0, clPlate: 0, cdPlate: 1,
  cySlip: 0, trim: 0, pitchStiff: 0, pitchDamp: 0, rollDamp: 0, rollStab: 0, yawStiff: 0, yawDamp: 0,
};
/** Height from the burner frame up to the mouth of the envelope, m. */
const GAP = 2.05;

const high = new THREE.Vector3(), low = new THREE.Vector3(), up = new THREE.Vector3(), breeze = new THREE.Vector3(), here = new THREE.Vector3(), f = new THREE.Vector3();
const aloft = new THREE.Vector3();
const flip = new THREE.Quaternion(), RIGHT = new THREE.Vector3(1, 0, 0), INWARD = new THREE.Vector3(-1, 0, 0);
/** Points along the red line from the hand over the frame, the mouth and up to the crown. */
const ROPE = Array.from({ length: 4 }, () => new THREE.Vector3());
/** Angle of the basket when it lies on its side, a touch short of flat so it still has a heading. */
export const LYING = 1.5;

/** How far the inflation has come. Driven by the launch while the balloon is on the ground. */
export interface Inflation {
  /** 0 flat on the field .. 1 full of air. */
  fill: number;
  /** 0 upright .. LYING on its side, downwind. */
  angle: number;
}

/** Four-person hot-air balloon. There is only up and down; the wind does the rest. */
export class BalloonCraft extends BaseCraft {
  aero: AeroConfig = LOAD;
  gear: Gear = { kind: 'skid', height: BASKET.half, soft: 1.1, firm: 2.4, limit: 5, maxSpeed: 10 };
  override readonly size = 24;
  readonly air: HotAir;
  readonly inflation: Inflation = { fill: 1, angle: 0 };
  roar = 0;
  private readonly envelope = new Envelope();
  private readonly basket: Basket;
  /** Direction of the propeller, rad. */
  private aim = 0;
  private readonly pilot = new Pilot({ suit: 0x3a4a3a, accent: 0xb98a4a, helmet: 0x2f4a63, bare: true });
  private readonly wires = new Cords(16, 0x4a4e54, 0.004);
  private readonly floor = new THREE.Vector4();
  private readonly hands = [new THREE.Vector3(), new THREE.Vector3()] as const;
  private burn = 0;
  private vent = 0;
  private spin = 0;
  private reachUp = 0;
  /** Left hand on the valve line, 0..1, and the end of the line it holds. */
  private pulling = 0;
  private readonly line = CLEAT.clone();
  private readonly rope = new Cords(13, 0xc8261e, 0.008);
  /** From the mouth to the crown the red line hangs free inside the bag. */
  private readonly hung = new Strands(1, 11, 0.12);
  private readonly inside = Array.from({ length: 12 }, () => new THREE.Vector3());
  private ground = 0;
  private windAloft = 0;

  readonly passenger: Passenger | null;
  readonly guestKind = 'parachute';
  minded = false;

  constructor(powered = false, company = true) {
    super();
    this.passenger = company ? new Passenger() : null;
    if (this.passenger) this.passenger.craft.ride = [{ id: 'swap', widget: 'press', label: 'control.toPilot', keys: { inc: ['KeyT'] } }];
    this.basket = new Basket(powered);
    const { body } = this;
    this.weigh();
    this.air = new HotAir({ volume: 2550, radius: 8.6, fabric: 115, burner: 3.1e6, loss: 3300, mouth: MOUTH }, body.space, body.core, CORNERS, RING);
    this.object.add(this.basket.object, this.envelope.object, this.wires.mesh, this.rope.mesh, this.pilot.root);
    this.feelers = [new THREE.Vector4(0, 0, 0, 0.7), new THREE.Vector4(0, 13.5, 0, 7.6), new THREE.Vector4(0, 6, 0, 3)];
    this.view = { distance: 40, height: 15 };
  }

  get guest(): Craft | null { return this.passenger && !this.passenger.free ? this.passenger.craft : null; }
  release(ctx: LaunchContext): Launch {
    this.passenger!.wantsOut = true;
    return new BasketExit(ctx, this);
  }
  /** The jumper is gone, and with him a good part of the load: the balloon starts to climb. */
  letGo(): void {
    this.passenger!.free = true;
    this.weigh();
  }
  private weigh(): void {
    this.body.core.setMass({ mass: LOAD.mass + (this.passenger && !this.passenger.free ? JUMPER_MASS : 0), inertia: LOAD.inertia });
  }

  protected override get figure(): Pilot { return this.pilot; }
  /** Nothing holds the pilot back: feet and hips turn too. */
  /** On its side the basket is no guide to what is up. */
  override get level(): number { return this.inflation.angle > 0 ? 1 : 0; }
  override get reach(): number { return 62 * DEG; }
  get gauge(): Gauge { return { label: 'hud.envelope', value: this.air.temperature - 273, unit: '°C' }; }

  controls(): ControlDef[] { return controls(!!this.basket.motor, this.phase === 'aloft' && !!this.guest); }

  protected applyControls(dt: number, c: Controls): void {
    if (c.consume('swap') && this.guest && this.phase === 'aloft') this.swap = true;
    this.phase = !this.attached && !this.grounded && this.airTime > 3 ? 'aloft' : 'flight';
    if (!this.minded && this.passenger) this.passenger.wantsOut = false;
    const hold = this.minded ? this.keepLevel() : null;
    this.burn = damp(this.burn, (hold ? hold.burn : c.on('burner')) && !this.stopped ? 1 : 0, 9, dt);
    // Once down for good, the crew-side line stays pulled so the envelope cannot drag the basket.
    const settled = this.touchdown !== null && this.grounded && !c.on('burner');
    this.vent = damp(this.vent, Math.max(hold ? hold.vent : c.get('vent'), settled ? 0.85 : 0), 3, dt);
    this.spin = damp(this.spin, c.get('turn'), 2, dt);
    this.roar = this.burn;
    const { motor } = this.basket;
    if (motor) {
      const power = this.touchdown || this.attached ? 0 : c.get('throttle');
      motor.running = power > 0.02;
      motor.update(dt, power);
      this.aim = damp(this.aim, -c.get('turn') * 0.5, 4, dt);
    }
    this.air.heat(dt, this.burn, this.vent * smoothstep(1.2, 0.2, this.inflation.angle), this.inflation.fill);
  }

  /** What the pilot does while the passenger is being flown: stay at this height, with an eye on what is coming. */
  private keepLevel(): { burn: boolean; vent: number } {
    const { core } = this.body, load = core.mass + this.air.spec.fabric;
    const soon = core.velocity.y + ((this.air.lift - load * GRAVITY) / (load + this.air.body.mass)) * 7;
    return { burn: soon < (this.burn > 0.5 ? 0.1 : -0.35), vent: soon > 1.4 ? 0.5 : 0 };
  }

  protected override move(dt: number, env: FlightEnvironment, floor: number, wet: boolean): void {
    const { body, air, basket: { motor } } = this, { core, space } = body;
    this.airTime += dt;
    if (this.stopped) this.settle(dt, floor);
    const p = air.body.position;
    env.weather.sample(here.copy(p), p.y - floor, breeze);
    this.windAloft = Math.hypot(breeze.x - air.body.velocity.x, breeze.z - air.body.velocity.z);
    env.weather.sample(body.position, this.agl, up);
    body.air.copy(body.velocity).sub(up);
    body.airspeed = body.air.length();
    const basketWind = up.clone();
    body.sync();
    space.step(dt, 4, () => {
      air.load(breeze, -this.spin * 9000);
      if (motor) {
        f.set(-Math.sin(this.aim), 0, -Math.cos(this.aim)).applyQuaternion(core.quaternion);
        core.push(f.multiplyScalar(motor.pull(-f.dot(basketWind) + f.dot(core.velocity))), core.point(MOTOR, low));
      }
      f.copy(core.velocity).sub(basketWind);
      core.push(f.multiplyScalar(-0.6 * f.length() * 1.6));
      core.torque.addScaledVector(core.spin, -260);
    });
    if (this.stopped) { core.position.copy(body.position); core.velocity.copy(body.velocity); core.quaternion.copy(body.quaternion); core.spin.set(0, 0, 0); space.write(core); return; }
    body.fetch();
    this.contact(dt, env, floor, wet);
    if (this.grounded) body.sync();
  }

  /** Lying envelope: the launch owns the pose until the balloon stands. */
  layOut(ground: number): void {
    const { body, inflation: { angle } } = this, k = angle / LYING;
    this.ground = ground;
    // The basket tips over its downwind edge.
    // It looks downwind, at the envelope and where the wind will take it.
    body.quaternion.setFromAxisAngle(UP, Math.PI).multiply(flip.setFromAxisAngle(RIGHT, -angle));
    body.position.y = ground + lerp(BASKET.half, BASKET.z, k) + Math.sin(2 * angle) * 0.12;
    body.sync();
    this.air.place(GAP);
  }

  animate(dt: number, _c: Controls, env: FlightEnvironment): void {
    const { object, body, air, inflation } = this;
    this.basket.burner.update(dt, this.burn, !this.stopped);
    this.basket.drive(dt, this.aim);
    this.basket.read(dt, body.position.y, body.velocity.y, air.temperature - 273);
    if (this.attached) this.layOut(this.ground);
    object.updateMatrixWorld();
    // The envelope is a body of its own; draw it where the physics has it.
    flip.copy(object.quaternion).invert();
    this.envelope.object.position.copy(object.worldToLocal(here.copy(air.body.position)));
    this.envelope.object.quaternion.copy(flip).multiply(air.body.quaternion);
    // Ground plane as seen from the envelope.
    up.set(0, 1, 0).applyQuaternion(flip.copy(air.body.quaternion).invert());
    const base = this.attached ? this.ground : body.position.y - this.agl - this.gear.height;
    this.floor.set(up.x, up.y, up.z, air.body.position.y - base);
    // The bag fills from the crown side down; when it is full it is round.
    this.envelope.update(dt, this.burn * (0.86 + 0.14 * Math.sin(performance.now() * 0.05)), this.vent, inflation.fill, 0.3 + this.windAloft * 0.25, this.floor, env.weather.sample(here.copy(air.body.position), Math.max(1, air.body.position.y - base), aloft), base);
    this.rig(dt);
    this.stand(dt);
    here.set(0, -MOUTH, 0).applyQuaternion(air.body.quaternion).add(air.body.position);
    this.passenger?.update(dt, body.core, body.velocity, inflation.angle / LYING, here, this.attached ? this.ground : base);
  }

  /** Flying wires from the burner frame to the mouth, plus the cables down the uprights. */
  private rig(dt: number): void {
    const e = this.envelope.object;
    this.wires.clear();
    for (let i = 0; i < 16; i++) {
      const c = CORNERS[Math.floor(i / 4)]!, t = Math.atan2(c.z, c.x) + ((i % 4) - 1.5) * 0.39;
      high.set(Math.cos(t) * RING, -MOUTH, Math.sin(t) * RING);
      this.envelope.lay(high);
      high.applyQuaternion(e.quaternion).add(e.position);
      this.wires.add(low.copy(c), high);
    }
    this.wires.done();
    // The valve line: hand, a ring on the frame, the edge of the mouth, and the middle of the crown.
    const k = RING * 0.62;
    this.rope.mesh.visible = !this.attached;
    ROPE[0]!.copy(this.line);
    ROPE[1]!.set(CLEAT.x, FRAME_Y - 0.02, CLEAT.z);
    for (const [i, x, y, z] of [[2, -k, -MOUTH, -k], [3, 0, MOUTH * 0.76 - this.vent * 1.5, 0]] as const) {
      ROPE[i]!.set(x, y, z).applyQuaternion(e.quaternion).add(e.position);
    }
    const { object, inside } = this;
    low.copy(ROPE[2]!).applyMatrix4(object.matrixWorld); high.copy(ROPE[3]!).applyMatrix4(object.matrixWorld);
    this.hung.tick(dt);
    // The air in there goes along with the balloon, but the flame keeps it stirring.
    this.hung.pull(0, dt, low, high, low.distanceTo(high) * (1.012 - 0.012 * Math.min(1, this.vent * 4)), here.copy(this.air.body.velocity).setY(this.air.body.velocity.y + 0.6 * this.burn), null, inside);
    for (const p of inside) object.worldToLocal(p);
    this.rope.clear().add(ROPE[0]!, ROPE[1]!).add(ROPE[1]!, ROPE[2]!).through(inside).done();
  }

  private stand(dt: number): void {
    const { pilot, inflation } = this, tipped = clamp(inflation.angle / LYING);
    this.reachUp = damp(this.reachUp, this.burn > 0.02 || tipped > 0.05 || !this.grounded ? 1 : 0, 9, dt);
    const floor = -BASKET.half + 0.075;
    // Tipped over, the pilot kneels on the grass between the uprights, level with the burner,
    // and climbs down onto the floor as the basket rises.
    const pose = { ...POSES.stand };
    for (const k of Object.keys(POSES.kneel) as (keyof typeof POSES.kneel)[]) (pose as Record<string, number>)[k] = lerp((POSES.stand as Record<string, number>)[k] ?? 0, POSES.kneel[k], smoothstep(0.15, 0.7, tipped));
    pilot.to(pose, 9, dt);
    pilot.flap(this.body.air, dt);
    const kneel = smoothstep(0.15, 0.7, tipped), height = lerp(RIG.stance, 0.55, kneel);
    const aside = this.passenger ? -0.27 : 0.02;
    pilot.root.position.set(aside, floor + height, 0.02);
    if (tipped > 0) {
      // Local "up" of the pilot stays up in the world while the basket is on its side.
      const a = inflation.angle;
      pilot.root.position.set(aside, lerp(floor + height, 0.98, kneel), lerp(0.02, height - BASKET.z, kneel));
      pilot.root.rotation.x += a;
    }
    this.basket.burner.handle(low).y += FRAME_Y;
    pilot.fist(1, this.object, high);
    this.hands[1].lerpVectors(high, low, this.reachUp);
    // The other hand rests on the rim, and takes the line to the crown when venting.
    this.pulling = damp(this.pulling, this.vent > 0.04 && !this.touchdown && tipped < 0.05 ? 1 : 0, 8, dt);
    this.line.copy(CLEAT).y -= this.vent * 0.42;
    low.set(-0.36, BASKET.half + 0.05, -BASKET.z + 0.14).lerp(this.line, this.pulling);
    pilot.fist(0, this.object, high);
    this.hands[0].lerpVectors(high, low, 1 - tipped);
    const thumb = this.reachUp > 0.4 ? INWARD : undefined;
    pilot.hold({ in: this.object, at: this.hands[0], swivel: -0.3, thumb: this.pulling > 0.4 ? UP : undefined }, { in: this.object, at: this.hands[1], swivel: -0.45, thumb });
  }

  /** Bring the bodies together after the start position or a saved state was set. */
  assemble(): void {
    this.body.sync();
    this.air.place(GAP);
  }

  override save(): Record<string, unknown> { return { heat: this.air.temperature }; }
  override restore(d: Record<string, unknown>): void { this.air.temperature = Number(d.heat) || 358; this.passenger?.seat(); this.pending = true; }
  private pending = false;

  override step(dt: number, c: Controls, env: FlightEnvironment): void {
    // A saved flight sets the basket's position after `restore`, so gather the envelope on the first step.
    if (this.pending) { this.pending = false; this.assemble(); }
    super.step(dt, c, env);
  }
}
