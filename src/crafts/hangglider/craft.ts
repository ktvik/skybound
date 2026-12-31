import * as THREE from 'three';
import { Cords } from '../common/canopy/cords';
import type { Controls } from '@/controls/state';
import type { ControlDef } from '@/controls/types';
import { clamp, damp, DEG, lerp, TAU } from '@/core/math';
import type { AeroConfig } from '@/flight/aero';
import { BaseCraft } from '../common/baseCraft';
import { type Grip, Pilot, POSES } from '../common/pilot/pilot';
import type { FlightEnvironment, Gear } from '../types';
import { Cocoon } from './model/cocoon';
import { liftShare } from '@/cloth/flex';
import { buildFrame, buildSail } from './model/sail';
import { controls } from './controls';

/** Trim about 42 km/h, best glide 13-14, speeds up to 100 km/h with the bar pulled in. */
const WING: AeroConfig = {
  inertia: [45, 260, 235], mass: 116, area: 14, vRef: 12, cl0: 0.32, clAlpha: 4.1, stall: 0.33, cd0: 0.03, k: 0.047, clPlate: 1, cdPlate: 1.3,
  cySlip: 0.4, trim: 0.16, pitchStiff: 6, pitchDamp: 4.6, rollDamp: 3.4, rollStab: 0.6, yawStiff: 3.4, yawDamp: 1.8,
};

/** Upright in the air, hands on the uprights beside the head. */
const DANGLE = { ...POSES.stand, lean: -0.42, head: 0.36, leg: -0.12, knee: 0.3, straddle: 0.06 };

const HOOK = new THREE.Vector3(), tied = new THREE.Vector3();
const INWARD = [new THREE.Vector3(1, 0, 0), new THREE.Vector3(-1, 0, 0)] as const;

export class HangGliderCraft extends BaseCraft {
  aero: AeroConfig = WING;
  gear: Gear = { kind: 'feet', height: 1.86, soft: 1.3, firm: 2.6, limit: 4.6, maxSpeed: 15.5 };
  private readonly pilot = new Pilot({ suit: 0x2a3038, accent: 0x18a0a6, helmet: 0xf3f3ef });
  private readonly swing = new THREE.Group();
  private readonly cocoon = new Cocoon(0x15191f, 0x18a0a6);
  private readonly sail = buildSail();
  private readonly frame = buildFrame();
  private readonly drogue: THREE.Group;
  private readonly thumbs = [new THREE.Vector3(), new THREE.Vector3()] as const;
  private readonly strap = new Cords(1, 0x1b1e22, 0.014);
  /** Hands move from the uprights (standing) to the base bar (prone). */
  private readonly grips = [new THREE.Vector3(), new THREE.Vector3()] as const;
  private prone = 0;
  /** Seconds since the feet left the ground. */
  private aloft = 0;
  private stride = 0;
  private dangle = 0;
  private clock = 0;
  private drogueOpen = 0;

  constructor() {
    super();
    this.swing.add(this.pilot.root);
    this.pilot.root.add(this.cocoon.object);
    this.drogue = drogueChute();
    this.drogue.visible = false;
    this.object.add(this.sail.object, this.frame.object, this.swing, this.strap.mesh, this.drogue);
    this.feelers = [new THREE.Vector4(0, -0.9, 0, 0.4), new THREE.Vector4(-4.4, 0, 0.8, 0.3), new THREE.Vector4(4.4, 0, 0.8, 0.3)];
    this.view = { distance: 12.5, height: 3 };
  }

  protected override get figure(): Pilot { return this.pilot; }
  /** Lying in the harness with both hands on the bar there is less give. */
  override get reach(): number { return (40 - 14 * this.prone) * DEG; }

  override get tilt(): number { return (80 - 45 * this.prone) * DEG; }

  controls(): ControlDef[] { return controls(this.free); }

  protected applyControls(dt: number, c: Controls, env: FlightEnvironment): void {
    const x = c.get('barX'), y = c.get('barY'), vg = c.or('vg', 0.2), flare = c.get('flare');
    const i = this.input;
    // Fly clear of the hill on the uprights first, then lie down and slide the legs into the bag.
    this.aloft = this.grounded ? 0 : this.aloft + dt;
    this.prone = damp(this.prone, this.aloft < 0.9 || c.or('legsOut', this.aloft > 6 && this.agl < 22 ? 1 : 0) > 0.5 ? 0 : 1, 2.2, dt);
    this.drogueOpen = damp(this.drogueOpen, c.on('drogue') && !this.grounded ? 1 : 0, 2, dt);
    // Thumb down pulls the bar in: nose down, faster. Up pushes out: slower.
    i.dTrim = y > 0 ? -y * (env.assist ? 0.12 : 0.21) : -y * (env.assist ? 0.075 : 0.2);
    i.dTrim += flare * 0.26;
    i.dCd = -0.008 * vg + (1 - this.prone) * 0.022;
    i.dragArea = this.drogueOpen * 1.1;
    // A tight sail glides better but answers more slowly in roll.
    const authority = 1 - 0.4 * vg;
    if (env.assist) i.bankTarget = x * 0.85 * authority;
    else i.roll = x * 3.9 * authority;
    i.yaw = x * 0.25;
    i.level = env.assist ? 0 : 0.15;
    this.groundSteer = x * 0.6;
    this.brake = flare;
  }

  animate(dt: number, c: Controls): void {
    this.clock += dt;
    const x = c.get('barX'), y = c.get('barY') - c.get('flare') * 1.3, p = this.prone;
    // In the air with the legs out the weight hangs in the strap: body tipped forward, legs trailing.
    this.dangle = damp(this.dangle, this.aloft > 0.3 ? 1 : 0, 2.5, dt);
    const d = this.dangle, pose = { ...POSES.prone };
    for (const k of Object.keys(pose) as (keyof typeof pose)[]) pose[k] = lerp(lerp(POSES.stand[k], DANGLE[k], d), POSES.prone[k], p);
    this.pilot.to(pose, 8, dt);
    this.pilot.flap(this.body.air, dt);
    // Weight shift: the body moves under the wing.
    const s = this.swing.position;
    s.x = damp(s.x, x * 0.42, 6, dt);
    s.y = damp(s.y, -0.88 - 0.24 * p, 6, dt);
    s.z = damp(s.z, 0.24 * p - y * 0.22 + (1 - p) * lerp(-0.03, 0.06, d), 6, dt);
    // On foot the pilot stays upright whatever angle the wing is held at.
    this.swing.rotation.set(-this.body.pitch * (1 - p), 0, x * 0.12);
    this.strap.clear().add(HOOK, tied.set(s.x, s.y + 0.15 + 0.25 * (1 - p), s.z)).done();
    const ground = Math.hypot(this.body.velocity.x, this.body.velocity.z);
    if (this.grounded && ground > 0.4) {
      this.stride += dt * (4 + ground * 1.5);
      this.pilot.runCycle(this.stride, clamp(ground / 4));
    }
    this.cocoon.update(dt, this.pilot, p, this.body.air, this.body.position.y - this.agl - this.gear.height);
    for (const i of [0, 1] as const) {
      const side = i ? 1 : -1;
      this.grips[i].copy(this.frame.upright(side, lerp(0.56, 0.3, d))).lerp(this.frame.barGrip(side), p);
    }
    const on = (i: 0 | 1): Grip => ({ in: this.object, at: this.grips[i], swivel: 0, thumb: this.thumbs[i].copy(this.frame.upright(i ? 1 : -1, 1)).sub(this.frame.upright(i ? 1 : -1, 0)).normalize().multiplyScalar(this.frame.upright(1, 1).y > this.frame.upright(1, 0).y ? 1 : -1).lerp(INWARD[i], p).normalize() });
    this.pilot.hold(on(0), on(1));
    this.sail.tension.value = damp(this.sail.tension.value, c.or('vg', 0.2), 3, dt);
    this.sail.update(dt, liftShare(this.body, this.aero), HOOK.copy(this.body.velocity).sub(this.body.air), this.body.airspeed);
    HOOK.set(0, 0, 0);
    this.drogue.visible = this.drogueOpen > 0.02;
    this.drogue.scale.setScalar(0.15 + 0.85 * this.drogueOpen);
    this.drogue.rotation.set(Math.sin(this.clock * 7) * 0.06, Math.sin(this.clock * 5) * 0.08, 0);
  }

}

function drogueChute(): THREE.Group {
  const g = new THREE.Group();
  const cup = new THREE.Mesh(new THREE.SphereGeometry(0.62, 20, 10, 0, TAU, 0, 1.35).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xe85a14, side: THREE.DoubleSide, roughness: 0.8 }));
  cup.position.set(0, -1, 5);
  const cords = new Cords(10, 0xd8d4c8, 0.002);
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * TAU;
    cords.add(new THREE.Vector3(0, -1, 1.2), new THREE.Vector3(Math.cos(a) * 0.6, -1 + Math.sin(a) * 0.6, 5.1));
  }
  g.add(cup, cords.done().mesh);
  return g;
}
