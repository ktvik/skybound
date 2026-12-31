import * as THREE from 'three';
import { Strands } from '@/cloth/strands';
import { Cords } from '@/crafts/common/canopy/cords';
import { clamp, damp, smoothstep } from '@/core/math';
import { BaseLaunch } from '../common/base';
import landform from './landform';
import { Plane } from '@/models/vehicles/jumpPlane';
import { WingRunner } from '../common/wingRunner';
import type { LaunchContext, LaunchModule } from '../types';

const ROPE = 52;
const CLIMB_SPEED = 32;
/** Loose rope on the ground at first, m, and the tug's walking pace while tightening it, m/s. */
const SLACK = 6, TAXI = 1.7;
const tail = new THREE.Vector3();
const nose = new THREE.Vector3();
const dir = new THREE.Vector3();
const goal = new THREE.Vector3();
const euler = new THREE.Euler();

/** Towed behind an aeroplane until the pilot lets go of the rope. */
class AerotowLaunch extends BaseLaunch {
  private readonly rope = new Cords(16, 0xf0c23a, 0.008);
  private readonly strand = new Strands(1, 16, 0.12);
  private readonly bends = Array.from({ length: 17 }, () => new THREE.Vector3());
  private readonly release: number;
  private speed = 0;
  private climb = 0;
  private heading = 0;
  /** The order of things on the ground: wing down, wing up, rope tight, full power. */
  private stage: 'wait' | 'level' | 'slack' | 'takeoff' = 'wait';
  private readonly crew: WingRunner;
  private hooked = true;
  private left = 0;
  private groundY: number;

  constructor(ctx: LaunchContext, private readonly tug: Plane) {
    super(ctx);
    const start = this.placeOnGround(0, 90);
    this.groundY = ctx.world.field.height(0, 0);
    ctx.craft.attached = true;
    this.release = Number(ctx.options.towHeight);
    this.ceiling = this.groundY + this.release;
    tug.object.position.set(0, this.groundY + 2.2, start.z - ROPE - 9 + SLACK);
    ctx.scene.add(tug.object, this.rope.mesh);
    this.crew = new WingRunner(ctx.craft, ctx.world.field, ctx.scene);
    this.action = { label: 'action.startTow', mode: 'press' };
    this.hint = 'hint.tow';
  }

  override onAction(pressed: boolean): void {
    if (!pressed) return;
    if (this.stage === 'wait') {
      this.stage = 'level';
      this.crew.raise();
      this.action = null;
      this.hint = 'hint.levelWings';
    } else if (this.hooked) this.unhook();
  }

  private unhook(): void {
    this.hooked = false;
    this.ctx.scene.remove(this.rope.mesh);
    this.finish();
    this.ctx.craft.message = 'message.released';
  }

  override step(dt: number): void {
    const { craft, world } = this.ctx;
    const p = this.tug.object.position;
    this.crew.step(dt);
    if (this.stage === 'level' && this.crew.level) {
      this.stage = 'slack';
      this.crew.signal = 1;
      this.ctx.craft.attached = false;
      this.hint = 'hint.takeUpSlack';
    }
    if (this.rolling) {
      this.speed = this.stage === 'slack' ? damp(this.speed, TAXI, 1.5, dt) : Math.min(CLIMB_SPEED + (this.hooked ? 0 : 14), this.speed + dt * 2.5);
      const flying = this.speed > 28;
      const floor = world.field.top(p.x, p.z) + 2.2;
      const wantClimb = this.hooked ? (flying ? 4.4 : 0) : -5;
      this.climb = damp(this.climb, wantClimb, 0.7, dt);
      // Wide left-hand climb-out so the airfield stays in reach.
      const agl = p.y - floor;
      const turn = this.hooked ? smoothstep(120, 200, agl) * -0.045 : 0.16;
      this.left = damp(this.left, turn, 0.6, dt);
      this.heading += this.left * dt;
      p.x += Math.sin(this.heading) * this.speed * dt;
      p.z -= Math.cos(this.heading) * this.speed * dt;
      p.y = Math.max(floor, p.y + this.climb * dt);
      euler.set(this.climb / Math.max(this.speed, 12) + (flying ? 0.03 : 0), -this.heading, -this.left * 3, 'YXZ');
      this.tug.object.quaternion.setFromEuler(euler);
    }
    if (!this.hooked || !this.rolling) return;
    const b = craft.body;
    tail.set(0, 0.3, 7).applyQuaternion(this.tug.object.quaternion).add(p);
    nose.set(0, 0, -1.7).applyQuaternion(b.quaternion).add(b.position);
    dir.copy(tail).sub(nose);
    const dist = dir.length();
    dir.divideScalar(dist);
    const stretch = dist - ROPE;
    if (this.stage === 'slack' && stretch > -0.05) {
      this.stage = 'takeoff';
      this.crew.signal = 2;
      this.action = { label: 'action.releaseRope', mode: 'press' };
      this.hint = 'hint.towing';
    }
    if (stretch > 0) {
      const closing = b.velocity.dot(dir) - this.speed;
      craft.input.force.copy(dir).multiplyScalar(clamp(stretch * 420 - closing * 260, 0, 5200));
    }
    if (world.assist && !craft.grounded) this.follow(dt);
    const agl = b.position.y - world.field.top(b.position.x, b.position.z);
    if (agl > this.release) this.unhook();
    if (dist > ROPE + 45 || craft.touchdown) this.unhook();
  }

  /** Assisted tow: hold position slightly above the tug's wake. */
  private follow(_dt: number): void {
    const { craft } = this.ctx;
    const b = craft.body;
    goal.set(0, 3.5, ROPE + 8).applyQuaternion(this.tug.object.quaternion).add(this.tug.object.position);
    const dy = goal.y - b.position.y;
    const vy = b.velocity.y - this.climb;
    craft.input.dTrim += clamp(dy * 0.006 - vy * 0.022 - 0.012, -0.07, 0.06);
    const rx = Math.cos(this.heading), rz = Math.sin(this.heading);
    const off = (goal.x - b.position.x) * rx + (goal.z - b.position.z) * rz;
    const vs = b.velocity.x * rx + b.velocity.z * rz;
    const bank = clamp(off * 0.035 - vs * 0.09 + this.left * 3, -0.5, 0.5);
    craft.input.bankTarget = bank;
  }

  override animate(dt: number): void {
    this.tug.spin(dt, this.stage === 'takeoff' ? 1 : 0.35);
    this.crew.animate(dt);
    if (!this.hooked) {
      if (this.tug.object.position.distanceTo(this.ctx.craft.body.position) > 1600) this.ctx.scene.remove(this.tug.object);
      return;
    }
    const b = this.ctx.craft.body;
    tail.set(0, 0.3, 7).applyQuaternion(this.tug.object.quaternion).add(this.tug.object.position);
    nose.set(0, -0.1, -1.7).applyQuaternion(b.quaternion).add(b.position);
    const slack = Math.max(0, ROPE - tail.distanceTo(nose));
    // Loose it lies in the grass and blows about; tight it is a straight stroke.
    const { field, weather } = this.ctx.world;
    this.strand.tick(dt);
    this.strand.pull(0, dt, tail, nose, ROPE, weather.sample(dir.copy(nose), 2, goal), slack > 0.3 ? (x, z) => field.height(x, z) : null, this.bends);
    this.rope.clear().through(this.bends).done();
  }

  override dispose(): void { this.ctx.scene.remove(this.tug.object, this.rope.mesh); this.crew.dispose(); }

  private get rolling(): boolean { return this.stage === 'slack' || this.stage === 'takeoff'; }
}

const aerotow: LaunchModule = {
  id: 'aerotow',
  order: 15,
  options: [{ id: 'towHeight', type: 'range', label: 'option.towHeight', min: 300, max: 3000, step: 100, unit: 'm', default: 1500 }],
  landform,
  create: async (ctx) => new AerotowLaunch(ctx, await Plane.load()),
};
export default aerotow;
