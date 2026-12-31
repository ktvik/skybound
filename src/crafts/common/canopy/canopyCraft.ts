import * as THREE from 'three';
import type { Controls } from '@/controls/state';
import type { ControlDef } from '@/controls/types';
import { clamp, damp } from '@/core/math';
import type { Canopy, CanopySpec } from '@/flight/canopy/canopy';
import { Handling } from '@/flight/canopy/handling';
import { launchPace } from '@/flight/canopy/legs';
import { Suspended } from '@/flight/canopy/suspended';
import type { HeightField } from '@/world/heightField';
import type { FlightEnvironment } from '../../types';
import { BaseCraft } from '../baseCraft';
import { CanopyMesh, RoundMesh, type CanopyStyle } from './canopyMesh';
import { RIG, type Pilot } from '../pilot/pilot';

const normal = new THREE.Vector3(), P = new THREE.Vector3();
/** With help: sideways to turn, down to slow up and flare, up to go faster. */
export const STEER: ControlDef = {
  id: 'steer', widget: 'stick', label: 'control.steer', slot: 'right', axis: ['axis.faster', 'axis.slower'],
  keys: { left: ['KeyA', 'ArrowLeft'], right: ['KeyD', 'ArrowRight'], up: ['KeyW', 'ArrowUp'], downKey: ['KeyS', 'ArrowDown'] },
};
/** What the stick asks of the hands: left and right handle, 0..1. */
export const handles = (c: Controls): [left: number, right: number] => { const x = c.get('steerX'), both = Math.max(0, c.get('steerY')); return [clamp(both + Math.max(0, -x)), clamp(both + Math.max(0, x))]; };

/** Time from letting go of the main to throwing or pulling the reserve, s. */
const REACT = 0.9;

/**
 * Pilot under a fabric wing. Pilot, wing sections and reserve are separate bodies in the
 * physics engine; the only thing that connects them is tension in the lines. Subclasses
 * choose wings and controls.
 */
export abstract class CanopyCraft extends BaseCraft {
  protected readonly rig = new Suspended(this.body);
  protected readonly hands: Handling;
  /** Holds the pilot; tilts when he leans over. */
  protected readonly hang = new THREE.Group();
  protected clock = 0;
  /** Main canopy released: it must never be attached while the reserve is opening. */
  protected released = false;
  private readonly meshes = new Map<Canopy, CanopyMesh>();
  private readonly round = new RoundMesh();
  private readonly fists: [THREE.Vector3, THREE.Vector3] = [new THREE.Vector3(), new THREE.Vector3()];
  private readonly grasps: [THREE.Vector3, THREE.Vector3] = [new THREE.Vector3(1, 0, 0), new THREE.Vector3(1, 0, 0)];
  private readonly pulleys: [THREE.Vector3, THREE.Vector3] = [new THREE.Vector3(), new THREE.Vector3()];
  private readonly unhang = new THREE.Matrix4();
  private reserveIn = -1;
  private stuck = 0;
  private laidBack = 0;
  /** Seconds spent running without the wing leaving the ground. */
  private trying = 0;
  private readonly points = [new THREE.Vector4(0, 0, 0, 0.5), new THREE.Vector4(0, 0, 0, 0.6), new THREE.Vector4(0, 0, 0, 0.5), new THREE.Vector4(0, 0, 0, 0.5)];

  /** @param rings where the risers clip on, in the torso's frame */
  constructor(protected readonly pilot: Pilot, private readonly rings: readonly [THREE.Vector3, THREE.Vector3], maxBank: number) {
    super();
    this.hands = new Handling(maxBank);
    this.hang.add(pilot.root);
    this.round.object.visible = false;
    this.object.add(this.hang, this.round.object);
    this.rig.legs.stance = RIG.stance;
    this.rig.onGone = (c) => { this.meshes.get(c)?.dispose(); this.meshes.delete(c); };
  }

  protected override get figure(): Pilot { return this.pilot; }

  /** Open whatever reserve this craft carries. The main is guaranteed to be gone. */
  protected abstract openReserve(): void;
  /** Main canopy wanted by the pilot's hands this step. */
  protected abstract commands(c: Controls, env: FlightEnvironment): { left: number; right: number; weight: number };

  /** Riser ends in body space for the current pose. */
  private anchors(): readonly [THREE.Vector3, THREE.Vector3] {
    const { lean, spine } = this.pilot.current, a = lean + spine, { z } = this.pilot.root.position;
    return this.rings.map((r) => new THREE.Vector3(r.x, r.y * Math.cos(a) - r.z * Math.sin(a), r.y * Math.sin(a) + r.z * Math.cos(a) + z)) as unknown as [THREE.Vector3, THREE.Vector3];
  }

  /** Put a wing on. `ground` lays it out flat behind the pilot; the others start in the air. */
  protected wear(spec: CanopySpec, style: CanopyStyle, how: 'fly' | 'deploy' | HeightField): Canopy {
    const at = this.anchors();
    this.hands.setAnchors(at);
    const c = how === 'deploy' ? this.rig.deploy(spec, at) : how === 'fly' ? this.rig.attach(spec, at) : this.rig.layOut(spec, at, how);
    const mesh = new CanopyMesh(c, style);
    this.meshes.set(c, mesh);
    this.object.add(mesh.object);
    return c;
  }

  /** Let go of the main canopy. It drifts off as a free body. */
  protected cutaway(): void {
    this.rig.cut();
    this.released = true;
    this.phase = 'freefall';
    this.message = 'message.cutaway';
    this.companions = (h) => this.rig.load(h);
  }

  /** Reserve handle: always gets rid of the main first, then opens the reserve. */
  protected pullReserve(): void {
    if (this.reserveIn >= 0) return;
    const attached = this.rig.main !== null;
    if (attached) this.cutaway();
    this.message = attached ? 'message.cutReserve' : null;
    this.reserveIn = attached ? REACT : 0;
  }

  protected throwRound(): void {
    this.rig.throwReserve();
    this.round.object.visible = true;
  }

  protected override move(dt: number, env: FlightEnvironment, floor: number, wet: boolean): void {
    const { body, rig, gear } = this;
    if (this.reserveIn >= 0 && !this.stopped && (this.reserveIn -= dt) < 0) this.openReserve();
    if (rig.main) rig.main.soak = env.weather.soak;
    rig.prepare(dt, env.weather, env.field, Math.max(0, body.position.y - floor));
    this.feel();
    if (!rig.hanging) { super.move(dt, env, floor, wet); return; }

    if (!wet) env.field.normal(body.position.x, body.position.z, normal);
    else normal.set(0, 1, 0);
    if (this.stopped) {
      // The pilot stays where he ended up while the wing comes down around him.
      this.settle(dt, floor);
      const p = body.position.clone(), v = body.velocity.clone(), q = body.quaternion.clone();
      rig.step(dt, -1e6, normal);
      body.position.copy(p); body.velocity.copy(v); body.quaternion.copy(q); body.omega.set(0, 0, 0);
      return;
    }
    const sink = -body.velocity.dot(normal), { legs } = rig, was = this.grounded;
    const h = body.position.y - floor - gear.height;
    if (h > 0.05) { if (was) { this.grounded = false; this.airTime = 0; } }
    else if (h < 0.01) {
      if (!was && this.airTime > 1.2 && !(this.launching && sink < this.gear.firm)) this.evaluate(sink, wet);
      if (this.stopped) return;
      this.grounded = true;
    }
    this.airTime += dt;
    if (!was && this.grounded) legs.heading = body.heading;
    legs.stance = gear.height;
    legs.heading += this.groundSteer * dt * (this.run > 0 || this.touchdown ? 1 : 0);
    legs.pace = this.run > 0 ? this.run * launchPace(rig.elevation) : 0;
    legs.brake = this.touchdown ? 0.55 : 1;
    rig.step(dt, floor, normal);
    this.ready = clamp((rig.elevation - 0.35) / 1.1) * (rig.main?.pressure ?? 0);
  }

  /** Move the hands. Called by subclasses from applyControls. */
  protected steer(dt: number, c: Controls, env: FlightEnvironment): void {
    const { rig, hands } = this;
    const kiting = this.run > 0 || (!this.touchdown && this.airTime < 2.5 && !this.grounded && rig.elevation > 1.75);
    hands.update(dt, rig, { ...this.commands(c, env), assist: env.assist, kiting, waiting: this.grounded && this.run <= 0 });
  }

  /** The wing came down in a heap, or never got up: fetch it and lay it out again. */
  protected needsRelay(dt: number): boolean {
    const m = this.rig.main;
    if (!m || !this.grounded || this.touchdown) { this.stuck = 0; return false; }
    const mid = m.sections[m.sections.length >> 1]!.body;
    const nose = P.set(0, 0, -1).applyQuaternion(mid.quaternion).y, over = P.set(0, 1, 0).applyQuaternion(mid.quaternion).y;
    const { bank, elevation } = this.rig, low = elevation < 0.35;
    const away = Math.hypot(mid.position.x - this.body.position.x, mid.position.z - this.body.position.z);
    const lost = this.run > 0
      ? Math.abs(bank) > 0.9 || (nose < -0.3 && over < 0.4) || elevation > 2.4
      // Ready to go again only when it lies on its back at the end of the lines.
      : low && (over > -0.6 || away < 3.2) || Math.abs(bank) > 0.9 || elevation > 2.6;
    this.stuck = lost ? this.stuck + dt : 0;
    this.trying = this.run > 0 && low ? this.trying + dt : 0;
    if (this.trying > 7) { this.trying = 0; return true; }
    return this.stuck > (this.run > 0 ? 2.2 : 1.4);
  }

  protected dropMain(): void {
    const m = this.rig.main;
    if (!m) return;
    this.meshes.get(m)?.dispose();
    this.meshes.delete(m);
    m.dispose();
    this.rig.main = null;
    this.stuck = 0;
  }

  /** Draw wings and lines. Call last in animate, when the pilot has been posed. */
  protected drape(dt: number): void {
    const { rig, hands, object } = this;
    this.clock += dt;
    this.pilot.strapped = damp(this.pilot.strapped, rig.hanging ? 1 : 0, 6, dt);
    this.hang.rotation.z = rig.main ? hands.tilt : damp(this.hang.rotation.z, 0, 4, dt);
    hands.setAnchors(this.anchors());
    const wing = rig.main, laid = wing !== null && this.grounded && rig.elevation < 0.6 && !this.touchdown;
    const holding = wing !== null && (laid || (wing.pressure > 0.02 && wing.spread > 0.6));
    if (holding) {
      // Before the run the arms are held out and back, handles and front risers in hand.
      this.laidBack = damp(this.laidBack, laid ? 1 : 0, 7, dt);
      const mesh = this.meshes.get(wing!)!;
      this.pulleys.forEach((p, i) => { this.hang.updateMatrix(); p.copy(mesh.pulley(i as 0 | 1)).applyMatrix4(this.unhang.copy(this.hang.matrix).invert()); });
      this.pilot.brakes(this.hang, this.pulleys, hands.brake[0], hands.brake[1], this.laidBack);
      this.fists.forEach((f, i) => { this.pilot.fist(i as 0 | 1, object, f); this.pilot.grasp(i as 0 | 1, object, this.grasps[i]!); });
    }
    for (const [c, mesh] of this.meshes) mesh.update(object, c === rig.main && holding ? this.fists : null, this.grasps, this.clock, Math.min(dt, 0.1));
    if (rig.round) this.round.update(Math.min(dt, 0.1), object, rig.round.anchor, rig.round.body.position, rig.round.open, rig.air);
  }

  /** Trees and houses are felt by the simulated wing, wherever it is. */
  private feel(): void {
    const m = this.rig.main;
    if (!m) { this.feelers = this.points.slice(0, 1); return; }
    const last = m.sections.length - 1;
    [last >> 1, 1, last - 1].forEach((k, i) => {
      this.body.core.toLocal(P.copy(m.sections[k]!.body.position).sub(this.body.position));
      this.points[i + 1]!.set(P.x, P.y, P.z, 0.5);
    });
    this.feelers = this.points;
  }

  /** Least distance from the middle of an arm to a riser, m: webbing must never pass through a sleeve.
   * Counted from a quarter of the way up, since skydiving risers start on the shoulder itself. For tests. */
  get strapGap(): number {
    const mesh = this.rig.main && this.meshes.get(this.rig.main);
    if (!mesh) return 9;
    return Math.min(...([0, 1] as const).flatMap((side) => [0, 1, 2].map((r) => this.pilot.armGap(this.object, side, P.copy(mesh.canopy.anchors[side]).lerp(mesh.riserEnd(side, r), 0.25), mesh.riserEnd(side, r)))));
  }

  /** Worst gap between drawn and simulated line ends, m. */
  get lineError(): number { return Math.max(0, ...[...this.meshes.values()].map((m) => m.mismatch(this.object))); }
}
