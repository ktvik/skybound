import * as THREE from 'three';
import { clamp, damp, Follower, lerp, smoothstep, turnTo } from '@/core/math';
import { NECK, type Gaze } from '@/crafts/common/pilot/gaze';
import type { Craft } from '@/crafts/types';
import type { HeightField } from '@/world/heightField';
import { Flyby } from './flyby';

export type CameraMode = 'pilot' | 'close' | 'chase' | 'orbit' | 'side' | 'top' | 'flyby' | 'tower';
export const cameraModes: readonly CameraMode[] = ['pilot', 'close', 'chase', 'orbit', 'side', 'top', 'flyby', 'tower'];

/** A camera on an invisible arm from the craft. */
interface Arm {
  /** Length and aim height as shares of what the craft asks for. */
  far: number; aim: number;
  /** Rest angles: up from level, and round from straight behind, rad. */
  elev: number; round: number;
  /** How quickly it swings in behind a new course, 1/s; 0 keeps its compass direction for good. */
  turn: number;
  /** How much of the climb or dive angle it takes along. */
  climb: number;
}
const ARMS: Record<Exclude<CameraMode, 'pilot' | 'flyby' | 'tower'>, Arm> = {
  close: { far: 0.62, aim: 0.42, elev: 0.13, round: 0, turn: 3.4, climb: 0.55 },
  chase: { far: 1.45, aim: 0.62, elev: 0.2, round: 0, turn: 2.4, climb: 0.4 },
  orbit: { far: 1.9, aim: 0.62, elev: 0.16, round: 0, turn: 0, climb: 0 },
  side: { far: 1.25, aim: 0.62, elev: 0.06, round: Math.PI / 2, turn: 2.4, climb: 0 },
  top: { far: 1.8, aim: 0.4, elev: 1.3, round: 0, turn: 1.8, climb: 0 },
};
/** Turntable behind the menu. */
const SHOW: Arm = { far: 1.3, aim: 0.62, elev: 0.12, round: 0, turn: 0, climb: 0 };

/**
 * The point the outside cameras look at. It follows the craft without falling behind at any steady speed or climb,
 * but lets bumps, steps and swings pass under it, so the picture glides while the craft moves a little within it.
 */
class Track {
  readonly at = new THREE.Vector3();
  private readonly speed = new THREE.Vector3();

  private readonly last = new THREE.Vector3();

  jump(p: THREE.Vector3, v: THREE.Vector3): void { this.at.copy(p); this.last.copy(p); this.speed.copy(v); }
  /** @param size distance to the camera, m: how far off centre the craft may stray depends on it */
  step(p: THREE.Vector3, v: THREE.Vector3, size: number, dt: number): void {
    // Physics runs in steps of its own, so a frame shows a little more or less than its share of flight. Go by what was flown.
    const fast = v.lengthSq(), flown = fast > 9 ? clamp(this.last.sub(p).negate().dot(v) / fast, 0, 3 * dt) : dt;
    this.last.copy(p);
    for (const k of ['x', 'y', 'z'] as const) {
      const up = k === 'y', off = p[k] - this.at[k];
      // Sudden falls and pulls are followed at once, the small stuff is not.
      const hurry = 4.5 * smoothstep(0.07, 0.34, Math.abs(off) / size);
      const change = 7 * smoothstep(1.6, 5, Math.abs(v[k] - this.speed[k]));
      this.speed[k] = damp(this.speed[k], v[k], (up ? 0.55 : 4.5) + hurry + change, dt);
      this.at[k] += this.speed[k] * flown;
      this.at[k] = damp(this.at[k], p[k], (up ? 0.95 : 7) + hurry, flown);
    }
  }
}

const goal = new THREE.Vector3();
const look = new THREE.Vector3();
const q = new THREE.Quaternion();
const e = new THREE.Euler();
const goalTurn = new THREE.Quaternion();
/** Ways round what is in the way. From behind it stays behind and only looks over it. */
const SWINGS = [0, 0.4, -0.4, 0.8, -0.8, 1.25, -1.25, 1.75, -1.75], BEHIND = [0];
const CLIMBS = [0, 0.25, 0.55, 0.85];

/** Follows the craft in several ways, always with a level horizon from outside. Dragging the scene looks around in all of them. */
export class CameraRig {
  mode: CameraMode = 'chase';
  /** Drag offsets, rad. */
  yaw = 0;
  pitch = 0;
  zoom = 1;
  /** Turntable used behind the menu, until someone takes hold of it. */
  showcase = false;
  private touched = false;
  /** Shift the subject up in the frame to leave room for panels, -1..1 of half height. */
  lift = 0;
  private readonly heading = new Follower();
  private readonly distance = new Follower(10);
  private readonly height = new Follower(2);
  private readonly track = new Track();
  /** Climb angle of the flight path, rad. */
  private readonly slope = new Follower();
  /** Extra height that keeps the ground out of the way of cameras that do not swing round it. */
  private readonly raise = new Follower();
  /** Smoothed side offset asked for by the craft. */
  private readonly side = new Follower();
  /** Camera relative to the point it looks at. */
  private readonly offset = new THREE.Vector3();
  /** Detour around terrain: sideways and upwards, rad, with their targets. */
  private readonly swing = new Follower();
  private swingTo = 0;
  private readonly climb = new Follower();
  private climbTo = 0;
  private scan = 0;
  private readonly reach = new Follower(1);
  private spin = 0.6;
  private spinRate = 0.11;
  /** The pass going on, and the view it goes back to, turned as it was. */
  private shot: Flyby | null = null;
  private back: { mode: CameraMode; yaw: number; pitch: number; zoom: number } = { mode: 'chase', yaw: 0, pitch: 0, zoom: 1 };
  /** Chosen last by the player; a pass goes back by itself. */
  private picked: CameraMode = 'chase';
  /** Where the camera came from when a pass ended, as seen from the craft, and what is left of the way over, 1..0. */
  private readonly fromAt = new THREE.Vector3();
  private readonly fromTurn = new THREE.Quaternion();
  private fade = 0;
  /** On the way back to the angle the view starts out with. */
  private homing = false;
  /** A finger is on the view. */
  held = false;
  private readonly headYaw = new Follower();
  private readonly headPitch = new Follower();
  private readonly steady = new THREE.Quaternion();
  /** What the pilot's head is asked to do; null when seen from outside. */
  gaze: Gaze | null = null;
  private snap = true;
  private readonly spot = new THREE.Vector3();

  constructor(readonly camera: THREE.PerspectiveCamera) {}

  drag(dx: number, dy: number): void {
    this.touched = true;
    this.yaw -= dx * 0.0055;
    const [up, down] = this.mode === 'pilot' && !this.showcase ? [-1.4, 1.35] : [-1.6, 1.3];
    this.pitch = clamp(this.pitch + dy * 0.0045, up, down);
    this.homing = false;
  }
  /** The player has turned the view, and it stays like that until he asks for the usual one. */
  get turned(): boolean { return !this.homing && (this.mode === 'flyby' || Math.hypot(this.yaw, this.pitch, this.zoom - 1) > 0.04); }
  /** Back to the usual angle and distance. During a pass: back to the view before it. */
  recentre(): void {
    if (this.mode === 'flyby') this.leave();
    this.homing = true;
  }
  /** Ends the pass and glides over to the view it was called from. */
  private leave(): void {
    const { camera } = this, { mode, yaw, pitch, zoom } = this.back;
    Object.assign(this, { mode, yaw, pitch, zoom });
    this.shot = null;
    // The pilot's eyes and the lookout on the ground are cut to; a glide would go through the helmet, or across the valley.
    this.fade = mode in ARMS ? 1 : 0;
    this.fromAt.copy(camera.position).sub(this.track.at);
    this.fromTurn.copy(camera.quaternion);
    this.snap = true;
  }
  pinch(factor: number): void { this.touched = true; this.zoom = clamp(this.zoom * factor, this.showcase ? 0.22 : 0.35, 3.2); }

  cut(): void { this.snap = true; }
  /** Start the turntable afresh. */
  present(): void {
    this.showcase = true;
    this.touched = false;
    this.zoom = 1;
    this.yaw = this.pitch = 0;
    this.spinRate = 0.11;
    this.snap = true;
  }
  choose(mode: CameraMode): void {
    if (mode === 'flyby' && this.mode !== 'flyby') this.back = { mode: this.mode, yaw: this.homing ? 0 : this.yaw, pitch: this.homing ? 0 : this.pitch, zoom: this.zoom };
    this.showcase = false;
    this.mode = this.picked = mode;
    this.shot = null;
    this.fade = 0;
    this.homing = false;
    this.zoom = 1;
    this.yaw = this.pitch = 0;
    this.snap = true;
  }
  next(): CameraMode {
    this.choose(cameraModes[(cameraModes.indexOf(this.picked) + 1) % cameraModes.length]!);
    return this.mode;
  }

  update(dt: number, craft: Craft, field: HeightField): void {
    const { camera } = this;
    const p = craft.object.position;
    // Crafts change their framing abruptly, for instance when a canopy opens; ease into it.
    const { view } = craft;
    const ease = (f: Follower, goal: number, rate: number): number => (this.snap ? f.jump(goal) : f.to(goal, rate, dt));
    const distance = ease(this.distance, view.distance, 3), height = ease(this.height, view.height, 3);
    if (this.showcase) {
      this.spinRate = damp(this.spinRate, this.touched ? 0 : 0.11, 6, dt);
      this.spin += dt * this.spinRate;
    } else if (this.homing) {
      // The short way home, however many times it went round.
      this.yaw = damp(turnTo(0, this.yaw), 0, 5, dt);
      this.pitch = damp(this.pitch, 0, 5, dt);
      this.zoom = damp(this.zoom, 1, 5, dt);
      if (Math.hypot(this.yaw, this.pitch, this.zoom - 1) < 0.003) { this.zoom = 1; this.yaw = this.pitch = 0; this.homing = false; }
    }

    if (this.mode === 'pilot' && !this.showcase) {
      // The drag steers the head. Its reach is what neck and shoulders manage together.
      const most = NECK + craft.reach;
      this.yaw = clamp(this.yaw, -most, most);
      this.pitch = Math.max(this.pitch, -craft.tilt);
      e.setFromQuaternion(craft.object.quaternion, 'YXZ');
      e.x *= 1 - craft.level;
      const facing = goalTurn.setFromEuler(e);
      if (!this.gaze) { this.headYaw.jump(this.yaw); this.headPitch.jump(this.pitch); this.steady.copy(facing); }
      this.gaze = { yaw: this.headYaw.to(this.yaw, 16, dt), pitch: this.headPitch.to(this.pitch, 16, dt) };
      // The neck takes the edge off quick jolts of the body.
      this.steady.slerp(facing, 1 - Math.exp(-dt * 16));
      e.set(-this.gaze.pitch - 0.04, this.gaze.yaw, 0, 'YXZ');
      camera.quaternion.copy(this.steady).multiply(q.setFromEuler(e));
      craft.eyes(camera.quaternion, camera.position);
      this.snap = true;
      this.fov(clamp(74 * this.zoom, 38, 88), dt);
      return;
    }
    this.gaze = null;

    // Square behind the nose. In a wind the craft drifts sideways over the ground, and going by that would show it from the side.
    const { body } = craft, v = body.velocity, level = Math.hypot(v.x, v.z), ahead = body.forward;
    // On its back or with the nose straight up there is no telling, so through a loop the camera stays where it was.
    // A steep spiral also has the nose far down, but there it really goes round.
    const sure = this.snap ? 1 : smoothstep(-0.35, -0.05, body.up.y) * Math.max(smoothstep(0.2, 0.55, Math.hypot(ahead.x, ahead.z)), smoothstep(0.5, 1.2, Math.abs(body.spin)));
    const way = body.heading;
    const kind = this.showcase ? SHOW : this.mode === 'flyby' || this.mode === 'tower' ? null : ARMS[this.mode as keyof typeof ARMS];
    // In a steep spiral it must hurry not to be left at the side.
    if (this.snap) this.heading.jump(way); else this.heading.turn(this.heading.value + turnTo(this.heading.value, way) * sure, (kind?.turn || 2.4) + 8 * Math.abs(body.spin) * sure, dt);
    ease(this.slope, Math.atan2(v.y, Math.max(level, 6)) * smoothstep(3, 9, v.length()), 0.7);
    ease(this.side, view.azimuth ?? 0, 1.7);
    const r = distance * this.zoom * (kind?.far ?? 1);
    if (this.snap || this.track.at.distanceTo(p) > 80) this.track.jump(p, v); else this.track.step(p, v, r, dt);
    look.copy(this.track.at);
    // Zooming in, aim at the pilot rather than at the middle of craft and wing.
    look.y += height * lerp(0.05, kind?.aim ?? 0.4, clamp((this.zoom - 0.3) / 0.7));
    if (this.mode === 'flyby' && !this.showcase) this.pass(dt, craft, field, way, distance);
    else if (!kind) this.stand(dt, craft, field, way);
    else {
      const fixed = kind.turn === 0;
      const from = this.showcase ? this.spin : fixed ? 0 : this.heading.value + (kind.round ? 0 : this.side.value);
      const yaw = from + kind.round - this.yaw;
      // Climbing it sinks a little behind the craft and diving it rises, to look along the way ahead.
      const rest = kind.elev - this.slope.value * kind.climb, elev = clamp(rest + this.pitch, -0.35, 1.45);
      // At the end of its travel a drag has no slack to take up again.
      if (this.held) this.pitch = elev - rest;
      if (fixed || this.mode === 'top') this.hover(dt, this.arm(yaw, elev, r), field);
      else {
        this.avoid(dt, yaw, elev, r, field, v);
        const wanted = this.arm(yaw + this.swing.value, Math.min(elev + this.climb.value, 1.45), r);
        // Smoothed relative to the craft, so its speed never shows up as shaking.
        if (this.snap) this.offset.copy(wanted); else this.offset.lerp(wanted, 1 - Math.exp(-dt * (5 + 10 * Math.abs(body.spin) * sure)));
        // Whatever still is in the way: come closer quickly, move back out gently.
        let room = this.room(this.offset, field);
        // Start drawing in before the ground gets there.
        for (const t of [0.15, 0.3, 0.45, 0.6]) { look.addScaledVector(v, t); if (look.y > field.top(look.x, look.z) + 0.5) room = Math.min(room, this.room(this.offset, field)); look.addScaledVector(v, -t); }
        if (this.snap) this.reach.jump(room); else this.reach.to(room, room < this.reach.value ? 11 : 2.6, dt);
        // Never inside the ground, whatever the smoothing says.
        const hard = this.room(this.offset, field, 0.15);
        if (hard < this.reach.value) this.reach.jump(hard);
        camera.position.copy(look).addScaledVector(this.offset, this.reach.value);
      }
      this.fov(lerp(56, 64, clamp(craft.body.airspeed / 60)), dt);
      camera.up.set(0, 1, 0);
      camera.lookAt(look);
      if (this.fade > 0) {
        this.fade = Math.max(0, this.fade - dt / 1.6);
        const left = smoothstep(0, 1, this.fade);
        camera.position.lerp(goal.copy(this.track.at).add(this.fromAt), left);
        camera.position.y = Math.max(camera.position.y, field.top(camera.position.x, camera.position.z) + 0.5);
        // Once clear of where it was, look at the craft again rather than between two directions.
        camera.lookAt(look);
        camera.quaternion.slerp(this.fromTurn, smoothstep(0.75, 1, this.fade));
      }
    }
    this.snap = false;
  }

  /** On an arm that keeps its direction: rise gently over what comes between, instead of hopping. */
  private hover(dt: number, arm: THREE.Vector3, field: HeightField): void {
    const { position } = this.camera;
    let need = 0;
    for (const t of [0.25, 0.4, 0.55, 0.7, 0.85, 1]) {
      const x = look.x + arm.x * t, z = look.z + arm.z * t;
      need = Math.max(need, (field.top(x, z) + 0.4 + 0.9 * t - look.y - arm.y * t) / t);
    }
    if (this.snap) this.raise.jump(need); else this.raise.to(need, need > this.raise.value ? 5 : 1.2, dt);
    position.copy(look).add(arm);
    position.y = Math.max(position.y + this.raise.value, field.height(position.x, position.z) + 0.5);
  }

  /** One flight past with a drone. */
  private pass(dt: number, craft: Craft, field: HeightField, way: number, distance: number): void {
    const { camera } = this;
    if (!this.shot) {
      this.snap = true;
      this.shot = new Flyby(way, distance, Math.max(craft.size * 0.6, distance * 0.55), (o) => {
        let most = 0;
        for (const t of [0.4, 0.7, 1]) most = Math.max(most, field.top(look.x + o.x * t, look.z + o.z * t) + 1.5 - look.y - o.y * t);
        return most;
      });
    }
    this.hover(dt, this.shot.step(dt, goal), field);
    camera.up.set(0, 1, 0);
    camera.lookAt(look);
    this.turnStand();
    this.fov(clamp(this.shot.lens(camera.position.distanceTo(look)) * this.zoom, 14, 80), dt);
    if (this.shot.over) this.leave();
  }

  /** Dragging turns the camera where it is. */
  private turnStand(): void {
    e.setFromQuaternion(this.camera.quaternion, 'YXZ');
    e.set(clamp(e.x - this.pitch, -1.5, 1.5), e.y + this.yaw, 0);
    this.camera.quaternion.setFromEuler(e);
  }

  /** Standing on the ground with a long lens and turning after the craft. */
  private stand(dt: number, craft: Craft, field: HeightField, way: number): void {
    const { camera, spot } = this, p = craft.object.position, v = craft.body.velocity;
    const gap = spot.distanceTo(look), leaving = v.x * (p.x - spot.x) + v.y * (p.y - spot.y) + v.z * (p.z - spot.z) > 0;
    if (this.snap || gap > 1500 || (leaving && gap > 700)) { this.snap = true; this.lookout(craft, field, way); }
    camera.position.copy(spot);
    camera.up.set(0, 1, 0);
    camera.lookAt(look);
    this.turnStand();
    // The lens closes in with the distance, so the craft stays a good size.
    this.fov(clamp((114.6 * Math.atan((craft.size * 1.5) / Math.max(spot.distanceTo(look), 8)) + 1.5) * this.zoom, 3, 66), dt);
  }

  /** A place on the ground ahead and to the side with a clear view of the craft. */
  private lookout(craft: Craft, field: HeightField, way: number): void {
    const p = craft.object.position, ahead = clamp(craft.body.velocity.length() * 9, 30, 260);
    let best = -Infinity;
    for (let i = 0; i < 14; i++) {
      const a = way + (i % 2 ? -1 : 1) * (0.25 + 0.16 * i), d = ahead * (0.7 + 0.05 * i) + 25;
      goal.set(p.x + Math.sin(a) * d, 0, p.z - Math.cos(a) * d);
      goal.y = field.top(goal.x, goal.z) + 1.9;
      let clear = 40;
      for (let t = 0.1; t < 0.95; t += 0.1) clear = Math.min(clear, lerp(goal.y, p.y, t) - field.top(lerp(goal.x, p.x, t), lerp(goal.z, p.z, t)));
      const worth = Math.min(clear, 3) * 10 - i;
      if (worth > best) { best = worth; this.spot.copy(goal); }
    }
  }

  private arm(yaw: number, elev: number, r: number): THREE.Vector3 {
    return goal.set(-Math.sin(yaw) * Math.cos(elev) * r, Math.sin(elev) * r, Math.cos(yaw) * Math.cos(elev) * r);
  }

  /** Free share of the way from the craft out to `offset`, 0.25..1. */
  private room(offset: THREE.Vector3, field: HeightField, margin = 0.7): number {
    let before = 1;
    for (let i = 1; i <= 10; i++) {
      const t = i / 10, clear = look.y + offset.y * t - field.top(look.x + offset.x * t, look.z + offset.z * t) - margin * t;
      // Interpolated, so the answer glides instead of stepping from sample to sample.
      if (clear < 0) return Math.max(0.25, t - 0.1 * (clear / (clear - Math.max(before, 0.01))));
      before = clear;
    }
    return 1;
  }

  /** Beside a cliff or steep hill, swing round to a side with a clear view instead of climbing over the craft. */
  private avoid(dt: number, yaw: number, elev: number, r: number, field: HeightField, v: THREE.Vector3): void {
    this.scan -= dt;
    if (this.snap || this.scan <= 0) {
      this.scan = 0.12;
      let best = Infinity, swing = this.swingTo, climb = this.climbTo;
      for (const s of this.mode === 'side' ? SWINGS : BEHIND) for (const c of CLIMBS) {
        // Keep a little extra distance to the rock, and stay with the present choice unless another is clearly better.
        const way = this.arm(yaw + s, Math.min(elev + c, 1.45), r * 1.35);
        // Now, and where the craft will be shortly: the wall shows up before it is in the way.
        let open = this.room(way, field, 1.6);
        for (const t of [0.6, 1.2]) { look.addScaledVector(v, t); if (look.y > field.top(look.x, look.z) + 1) open = Math.min(open, this.room(way, field, 1.6)); look.addScaledVector(v, -t); }
        const blocked = 1 - open;
        const cost = blocked * 9 + Math.abs(s) + c * 1.3 + 0.35 * Math.abs(s - this.swingTo) + 0.35 * Math.abs(c - this.climbTo);
        if (cost < best) { best = cost; swing = s; climb = c; }
      }
      this.swingTo = swing;
      this.climbTo = climb;
    }
    if (this.snap) { this.swing.jump(this.swingTo); this.climb.jump(this.climbTo); }
    else { this.swing.to(this.swingTo, 3, dt); this.climb.to(this.climbTo, 3, dt); }
  }

  /** Portrait screens need a wider vertical angle to keep the wing in view. */
  private fov(base: number, dt: number): void {
    const { camera } = this;
    const portrait = camera.aspect < 1 ? lerp(1.24, 1, clamp((camera.aspect - 0.45) / 0.55)) : 1;
    camera.fov = this.snap ? base * portrait : damp(camera.fov, base * portrait, 4, dt);
    camera.updateProjectionMatrix();
    if (this.lift) {
      // Shift the lens rather than the camera, so the horizon stays put.
      camera.projectionMatrix.elements[9]! -= this.lift;
      camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    }
  }
}
