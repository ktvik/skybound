import * as THREE from 'three';
import type { Controls } from '@/controls/state';
import type { ControlDef } from '@/controls/types';
import { DEG } from '@/core/math';
import type { AeroConfig } from '@/flight/aero';
import type { FlightEnvironment } from '../types';
import { Pilot, POSES, type Pose } from '../common/pilot/pilot';
import { SkydiveCraft } from '../common/canopy/skydive';
import { SuitMembrane } from './model/membrane';
import { controls } from './controls';

/** Glide ratio just under 3 with everything stretched, about 160 km/h. */
const SUIT: AeroConfig = {
  inertia: [13, 14, 4], mass: 92, area: 1.95, vRef: 44, cl0: 0.06, clAlpha: 2.35, stall: 0.62, cd0: 0.092, k: 0.23, clPlate: 0.95, cdPlate: 1.25,
  cySlip: 0.5, trim: 0.17, pitchStiff: 10, pitchDamp: 6, rollDamp: 4.4, rollStab: 1.2, yawStiff: 5, yawDamp: 3,
};
const SUIT_COLOR = 0xc9341f;
const past = new THREE.Vector3();

export class WingsuitCraft extends SkydiveCraft {
  protected readonly freefallPose = POSES.wingsuit;
  private readonly pose: Pose = { ...POSES.wingsuit };
  private readonly membrane = new SuitMembrane(SUIT_COLOR, 0x16181d);
  private time = 0;

  constructor() {
    super(SUIT, new Pilot({ suit: SUIT_COLOR, accent: 0x16181d, helmet: 0x17191d }), 0x23272e, 0xc9341f);
    this.pilot.root.add(this.membrane.mesh);
  }

  /** The arms are zipped to the body, so only the chest gives a little. */
  override get reach(): number { return this.rig.main ? super.reach : 14 * DEG; }

  protected freefallControls(): ControlDef[] { return controls(this.free); }

  protected applyFreefall(_dt: number, c: Controls, env: FlightEnvironment): void {
    const x = c.get('bodyX'), y = c.get('bodyY'), arms = c.or('armWing', 0.85), legs = c.or('legWing', 0.85);
    const i = this.input;
    i.areaScale = 0.38 + 0.4 * arms + 0.24 * legs;
    i.dCd = (1 - legs) * 0.05 + (1 - arms) * 0.03;
    i.dTrim = y > 0 ? y * (env.assist ? 0.3 : 0.5) : y * (env.assist ? 0.2 : 0.4);
    i.dTrim += (arms - legs) * 0.08; // more arm than leg pitches up
    if (env.assist) i.bankTarget = x * 0.95;
    else i.roll = x * 5.2;
    i.yaw = x * 0.7 + c.get('hips') * 1.6;
    i.level = env.assist ? 0 : 0.4;
  }

  protected animateFreefall(dt: number, c: Controls): void {
    this.time += dt;
    const x = c.get('bodyX'), y = c.get('bodyY');
    const p = this.pose, w = POSES.wingsuit;
    Object.assign(p, w);
    p.spread = 0.35 + 0.85 * c.or('armWing', 0.85);
    p.straddle = 0.08 + 0.3 * c.or('legWing', 0.85);
    p.arm = w.arm + Math.max(0, y) * 0.3;
    p.armTwist = x * 0.22;
    p.legTwist = -c.get('hips') * 0.1;
    p.head = w.head + y * 0.2;
    if (this.attached) Object.assign(p, POSES.stand, { spread: 0.55 });
    this.pilot.to(p, 7, dt);
    this.membrane.update(dt, this.pilot, this.attached ? 0 : 1, this.time, past.copy(this.body.velocity).sub(this.body.air));
  }

  protected override stow(on: boolean): void { this.membrane.mesh.visible = !on; }

  protected override animateCanopy(dt: number): void {
    this.time += dt;
    // Arms are unzipped under canopy, so the arm wings hang slack at the sides.
    const s = this.pilot.current.spread;
    this.pilot.current.spread = Math.min(s, 0.3);
    this.membrane.update(dt, this.pilot, 0.4, this.time, past.copy(this.body.velocity).sub(this.body.air));
    this.pilot.current.spread = s;
  }
}
