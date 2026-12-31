import * as THREE from 'three';
import { clamp, damp } from '@/core/math';
import { buildCapHead } from './cap';
import { shoulders, type Gaze } from './gaze';
import { buildHelmet } from './helmet';
import { LocalSkeleton } from './localSkeleton';
import { cloth } from '../build/materials';
import { joint, pilotAsset, type PilotPart } from './pilotAsset';
import { suitMaterial, windUniforms } from './suitMaterial';

/** Joint angles in radians. Left/right share values unless given separately. */
export interface Pose {
  /** Whole body tilt: 0 upright, -PI/2 prone with the head forward. */
  lean: number;
  spine: number;
  head: number;
  /** Arm swing forward / away from the body / elbow bend. */
  arm: number;
  spread: number;
  elbow: number;
  leg: number;
  straddle: number;
  knee: number;
  /** Differences added to the right side and subtracted from the left. */
  armTwist?: number;
  legTwist?: number;
  /** Extra ankle bend, heel down. */
  foot?: number;
  footTwist?: number;
}

export const POSES = {
  /** Left knee on the floor, right foot planted in front. */
  kneel: { lean: 0, spine: -0.16, head: 0.1, arm: 0.5, spread: 0.2, elbow: 0.8, leg: 0.8, legTwist: 0.86, straddle: 0.1, knee: 1.66, foot: -1.235, footTwist: 0.375 },
  stand: { lean: 0, spine: 0, head: 0, arm: 0.15, spread: 0.12, elbow: 0.25, leg: 0.02, straddle: 0.08, knee: 0.06 },
  seated: { lean: 0.28, spine: 0.08, head: -0.2, arm: 2.45, spread: 0.18, elbow: 0.55, leg: 1.28, straddle: 0.1, knee: 0.75 },
  hanging: { lean: 0.06, spine: 0, head: -0.05, arm: 2.55, spread: 0.2, elbow: 0.5, leg: 0.3, straddle: 0.12, knee: 0.35 },
  prone: { lean: -1.47, spine: 0, head: 0.75, arm: 1.5, spread: 0.12, elbow: 0.35, leg: -0.04, straddle: -0.03, knee: 0.05 },
  box: { lean: -1.5, spine: -0.18, head: 0.7, arm: -0.12, spread: 1.55, elbow: 1.35, leg: -0.12, straddle: 0.36, knee: 0.75 },
  track: { lean: -1.5, spine: 0.05, head: 0.55, arm: -0.1, spread: 0.42, elbow: 0.05, leg: 0, straddle: 0.14, knee: 0.02 },
  wingsuit: { lean: -1.52, spine: 0.03, head: 0.62, arm: 0, spread: 1.05, elbow: 0.02, leg: 0, straddle: 0.32, knee: 0.02 },
  sprawl: { lean: -1.5, spine: 0.1, head: 0.2, arm: 0.2, spread: 1.2, elbow: 0.7, leg: 0.1, straddle: 0.3, knee: 0.4 },
} satisfies Record<string, Pose>;

export interface PilotColors { suit: number; accent: number; helmet: number; /** Cap instead of a helmet. */ bare?: boolean }

/** Where the helmet sits on the head, its size, and the eyes; all from the top of the neck. */
const HELMET = { at: new THREE.Vector3(0, 0.148, -0.036), scale: 0.96 } as const, EYES = new THREE.Vector3(0, 0.15, -0.085);
/** The eyes as seen from the middle of the helmet. */
export const EYE_IN_HELMET = EYES.clone().sub(HELMET.at).divideScalar(HELMET.scale);

/** Limb lengths and joint offsets measured on the model, for parts that attach to the body. */
export const RIG = (() => {
  const shoulder = joint('r-shoulder'), elbow = joint('r-elbow'), wrist = joint('r-hand');
  const hip = joint('r-upper-leg'), knee = joint('r-knee'), ankle = joint('r-ankle');
  return {
    shoulder, hip, neck: joint('neck'),
    upperArm: shoulder.distanceTo(elbow), forearm: elbow.distanceTo(wrist),
    thigh: hip.distanceTo(knee), shin: knee.distanceTo(ankle),
    /** Pelvis to the soles when standing. */
    stance: -joint('ground').y,
  };
})();
/** From elbow to the middle of a closed fist, along the forearm and towards the palm. Measured on the hand model. */
const REACH = 0.35, PALM = 0.027;
const DOWN = new THREE.Vector3();
const AIM = new THREE.Vector3();
const TWIST = new THREE.Quaternion();
const HAND = new THREE.Vector3();
const READY = new THREE.Vector3();
const GOAL = new THREE.Vector3();
const TURN = new THREE.Vector3();
const THUMB = new THREE.Vector3();
const LEAN = new THREE.Vector3();
const SPARE = new THREE.Quaternion();
/** For sticks and levers. */
export const THUMB_UP = new THREE.Vector3(0, 1, 0);
/** Something to hold: a point in the space of an object, how the elbow swivels, and the way the thumb points along it. */
export interface Grip { in: THREE.Object3D; at: THREE.Vector3; swivel: number; thumb?: THREE.Vector3 }
const TOP = new THREE.Vector3(0, 1, 0);

const bone = (parent: THREE.Object3D, at: THREE.Vector3): THREE.Bone => {
  const b = new THREE.Bone();
  b.position.copy(at);
  parent.add(b);
  return b;
};

/**
 * Posable pilot: a skinned body in a flight suit. Origin is the pelvis, facing -Z.
 * All crafts reuse it; only the pose and colours differ. Await `preloadPilot()` first.
 */
export class Pilot {
  readonly root = new THREE.Group();
  readonly torso: THREE.Bone;
  /** Attach backpacks and harness parts here; local up is along the spine. */
  readonly worn = new THREE.Group();
  /** 1 when the gear hangs in the risers or a seat, so the shoulders turn inside it; 0 when it follows them. */
  strapped = 0;
  /** Looking around: the wish, and how far the shoulders may help. */
  gaze: Gaze | null = null;
  reach = 0;
  /** Shoulders turned against the hips, rad, positive to the left. */
  twist = 0;
  readonly head: THREE.Bone;
  /** Wears a full-face helmet rather than a cap. */
  readonly helmeted: boolean;
  private readonly spine: THREE.Bone;
  private readonly shoulders: THREE.Bone[] = [];
  private readonly elbows: THREE.Bone[] = [];
  private readonly hips: THREE.Bone[] = [];
  private readonly knees: THREE.Bone[] = [];
  private readonly ankles: THREE.Bone[] = [];
  private readonly neck: THREE.SkinnedMesh;
  private readonly wind = windUniforms();
  private readonly airflow = new THREE.Vector3(0, 0, 1);
  readonly current: Required<Pose>;

  constructor(colors: PilotColors) {
    this.current = { armTwist: 0, legTwist: 0, foot: 0, footTwist: 0, ...POSES.stand };
    this.spine = bone(this.root, new THREE.Vector3());
    this.torso = bone(this.spine, new THREE.Vector3());
    this.torso.add(this.worn);
    this.head = bone(this.torso, RIG.neck);
    const order: THREE.Bone[] = [this.spine, this.torso, this.head];
    // Lay the bones along the modelled limbs, so the mesh can be bound in its own pose.
    for (const s of ['l', 'r'] as const) {
      const at = [joint(`${s}-shoulder`), joint(`${s}-elbow`), joint(`${s}-hand`)] as const;
      const shoulder = bone(this.torso, at[0]), elbow = bone(shoulder, new THREE.Vector3(0, -RIG.upperArm, 0));
      const up = at[0].clone().sub(at[1]).normalize(), fore = at[2].clone().sub(at[1]).normalize();
      // The elbow is a hinge about local X; pick X so the forearm swings the way it was modelled.
      const x = new THREE.Vector3().crossVectors(fore, up).normalize();
      shoulder.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, up, new THREE.Vector3().crossVectors(x, up)));
      elbow.rotation.x = Math.PI - fore.angleTo(up);
      const lh = joint(`${s}-upper-leg`), lk = joint(`${s}-knee`), la = joint(`${s}-ankle`);
      const hip = bone(this.spine, lh), knee = bone(hip, new THREE.Vector3(0, -RIG.thigh, 0)), ankle = bone(knee, new THREE.Vector3(0, -RIG.shin, 0));
      hip.quaternion.setFromUnitVectors(TOP, lh.clone().sub(lk).normalize());
      const shin = new THREE.Quaternion().setFromUnitVectors(TOP, lk.clone().sub(la).normalize());
      knee.quaternion.copy(hip.quaternion).invert().multiply(shin);
      ankle.quaternion.copy(shin).invert();
      this.shoulders.push(shoulder); this.elbows.push(elbow); this.hips.push(hip); this.knees.push(knee); this.ankles.push(ankle);
      order.push(shoulder, elbow, hip, knee, ankle);
    }
    const skeleton = new LocalSkeleton(order, this.root, (inverse) => this.wind.uAirflow.value.copy(this.airflow).transformDirection(inverse));
    const identity = new THREE.Matrix4();
    const add = (part: PilotPart, material: THREE.Material): THREE.SkinnedMesh => {
      const mesh = new THREE.SkinnedMesh(pilotAsset().geometry[part], material);
      mesh.bindMode = THREE.DetachedBindMode;
      mesh.bind(skeleton, identity);
      mesh.userData.shared = true;
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.frustumCulled = false; // the bounds follow the bones; the body is almost always in view
      this.root.add(mesh);
      return mesh;
    };
    add('suit', suitMaterial(colors.suit, colors.accent, this.wind));
    add('gloves', cloth(0x1b1d21, 0.62));
    add('boots', cloth(0x23211f, 0.55));
    this.neck = add('neck', cloth(0xb98a6d, 0.55));
    this.helmeted = !colors.bare;
    const helmet = colors.bare ? buildCapHead(colors.helmet) : buildHelmet(colors.helmet, colors.accent);
    helmet.position.copy(HELMET.at);
    helmet.scale.setScalar(HELMET.scale);
    this.head.add(helmet);
    this.apply();
  }

  /** In first person the camera sits inside the helmet, so that has to go. */
  look(gaze: Gaze | null, reach: number): void {
    this.gaze = gaze;
    this.reach = reach;
    this.head.visible = this.neck.visible = !gaze;
  }

  /** World position of the eyes. They swing around the top of the neck as the head turns. */
  eyes(view: THREE.Quaternion, out: THREE.Vector3): THREE.Vector3 {
    this.head.updateWorldMatrix(true, false);
    return AIM.copy(EYES).applyQuaternion(view).add(out.setFromMatrixPosition(this.head.matrixWorld)), out.copy(AIM);
  }

  /**
   * Lets the clothes flap. Call once per frame.
   * @param air velocity of the pilot through the air, world space, m/s
   */
  flap(air: THREE.Vector3, dt: number): void {
    const v = air.length(), w = this.wind;
    if (v > 0.5) this.airflow.copy(air).multiplyScalar(-1 / v);
    // A breeze barely stirs the suit; at free-fall speed it hammers.
    w.uFlutter.value = damp(w.uFlutter.value, Math.min(1.15, Math.pow(v / 50, 0.8)), 4, dt);
    w.uFlap.value = (w.uFlap.value + dt * (4 + Math.min(v, 60) * 0.95)) % 6283;
  }

  /** Move smoothly towards a pose. Pass Infinity to snap. */
  to(pose: Pose, rate: number, dt: number): void {
    const c = this.current as Record<string, number>;
    const p = { armTwist: 0, legTwist: 0, foot: 0, footTwist: 0, ...pose } as Record<string, number>;
    this.twist = damp(this.twist, this.gaze ? shoulders(this.gaze.yaw, this.reach) : 0, 9, dt);
    for (const k in c) c[k] = rate === Infinity ? p[k]! : damp(c[k]!, p[k]!, rate, dt);
    this.apply();
  }

  private apply(): void {
    const c = this.current;
    this.root.rotation.x = c.lean;
    this.torso.rotation.set(c.spine, this.twist, 0);
    this.worn.rotation.y = -this.twist * this.strapped;
    // All three axes: hold() turns the neck as well, and must start afresh every frame.
    this.head.rotation.set(c.head, 0, 0);
    // Toes point when lying in the air, feet stay flat when standing.
    const prone = clamp(-c.lean / 1.3);
    [-1, 1].forEach((s, i) => {
      this.shoulders[i]!.rotation.set(c.arm + s * c.armTwist, 0, s * c.spread, 'ZXY');
      this.elbows[i]!.rotation.set(c.elbow, 0, 0);
      this.hips[i]!.rotation.set(c.leg + s * c.legTwist, 0, s * c.straddle, 'ZXY');
      this.knees[i]!.rotation.set(-c.knee, 0, 0);
      this.ankles[i]!.rotation.set(-1.05 * prone + (1 - prone) * (c.knee - c.leg) * (c.leg > 0.8 ? 0 : 1) + c.foot + s * c.footTwist, 0, (prone - 1) * s * c.straddle);
      this.raise(i);
    });
  }

  /** The shoulder girdle follows a lifted arm up and inwards. */
  private raise(i: number): void {
    const up = AIM.set(0, -1, 0).applyQuaternion(this.shoulders[i]!.quaternion).y; // -1 hanging, 1 overhead
    const k = Math.max(0, (up + 0.55) / 1.55), side = i ? 1 : -1;
    this.shoulders[i]!.position.set(side * (RIG.shoulder.x - 0.035 * k), RIG.shoulder.y + 0.055 * k, RIG.shoulder.z);
  }

  /** Individually bend one arm, e.g. pulling a brake handle. side: 0 left, 1 right. */
  arm(sideIndex: 0 | 1, swing: number, elbow: number, spread: number): void {
    const s = sideIndex ? 1 : -1;
    this.shoulders[sideIndex]!.rotation.set(swing, 0, s * spread, 'ZXY');
    this.elbows[sideIndex]!.rotation.set(elbow, 0, 0);
    this.raise(sideIndex);
  }

  /**
   * Closes a hand around a point given in the craft's space, bending the elbow to fit.
   * `swivel` turns the elbow (negative is outwards) around the line from shoulder to hand, radians.
   * `thumb` is the way the thumb end of the fist points along the thing held; without it the wrist stays as it is.
   * Call after `to()`, once the pilot has been positioned for this frame.
   */
  grip(sideIndex: 0 | 1, craft: THREE.Object3D, point: THREE.Vector3, swivel = 0, thumb?: THREE.Vector3): void {
    const elbow = this.elbows[sideIndex]!, goal = GOAL.copy(point);
    this.reachFor(sideIndex, craft, goal, swivel);
    // The hole through the fist is beside the line of the forearm, so aim off by as much as it misses.
    for (let n = 0; n < 3; n++) {
      if (thumb) {
        elbow.rotation.y = 0;
        elbow.updateWorldMatrix(true, false);
        TURN.setFromMatrixColumn(elbow.matrixWorld, 0);
        AIM.copy(thumb).transformDirection(craft.matrixWorld);
        const x = AIM.dot(TURN), z = AIM.dot(TURN.setFromMatrixColumn(elbow.matrixWorld, 2));
        elbow.rotation.y = Math.atan2(-x, -z);
      }
      this.reachFor(sideIndex, craft, goal.add(point).sub(this.fist(sideIndex, craft, TURN)), swivel);
    }
  }

  private reachFor(sideIndex: 0 | 1, craft: THREE.Object3D, point: THREE.Vector3, swivel: number): void {
    const shoulder = this.shoulders[sideIndex]!;
    this.torso.updateWorldMatrix(true, false);
    this.torso.worldToLocal(craft.localToWorld(AIM.copy(point))).sub(shoulder.position);
    const d = Math.min(Math.max(AIM.length(), 0.08), (RIG.upperArm + REACH) * 0.995);
    const bend = Math.acos((d * d - RIG.upperArm ** 2 - REACH ** 2) / (2 * RIG.upperArm * REACH));
    this.elbows[sideIndex]!.rotation.x = bend;
    // Where the hand sits with an unrotated shoulder; turn that onto the target.
    DOWN.set(0, -RIG.upperArm - REACH * Math.cos(bend), -REACH * Math.sin(bend)).normalize();
    shoulder.quaternion.setFromUnitVectors(DOWN, AIM.normalize());
    if (swivel) shoulder.quaternion.premultiply(TWIST.setFromAxisAngle(AIM, sideIndex ? swivel : -swivel));
  }

  /** How far each hand is from what it should hold, m. Watched by the tests: nobody holds on to thin air. */
  readonly miss: [number, number] = [0, 0];

  /**
   * Both hands on things that may be further away than the arms are long: the upper body leans and turns
   * after them, as anyone's would.
   */
  hold(...grips: readonly [Grip, Grip]): void {
    const most = (RIG.upperArm + REACH) * 0.95, { torso } = this;
    const upright = SPARE.copy(torso.quaternion);
    for (let n = 0; n < 9; n++) {
      torso.updateWorldMatrix(true, false);
      let worst = 0, which = 0;
      grips.forEach((g, i) => {
        torso.worldToLocal(g.in.localToWorld(AIM.copy(g.at))).sub(this.shoulders[i]!.position);
        const over = AIM.length() - most;
        if (over > worst) { worst = over; which = i; LEAN.copy(AIM).add(this.shoulders[i]!.position); }
      });
      if (worst < 0.001) break;
      // Turn the shoulder towards its hand about the small of the back.
      const from = HAND.copy(this.shoulders[which]!.position), far = from.length();
      TWIST.setFromAxisAngle(READY.crossVectors(from, LEAN).normalize(), Math.min((worst * 1.25) / far, 0.14));
      torso.quaternion.multiply(TWIST);
    }
    // The eyes stay on the horizon while the shoulders go after the hands.
    this.head.quaternion.premultiply(TWIST.copy(torso.quaternion).invert().multiply(upright));
    grips.forEach((g, i) => {
      this.grip(i as 0 | 1, g.in, g.at, g.swivel, g.thumb);
      g.in.localToWorld(AIM.copy(g.at));
      this.elbows[i]!.updateWorldMatrix(true, false);
      this.miss[i] = this.elbows[i]!.localToWorld(HAND.set(i ? -PALM : PALM, -REACH, 0)).distanceTo(AIM);
    });
  }

  /**
   * Hands on the brake handles: just under the pulleys on the risers, pulled down to the hips. 0..1 per side.
   * The arms stay outside the risers all the way, elbows out.
   * @param pulleys where the brake lines come down from, in the space of `craft`
   * @param back 1 holds the hands out to the sides and behind, ready for a forward launch
   */
  brakes(craft: THREE.Object3D, pulleys: readonly [THREE.Vector3, THREE.Vector3], left: number, right: number, back = 0): void {
    ([left, right] as const).forEach((pull, i) => {
      const side = i ? 1 : -1, from = pulleys[i]!, out = Math.sin(Math.PI * Math.min(pull, 1));
      HAND.set(from.x + side * 0.07, from.y - 0.13, from.z + 0.03);
      HAND.lerp(READY.set(side * 0.36, -0.02, from.z), pull);
      HAND.x += side * 0.07 * out;
      HAND.lerp(READY.set(side * 0.5, 0.33, 0.2), back);
      // Palms forward and thumbs towards the head, turning down over the handle as it is pulled.
      this.grip(i as 0 | 1, craft, HAND, -0.75 + 0.35 * pull, THUMB.set(-side * (1 - 0.9 * pull), 0.25 * pull, 0.55 - 1.5 * pull).normalize());
    });
  }

  /** Direction of the hole through a closed fist in the space of `craft`, for whatever is held in it. */
  grasp(sideIndex: 0 | 1, craft: THREE.Object3D, out: THREE.Vector3): THREE.Vector3 {
    this.elbows[sideIndex]!.updateWorldMatrix(true, false);
    out.setFromMatrixColumn(this.elbows[sideIndex]!.matrixWorld, 2);
    return out.applyQuaternion(craft.getWorldQuaternion(TWIST).invert()).normalize();
  }

  /** Smallest gap between a strap from `a` to `b`, in the space of `craft`, and the middle of either arm, m. */
  armGap(craft: THREE.Object3D, sideIndex: 0 | 1, a: THREE.Vector3, b: THREE.Vector3): number {
    const elbow = this.elbows[sideIndex]!, joints = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(0, -RIG.forearm, 0)];
    elbow.updateWorldMatrix(true, false);
    craft.worldToLocal(this.shoulders[sideIndex]!.localToWorld(joints[0]!));
    for (const k of [1, 2]) craft.worldToLocal(elbow.localToWorld(joints[k]!));
    let least = 9;
    for (let k = 0; k < 2; k++) for (let n = 0; n <= 12; n++) {
      AIM.copy(joints[k]!).lerp(joints[k + 1]!, n / 12).sub(a);
      HAND.copy(b).sub(a);
      least = Math.min(least, AIM.addScaledVector(HAND, -clamp(AIM.dot(HAND) / HAND.lengthSq())).length());
    }
    return least;
  }

  /** Middle of a closed fist in the space of `craft`. */
  fist(sideIndex: 0 | 1, craft: THREE.Object3D, out: THREE.Vector3): THREE.Vector3 {
    const elbow = this.elbows[sideIndex]!;
    elbow.updateWorldMatrix(true, false);
    return craft.worldToLocal(elbow.localToWorld(out.set(sideIndex ? -PALM : PALM, -REACH, 0)));
  }

  /** Hip, knee, ankle and heel in the root's space, for things that touch the legs. */
  legLine(sideIndex: 0 | 1, to: THREE.Vector3[]): void {
    const hip = this.hips[sideIndex]!, knee = this.knees[sideIndex]!, ankle = this.ankles[sideIndex]!;
    to[0]!.copy(hip.position);
    to[1]!.copy(knee.position).applyQuaternion(TWIST.copy(hip.quaternion)).add(to[0]!);
    to[2]!.copy(ankle.position).applyQuaternion(TWIST.multiply(knee.quaternion)).add(to[1]!);
    to[3]!.set(0, -0.07, 0.05).applyQuaternion(TWIST.multiply(ankle.quaternion)).add(to[2]!);
  }

  runCycle(phase: number, amount: number): void {
    [-1, 1].forEach((s, i) => {
      const a = Math.sin(phase + (s > 0 ? Math.PI : 0));
      this.hips[i]!.rotation.x += a * 0.75 * amount;
      this.knees[i]!.rotation.x -= Math.max(0, Math.cos(phase + (s > 0 ? Math.PI : 0))) * 1.15 * amount;
      this.ankles[i]!.rotation.x += (Math.max(0, -a) * -0.7 + 0.1) * amount;
    });
  }
}
