import * as THREE from 'three';
import { Strands } from '@/cloth/strands';
import { castShadows } from '@/core/three';
import { Cords } from '@/crafts/common/canopy/cords';
import { clamp, damp, lerp, smoothstep } from '@/core/math';
import { LYING, type BalloonCraft } from '@/crafts/balloon/craft';
import { Engine } from '@/crafts/common/aircraft/engine';
import { metal, plastic, tube, v3 } from '@/crafts/common/build/materials';
import { Pilot, POSES, RIG } from '@/crafts/common/pilot/pilot';
import { BaseLaunch } from '../common/base';
import landform from './landform';
import type { LaunchContext, LaunchModule } from '../types';

/** The crew works fast here: heating the bag on the ground goes this much quicker than life. */
const HASTE = 2.4;

const at = new THREE.Vector3();

/** Petrol fan that blows the first cold air in through the mouth. */
class Fan {
  readonly object = new THREE.Group();
  readonly motor = new Engine({ thrust: 0, zero: 1, revs: 3600, radius: 0.42, blades: 4 });
  constructor() {
    const black = metal(0x25282c, 0.5), red = plastic(0xb5231f, 0.5);
    this.motor.object.position.y = 0.62;
    this.object.add(this.motor.object);
    for (const z of [-0.09, 0.09]) for (const r of [0.47, 0.32, 0.17]) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(r, r > 0.4 ? 0.014 : 0.005, 6, 44), black);
      ring.position.set(0, 0.62, z);
      this.object.add(ring);
    }
    const block = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.24, 0.24), red);
    block.position.set(0, 0.52, -0.28);
    this.object.add(block, tube(v3(-0.32, 0, -0.3), v3(-0.3, 0.3, 0), 0.016, black), tube(v3(0.32, 0, -0.3), v3(0.3, 0.3, 0), 0.016, black), tube(v3(-0.32, 0.02, 0.25), v3(-0.3, 0.3, 0), 0.016, black), tube(v3(0.32, 0.02, 0.25), v3(0.3, 0.3, 0), 0.016, black));
    castShadows(this.object);
  }
}

/**
 * Inflation from a bag lying on the grass: a fan fills it with cold air, then the burner heats that air
 * until the envelope swings upright and lifts the tipped basket with it.
 */
class MeadowLaunch extends BaseLaunch {
  private readonly balloon: BalloonCraft;
  private stage: 'flat' | 'fill' | 'board' | 'ready' = 'flat';
  private swing = 0;
  private airborne = 0;
  private readonly fan = new Fan();
  private readonly crew: Pilot;
  private readonly line = new Cords(11, 0xe8e2d0, 0.01);
  private readonly strand = new Strands(1, 11, 0.12);
  private readonly bends = Array.from({ length: 12 }, () => new THREE.Vector3());
  private readonly floor: number;
  private step1 = 0;
  private walk = 0;

  constructor(ctx: LaunchContext) {
    super(ctx);
    const b = (this.balloon = ctx.craft as BalloonCraft);
    this.placeOnGround(0, 0);
    this.floor = ctx.world.field.height(0, 0);
    b.attached = true;
    b.air.temperature = 288;
    b.inflation.fill = 0;
    b.inflation.angle = LYING;
    b.layOut(this.floor);
    this.crew = new Pilot({ suit: 0x5b6b78, accent: 0xd9e23a, helmet: 0xc4262b, bare: true });
    this.crew.root.rotation.order = 'YXZ';
    this.fan.object.position.set(1.35, ctx.world.field.height(1.35, 1.3), 1.3);
    this.fan.object.rotation.y = -0.42;
    ctx.scene.add(this.crew.root, this.line.mesh, this.fan.object);
    this.hint = 'hint.inflate';
  }

  private release(): void {
    this.balloon.attached = false;
    this.balloon.assemble();
  }

  override step(dt: number): void {
    const { balloon: b } = this, { inflation, air } = b;
    if (this.done) return;
    if (this.stage === 'flat' && b.roar > 0.3) {
      // The first flame is the crew's cue: the fan feeds it cold air to heat.
      this.stage = 'fill';
      this.fan.motor.running = true;
    }
    if (this.stage === 'fill') {
      const more = Math.min(1 - inflation.fill, dt * ((this.fan.motor.running ? 0.022 : 0) + 0.05 * b.roar));
      air.mix(inflation.fill + 0.02, more);
      inflation.fill += more;
      air.temperature += b.roar * (HASTE - 1) * dt * 1.2;
      // Lift of the hot air at the crown against the weight of cloth and air it has to swing up.
      const arm = Math.cos(LYING - inflation.angle), push = inflation.fill > 0.85 ? Math.max(0, air.lift - 1900) : 0;
      this.swing += ((-push * 24 * Math.max(arm, 0.12)) / 6.5e5 - this.swing * 0.55 + (air.lift < 1000 ? 0.06 : 0)) * dt;
      inflation.angle = clamp(inflation.angle + this.swing * dt, 0, LYING);
      if (inflation.angle >= LYING || inflation.angle <= 0) this.swing = 0;
      if (inflation.fill > 0.6) this.hint = 'hint.heat';
      if (inflation.angle < 0.9) this.fan.motor.running = false;
      if (inflation.angle <= 0.002) {
        inflation.angle = 0;
        b.layOut(this.floor);
        this.stage = 'board';
        this.hint = 'hint.boarding';
      }
    } else if (this.stage === 'board') {
      // The crew hangs on to the basket until everybody is in.
      if (!b.passenger || b.passenger.board(dt)) {
        this.stage = 'ready';
        this.hint = 'hint.burnToLift';
        this.release();
      }
    } else if (this.stage === 'ready') {
      inflation.fill = Math.min(1, inflation.fill + dt * 0.1);
      this.airborne = b.grounded ? 0 : this.airborne + dt;
      if (this.airborne > 4) { inflation.fill = 1; this.finish(); }
    }
  }

  override animate(dt: number): void {
    const { balloon: b, crew, ctx: { world } } = this;
    this.fan.motor.update(dt, 0.9);
    this.fan.motor.spin(dt);
    const near = b.body.position.distanceToSquared(crew.root.position) < 900 ** 2;
    crew.root.visible = this.line.mesh.visible = near;
    if (!near) { this.ctx.scene.remove(this.fan.object); return; }
    // The crown line runs from the top of the envelope to the crew member who keeps it tight.
    at.set(0, 7.6, 0).applyQuaternion(b.air.body.quaternion).add(b.air.body.position);
    const up = 1 - b.inflation.angle / LYING, holding = this.stage !== 'ready' || b.grounded;
    const z = this.stage === 'flat' ? 24 : lerp(24, 7, smoothstep(0.1, 1, up));
    const x = 1.6 + 1.6 * up, y = world.field.height(x, z);
    const moved = Math.abs(z - this.walk);
    this.walk = damp(this.walk || z, z, 3, dt);
    crew.to({ ...POSES.stand, lean: holding && up < 1 ? 0.18 * (1 - up) : 0, head: 0.25 * up }, 6, dt);
    crew.root.position.set(x, y + RIG.stance, this.walk);
    crew.root.rotation.y = 0; // looking up the line, towards the basket
    if (moved > 0.05) { this.step1 += dt * 5; crew.runCycle(this.step1, 0.35); }
    const tie = (i: 0 | 1, h: number): void => { crew.grip(i, this.ctx.scene as unknown as THREE.Object3D, at2.set(x + (i ? 0.08 : -0.08), y + h, this.walk - 0.42), -0.3); };
    this.line.mesh.visible = near && holding;
    if (holding) {
      tie(1, 1.15); tie(0, 1.02);
      this.strand.tick(dt);
      at2.set(x, y + 1.1, this.walk - 0.42);
      this.strand.pull(0, dt, at, at2, at.distanceTo(at2) * (1.003 + 0.014 * (1 - up)), world.weather.sample(at, 4, at3), (px, pz) => world.field.height(px, pz), this.bends);
      this.line.clear().through(this.bends).done();
    } else crew.arm(1, 2.6, 0.3, 0.25 + 0.3 * Math.sin((this.step1 += dt * 6))); // waves goodbye
  }

  override dispose(): void { this.ctx.scene.remove(this.crew.root, this.fan.object, this.line.mesh); }
}
const at2 = new THREE.Vector3(), at3 = new THREE.Vector3();

const launch: LaunchModule = {
  id: 'meadow',
  order: 45,
  options: [],
  landform,
  create: async (ctx) => new MeadowLaunch(ctx),
};
export default launch;
