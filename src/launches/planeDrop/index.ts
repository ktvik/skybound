import * as THREE from 'three';
import { UP } from '@/core/three';
import { damp, smoothstep } from '@/core/math';
import type { Posture } from '@/crafts/types';
import { GRAVITY } from '@/flight/aero';
import { BaseLaunch } from '../common/base';
import landform from './landform';
import { DOOR, Plane } from '@/models/vehicles/jumpPlane';
import type { LaunchContext, LaunchModule } from '../types';

const SPEED = 44;
/** Kneeling spot just inside the door, pelvis position in the aeroplane's space. */
const SPOT = new THREE.Vector3(-0.3, DOOR.floor + 0.548, (DOOR.front + DOOR.rear) / 2);
/** Facing out through the door and a little forward, rad to the left. */
const TURN = 1.3;
/** Front and rear edge of the door opening. */
const GRIPS = { left: new THREE.Vector3(-0.76, 0.12, DOOR.rear + 0.06), right: new THREE.Vector3(DOOR.wall + 0.03, 0.08, DOOR.front - 0.01) };
/** Push-off: time until clear of the aeroplane, s, and speed and acceleration sideways. */
const EXIT = { time: 0.66, speed: 1.9, push: 2.1 };
const spin = new THREE.Quaternion(), offset = new THREE.Vector3();

/** Exit from a jump plane in level flight, starting on one knee in the open door. */
class PlaneDropLaunch extends BaseLaunch {
  /** Seconds since push-off, negative while waiting. */
  private leaving = -1;
  private bank = 0;
  private readonly posture: Posture;

  constructor(ctx: LaunchContext, private readonly plane: Plane) {
    super(ctx);
    const h = Number(ctx.options.exitHeight);
    const { target } = ctx.world.field;
    // Run in upwind of the target so the first minute drifts towards it.
    plane.object.position.set(target.x + 60, target.y + h, target.z + 1300);
    plane.openDoor();
    ctx.scene.add(plane.object);
    ctx.craft.attached = true;
    ctx.craft.grounded = false;
    spin.setFromAxisAngle(UP, -TURN);
    const local = (p: THREE.Vector3): THREE.Vector3 => p.clone().sub(SPOT).applyQuaternion(spin);
    this.posture = ctx.craft.posture = { crouch: 1, hands: [local(GRIPS.left), local(GRIPS.right)] };
    this.place(0);
    this.action = { label: 'action.jump', mode: 'press' };
    this.hint = 'hint.jump';
  }

  /** Position and attitude `t` seconds after push-off. */
  private place(t: number): void {
    const b = this.ctx.craft.body, k = smoothstep(0.1, 1, t / EXIT.time);
    const fall = Math.max(0, t - EXIT.time * 0.45);
    offset.set(-(EXIT.speed * t + EXIT.push * t * t / 2), -GRAVITY * fall * fall / 2, 0);
    b.position.copy(SPOT).add(offset).add(this.plane.object.position);
    b.quaternion.setFromAxisAngle(UP, TURN * (1 - k));
    b.velocity.set(t > 0 ? -(EXIT.speed + EXIT.push * t) : 0, -GRAVITY * fall, -SPEED);
    b.airspeed = SPEED;
  }

  override onAction(pressed: boolean): void {
    if (!pressed || this.leaving >= 0) return;
    this.leaving = 0;
    this.action = null;
    this.hint = null;
  }

  override step(dt: number): void {
    const { plane, posture, ctx: { craft } } = this;
    plane.object.position.z -= SPEED * dt;
    if (this.leaving < 0) { this.place(0); return; }
    this.leaving += dt;
    if (!this.done) {
      const t = Math.min(this.leaving, EXIT.time);
      this.place(t);
      // Let go of the frame, stay small through the opening, then spread out.
      if (t > 0.1) posture.hands = null;
      posture.crouch = 1 - smoothstep(0.4, 0.75, t / EXIT.time);
      if (this.leaving < EXIT.time) return;
      craft.attached = false;
      craft.posture = null;
      this.finish();
      return;
    }
    this.bank = damp(this.bank, 0.4, 0.5, dt);
    plane.object.rotation.z = -this.bank;
    plane.object.position.x += this.bank * 14 * dt;
  }

  override animate(dt: number): void {
    this.plane.spin(dt, 1);
    if (this.done && this.plane.object.position.distanceTo(this.ctx.craft.body.position) > 2500) this.ctx.scene.remove(this.plane.object);
  }

  override dispose(): void { this.ctx.scene.remove(this.plane.object); }
}

const planeDrop: LaunchModule = {
  id: 'planeDrop',
  order: 30,
  options: [{ id: 'exitHeight', type: 'range', label: 'option.exitHeight', min: 1200, max: 4500, step: 100, unit: 'm', default: 3200 }],
  landform,
  create: async (ctx) => new PlaneDropLaunch(ctx, await Plane.load()),
};
export default planeDrop;
