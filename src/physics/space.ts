import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';

let ready: Promise<void> | null = null;
/** Loads the Rapier engine (WebAssembly). Must resolve before the first `new Space()`. */
export const preloadPhysics = (): Promise<void> => ready ??= RAPIER.init();

export interface BodyDef {
  mass: number;
  /** Principal moments of inertia, kg m2. */
  inertia: readonly [number, number, number];
  /** Centre of mass in the body's own frame. */
  com?: THREE.Vector3;
  /** Share of the mass that has weight. Air carried along by fabric is inert but weightless. */
  weight?: number;
}

const GROUND = 0x0001, OBJECT = 0x0002;
const tmp = new THREE.Vector3();
const arm = new THREE.Vector3();
const inverse = new THREE.Quaternion();
const RELOCATE = 300;

/**
 * One rigid body in Rapier, mirrored in double precision world coordinates.
 * Collect forces with `push`; `Space.step` hands them to the engine and reads the result.
 */
export class Body {
  readonly position = new THREE.Vector3();
  readonly quaternion = new THREE.Quaternion();
  /** Of the centre of mass, m/s. */
  readonly velocity = new THREE.Vector3();
  /** World axes, rad/s. */
  readonly spin = new THREE.Vector3();
  /** Centre of mass, world. */
  readonly centre = new THREE.Vector3();
  readonly force = new THREE.Vector3();
  readonly torque = new THREE.Vector3();
  readonly com = new THREE.Vector3();

  constructor(readonly raw: RAPIER.RigidBody, readonly def: BodyDef) { this.com.copy(def.com ?? tmp.set(0, 0, 0)); }

  get mass(): number { return this.def.mass; }

  setMass(def: BodyDef): void {
    Object.assign(this.def, def);
    this.com.copy(def.com ?? tmp.set(0, 0, 0));
    this.raw.setAdditionalMassProperties(def.mass, this.com, { x: def.inertia[0], y: def.inertia[1], z: def.inertia[2] }, { x: 0, y: 0, z: 0, w: 1 }, true);
    this.raw.setGravityScale(def.weight ?? 1, true);
  }

  refresh(): void { this.centre.copy(this.com).applyQuaternion(this.quaternion).add(this.position); }
  /** World position of a point given in the body's frame. */
  point(local: THREE.Vector3, out: THREE.Vector3): THREE.Vector3 { return out.copy(local).applyQuaternion(this.quaternion).add(this.position); }
  /** Velocity of the material at a world point. */
  velocityAt(p: THREE.Vector3, out: THREE.Vector3): THREE.Vector3 {
    arm.copy(p).sub(this.centre);
    return out.crossVectors(this.spin, arm).add(this.velocity);
  }
  /** Force in newtons at a world point. */
  push(f: THREE.Vector3, at?: THREE.Vector3, sign = 1): void {
    this.force.addScaledVector(f, sign);
    if (at) this.torque.addScaledVector(arm.crossVectors(tmp.copy(at).sub(this.centre), f), sign);
  }
  toLocal(v: THREE.Vector3): THREE.Vector3 { return v.applyQuaternion(inverse.copy(this.quaternion).invert()); }
}

/** A small Rapier world that travels with the craft, so 32-bit floats stay precise far from the origin. */
export class Space {
  private readonly world: RAPIER.World;
  private readonly origin = new THREE.Vector3();
  private readonly bodies: Body[] = [];
  private readonly ground: RAPIER.RigidBody;
  private placed = false;

  constructor(gravity: number) {
    this.world = new RAPIER.World({ x: 0, y: -gravity, z: 0 });
    // One solver pass per step keeps the integration symplectic, so stiff springs neither gain nor
    // lose energy; precision comes from our own substeps and the inner iterations instead.
    this.world.numSolverIterations = 1;
    this.world.numInternalPgsIterations = 8;
    this.ground = this.world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(0, -1e5, 0));
    this.world.createCollider(RAPIER.ColliderDesc.cuboid(80, 2, 80).setTranslation(0, -2, 0).setCollisionGroups((GROUND << 16) | OBJECT).setFriction(0.7), this.ground);
  }

  /** `box` gives half extents and centre of a collision shape against the ground. */
  body(def: BodyDef, box?: { half: THREE.Vector3; at: THREE.Vector3 }): Body {
    const raw = this.world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setCanSleep(false));
    const b = new Body(raw, { ...def });
    b.setMass(def);
    if (box) this.world.createCollider(
      RAPIER.ColliderDesc.cuboid(box.half.x, box.half.y, box.half.z).setTranslation(box.at.x, box.at.y, box.at.z)
        .setDensity(0).setFriction(0.6).setRestitution(0).setCollisionGroups((OBJECT << 16) | GROUND), raw);
    this.bodies.push(b);
    return b;
  }

  /** Ball joint between two points, given in each body's frame. */
  ball(a: Body, b: Body, pa: THREE.Vector3, pb: THREE.Vector3): RAPIER.ImpulseJoint {
    return this.world.createImpulseJoint(RAPIER.JointData.spherical(pa, pb), a.raw, b.raw, true);
  }

  remove(bodies: Iterable<Body>): void {
    for (const b of bodies) {
      const i = this.bodies.indexOf(b);
      if (i < 0) continue;
      this.bodies.splice(i, 1);
      this.world.removeRigidBody(b.raw);
    }
  }

  /** The terrain near the craft as a tangent plane. */
  setGround(p: THREE.Vector3, normal: THREE.Vector3): void {
    if (!this.placed) { this.origin.copy(p); this.placed = true; for (const b of this.bodies) this.write(b); }
    this.ground.setTranslation(tmp.copy(p).sub(this.origin), false);
    this.ground.setRotation(inverse.setFromUnitVectors(arm.set(0, 1, 0), normal), false);
  }

  /** Copy a body's state into the engine after changing it by hand. */
  write(b: Body): void {
    if (!this.placed) { this.origin.copy(b.position); this.placed = true; }
    b.raw.setTranslation(tmp.copy(b.position).sub(this.origin), true);
    b.raw.setRotation(b.quaternion, true);
    b.raw.setLinvel(b.velocity, true);
    b.raw.setAngvel(b.spin, true);
    b.refresh();
  }

  private read(b: Body): void {
    const { raw } = b;
    b.position.copy(raw.translation() as THREE.Vector3).add(this.origin);
    b.quaternion.copy(raw.rotation() as THREE.Quaternion).normalize();
    b.velocity.copy(raw.linvel() as THREE.Vector3);
    b.spin.copy(raw.angvel() as THREE.Vector3);
    b.refresh();
  }

  /** `load` adds the forces for each substep; they are cleared afterwards. */
  step(dt: number, substeps: number, load: (h: number) => void): void {
    const h = dt / substeps;
    this.world.timestep = h;
    for (let i = 0; i < substeps; i++) {
      load(h);
      for (const b of this.bodies) {
        b.raw.resetForces(false);
        b.raw.resetTorques(false);
        b.raw.addForce(b.force, true);
        b.raw.addTorque(b.torque, true);
        b.force.set(0, 0, 0);
        b.torque.set(0, 0, 0);
      }
      this.world.step();
      for (const b of this.bodies) this.read(b);
    }
    const lead = this.bodies[0];
    if (lead && lead.position.distanceToSquared(this.origin) > RELOCATE * RELOCATE) {
      this.origin.copy(lead.position);
      for (const b of this.bodies) this.write(b);
    }
  }

  dispose(): void { this.world.free(); }
}
