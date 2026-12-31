import type { Controls } from '@/controls/state';
import type { ControlDef } from '@/controls/types';
import type { AeroConfig } from '@/flight/aero';
import { Pilot, POSES, type Pose } from '../common/pilot/pilot';
import { SkydiveCraft } from '../common/canopy/skydive';
import { controls } from './controls';

/** A human body on its belly: mostly a flat plate, about 195 km/h terminal. */
const FREEFALL: AeroConfig = {
  inertia: [13, 14, 4], mass: 92, area: 0.56, vRef: 52, cl0: 0, clAlpha: 1.4, stall: 0.3, cd0: 0.16, k: 0.3, clPlate: 0.75, cdPlate: 1.12,
  cySlip: 0.5, trim: 1.45, pitchStiff: 6, pitchDamp: 4.5, rollDamp: 5, rollStab: 5, yawStiff: 2, yawDamp: 3,
};

export class ParachuteCraft extends SkydiveCraft {
  protected readonly freefallPose = POSES.box;
  private readonly pose: Pose = { ...POSES.box };

  constructor() {
    super(FREEFALL, new Pilot({ suit: 0x20465e, accent: 0xf0a51e, helmet: 0xf3f3ef }), 0x1f6f8b, 0xf0a51e);
  }

  protected freefallControls(): ControlDef[] { return controls(this.free); }

  protected applyFreefall(_dt: number, c: Controls): void {
    const x = c.get('bodyX'), y = c.get('bodyY');
    const i = this.input;
    // Forward tips the body head-low into a track; back sits up and slides backwards.
    i.dTrim = y < 0 ? y * 0.95 : y * 0.32;
    i.dTrim += (c.or('legs', 0.6) - 0.6) * -0.3;
    i.areaScale = 0.72 + 0.3 * c.or('arms', 0.6) + 0.18 * c.or('legs', 0.6);
    i.yaw = x * 3;
    i.roll = x * 1.1 * Math.max(0, -y);
    i.level = 2.2;
  }

  protected animateFreefall(dt: number, c: Controls): void {
    const x = c.get('bodyX'), y = c.get('bodyY'), track = Math.max(0, -y), arms = c.or('arms', 0.6), legs = c.or('legs', 0.6);
    const p = this.pose, b = POSES.box, t = POSES.track;
    for (const k of Object.keys(b) as (keyof typeof b)[]) p[k] = b[k] + (t[k] - b[k]) * track;
    p.spread += (arms - 0.6) * 0.5 * (1 - track);
    p.knee += (0.6 - legs) * 0.9 * (1 - track);
    p.straddle += (legs - 0.6) * 0.3;
    p.arm += Math.max(0, y) * 0.5;
    p.armTwist = x * 0.4;
    p.legTwist = -x * 0.12;
    if (this.attached) Object.assign(p, POSES.stand);
    this.pilot.to(p, 7, dt);
  }
}
