import type { Controls } from '@/controls/state';
import type { ControlDef } from '@/controls/types';
import { DEG, damp, lerp, smoothstep } from '@/core/math';
import type { AeroConfig } from '@/flight/aero';
import type { CanopySpec } from '@/flight/canopy/canopy';
import type { FlightEnvironment, Gear, Posture } from '../../types';
import { SPORT_MAIN, SPORT_RESERVE } from './canopies';
import { CanopyCraft, handles } from './canopyCraft';
import { PULL, canopyControls } from './skydiveControls';
import type { CanopyStyle } from './canopyMesh';
import { SHOULDER_RINGS, buildContainer } from './container';
import { POSES, RIG, type Pilot, type Pose } from '../pilot/pilot';

const BELLY: Gear = { kind: 'feet', height: 0.3, soft: 0, firm: 1, limit: 2, maxSpeed: 12 };
const STANDING: Gear = { kind: 'feet', height: RIG.stance, soft: 2.4, firm: 4, limit: 6.8, maxSpeed: 19 };

const nineCell = (main: number, stripe: number): CanopyStyle => ({
  cells: 9, riser: 0.5,
  // Thick, forgiving polyester line in its natural off-white, the same all the way up.
  gauge: [0.0026, 0.0026, 0.0026, 0.0026], dye: [0xe9e5d8, 0xe9e5d8, 0xe9e5d8, 0xe9e5d8],
  pattern: (s) => (Math.abs(Math.abs(s) - 0.56) < 0.12 || Math.abs(s) < 0.11 ? stripe : main),
});

/**
 * Anything that falls first and hangs under a canopy later. Wingsuit and parachute
 * differ only in their free-flight aerodynamics, controls and body shape.
 */
export abstract class SkydiveCraft extends CanopyCraft {
  aero: AeroConfig;
  gear: Gear = { ...BELLY };
  /** Buttons while someone else does the flying. */
  ride: ControlDef[] = [];
  private usedReserve = false;
  private slider = 0;
  private byHand = false;
  /** What the hands have hold of. */
  private grip: 'toggles' | 'front' | 'rear' = 'toggles';
  private resume = false;
  private readonly mainStyle: CanopyStyle;
  protected abstract readonly freefallPose: Pose;

  constructor(protected readonly freefall: AeroConfig, pilot: Pilot, main: number, stripe: number) {
    super(pilot, SHOULDER_RINGS, 0.7);
    this.aero = freefall;
    this.phase = 'freefall';
    this.mainStyle = nineCell(main, stripe);
    pilot.worn.add(buildContainer(stripe));
    this.rig.dragArea = 0.62;
    this.view = { distance: 5.5, height: 1.4 };
  }

  /** Risers hold the shoulders under a canopy; in free fall and at the door they are free. */
  override get reach(): number { return (this.rig.main ? 26 : 34) * DEG; }

  /** Falling face down: the head stays level with the horizon, but does not go much further back. */
  override get tilt(): number { return (this.falling ? 42 : 80) * DEG; }
  override get level(): number { return this.falling ? 0.7 : 0; }
  private get falling(): boolean { return !this.rig.main && !this.attached; }

  protected abstract freefallControls(): ControlDef[];
  protected abstract applyFreefall(dt: number, c: Controls, env: FlightEnvironment): void;

  controls(): ControlDef[] {
    if (this.phase === 'aboard') return this.ride;
    if (this.phase === 'freefall') return [
      ...this.freefallControls(),
      this.released
        ? { id: 'reserve', widget: 'press', label: 'control.reserve', tone: 'danger', keys: { inc: ['KeyR', 'Space'] } }
        : PULL,
    ];
    return canopyControls(this.usedReserve, this.free);
  }

  protected commands(c: Controls): { left: number; right: number; weight: number } {
    const [l, r] = handles(c), toggles = this.grip === 'toggles' ? 1 : 0;
    return { left: Math.max(l, c.get('toggleL') * toggles), right: Math.max(r, c.get('toggleR') * toggles), weight: c.get('harness') };
  }

  protected applyControls(dt: number, c: Controls, env: FlightEnvironment): void {
    // Nothing to steer or pull until the jump.
    if (this.attached) {
      this.phase = 'aboard';
      if (c.consume('swap')) this.swap = true;
      return;
    }
    if (this.phase === 'aboard') this.phase = 'freefall';
    if (this.resume) {
      this.resume = false;
      this.open(this.usedReserve, 'fly');
    }
    if (c.consume('reserve') && !this.usedReserve && !this.grounded) this.pullReserve();
    if (this.phase === 'freefall') {
      if (c.consume('pull') && !this.released) this.open(false, 'deploy');
      else { this.applyFreefall(dt, c, env); return; }
    }
    if (c.consume('cutaway') && !this.usedReserve && !this.grounded) { this.cutaway(); return; }
    const wing = this.rig.main;
    if (!wing) return;
    this.groundSteer = (c.get('toggleR') - c.get('toggleL') + c.get('steerX')) * 0.9;
    this.steer(dt, c, env);
    // Stowing the slider and spreading the risers takes a little drag off the lines.
    this.slider = damp(this.slider, c.or('slider', !this.free && wing.age > 5 ? 1 : 0) > 0.5 ? 1 : 0, 3, dt);
    wing.trimDrag = -0.012 * this.slider;
    // Taking over by hand leaves the slider where it is.
    if (this.free && !this.byHand) c.set('slider', this.slider > 0.5 ? 1 : 0);
    this.byHand = this.free;
    // The last grip asked for lets go of the other.
    const { grip } = this, f = c.on('holdFront'), b = c.on('holdRear');
    this.grip = f && b ? (grip === 'front' ? 'rear' : 'front') : f ? 'front' : b ? 'rear' : 'toggles';
    if (f && b) c.set(this.grip === 'front' ? 'holdRear' : 'holdFront', 0);
    const both = Math.max(c.get('frontRisers'), Math.max(0, -c.get('steerY')) * 0.7), hand = [c.get('toggleL'), c.get('toggleR')];
    // One front riser turns the canopy into a dive to that side; a rear riser turns it flat, and both stall it if pulled far.
    for (const [side, p] of wing.pull.entries()) {
      const front = Math.max(both, this.grip === 'front' ? hand[side]! : 0), rear = Math.max(c.get('rearRisers'), this.grip === 'rear' ? hand[side]! : 0);
      wing.spec.accelerate.forEach((a, row) => { p[row as 0 | 1 | 2] = a * front + [0, 0.05, 0.12][row]! * rear; });
    }
  }

  private open(reserve: boolean, how: 'deploy' | 'fly'): void {
    const spec: CanopySpec = reserve ? SPORT_RESERVE : SPORT_MAIN;
    this.phase = reserve ? 'reserve' : 'canopy';
    this.gear = { ...STANDING };
    this.body.core.setMass({ mass: this.freefall.mass, inertia: this.freefall.inertia });
    this.wear(spec, reserve ? nineCell(0xf2f0e8, 0xf2f0e8) : this.mainStyle, how);
    this.message = how === 'fly' ? null : 'message.deploying';
  }

  protected override cutaway(): void {
    super.cutaway();
    this.aero = this.freefall;
    this.gear = { ...BELLY };
  }

  protected openReserve(): void {
    this.usedReserve = true;
    this.open(true, 'deploy');
  }

  animate(dt: number, c: Controls, env: FlightEnvironment): void {
    this.pilot.flap(this.body.air, dt);
    const wing = this.rig.main;
    if (this.posture) this.wait(this.posture, dt);
    else if (!wing) {
      this.stow(false);
      this.view = { distance: 5.5, height: 1.2 };
      this.animateFreefall(dt, c, env);
    } else {
      const hang = smoothstep(0.12, 0.6, wing.spread), down = this.touchdown !== null && this.grounded;
      this.pilot.to(down ? POSES.stand : hang < 0.25 ? this.freefallPose : POSES.hanging, 4, dt);
      this.view = { distance: lerp(6, 12.5, hang), height: lerp(1.2, 3.4, hang) };
      this.animateCanopy(dt);
    }
    this.drape(dt);
  }

  /** In the aircraft: kneeling by the door, holding on, until the launch lets go. */
  private wait(posture: Posture, dt: number): void {
    const { crouch, hands } = posture, a = (posture.pose ?? POSES.kneel) as unknown as Record<string, number>, b = this.freefallPose as unknown as Record<string, number>;
    const pose: Record<string, number> = {};
    for (const k in a) pose[k] = lerp(b[k] ?? 0, a[k]!, crouch);
    this.stow(true);
    this.pilot.to(pose as unknown as Pose, 9, dt);
    if (hands) this.pilot.hold({ in: this.object, at: hands[0], swivel: -0.5 }, { in: this.object, at: hands[1], swivel: -0.5 });
    this.view = posture.view ?? { distance: crouch > 0.5 ? 2.8 : 4.6, height: 0.45, azimuth: crouch > 0.5 ? 1.8 : 0.9 };
  }

  /** Fold away anything that needs airflow, such as wingsuit fabric. */
  protected stow(_on: boolean): void { /* optional */ }

  protected abstract animateFreefall(dt: number, c: Controls, env: FlightEnvironment): void;
  protected animateCanopy(_dt: number): void { /* optional */ }


  override save(): Record<string, unknown> { return { phase: this.phase, reserve: this.usedReserve, released: this.released }; }

  override restore(d: Record<string, unknown>): void {
    this.usedReserve = d.reserve === true;
    this.released = d.released === true;
    this.resume = d.phase === 'canopy' || d.phase === 'reserve';
  }
}
