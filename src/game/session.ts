import * as THREE from 'three';
import { Controls } from '@/controls/state';
import { mulberry32, pick } from '@/core/random';
import { crafts } from '@/crafts';
import type { Craft, FlightEnvironment, Outcome } from '@/crafts/types';
import { launches } from '@/launches';
import type { Launch } from '@/launches/types';
import { preloadPhysics } from '@/physics/space';
import type { Pivot } from '@/maps/types';
import type { World } from '@/world/world';
import type { FlightSetup } from './settings';

const STEP = 1 / 120;
const probe = new THREE.Vector3();

export interface FlightStats {
  time: number;
  distance: number;
  maxAltitude: number;
  startAltitude: number;
  bestClimb: number;
}
export interface FlightResult extends FlightStats { outcome: Outcome; sink: number; targetDistance: number }

export interface Waypoint { x: number; z: number; name: string }

/** Serialised flight, enough to continue after a reload. */
export interface SavedFlight {
  setup: FlightSetup;
  craft: Record<string, unknown>;
  body: { p: number[]; v: number[]; q: number[]; w: number[] };
  stats: FlightStats;
  start: number[];
  /** Set when someone other than the chosen craft was flown on, such as a passenger who jumped. */
  kind?: string;
  /** Origin of the world on the map, if it is not the take-off. */
  pivot?: Pivot;
  /** Goal the player has set, in the game's coordinates. */
  waypoint?: Waypoint;
  /** Engine power to go on with, 0..1. */
  throttle?: number;
  /** How far the weather had come, s. */
  clock?: number;
}

/** One flight: a craft, its launch, and everything measured along the way. */
export class Session {
  readonly controls = new Controls();
  readonly stats: FlightStats = { time: 0, distance: 0, maxAltitude: 0, startAltitude: 0, bestClimb: 0 };
  launch: Launch | null = null;
  result: FlightResult | null = null;
  /** Smoothed vertical speed, m/s. */
  vario = 0;
  readonly wind = new THREE.Vector3();
  agl = 0;
  /** Where on the map the origin lies, if not at the take-off. */
  pivot?: Pivot;
  waypoint: Waypoint | null = null;
  private readonly start = new THREE.Vector3();
  private rest = 0;
  private readonly env: FlightEnvironment;
  /** For the craft that nobody is steering: same air, hands off. */
  private readonly idle = new Controls();
  private readonly quiet: FlightEnvironment;
  /** The other half of a pair: the guest while the host is flown, the host while the guest is. */
  private companion: Craft | null;
  private readonly helpers: Launch[] = [];

  private constructor(public setup: FlightSetup, public craft: Craft, public kind: string, private readonly world: World, private readonly scene: THREE.Scene) {
    this.env = {
      weather: world.weather, field: world.field, assist: world.assist,
      afterControls: (dt) => { if (this.launch) this.launch.step(dt); },
    };
    this.quiet = { ...this.env, afterControls: () => undefined };
    this.companion = craft.guest ?? null;
  }

  /** The concrete near landscape for a setup; 'random' follows craft and seed. */
  static resolveNear(setup: FlightSetup): string {
    if (setup.near !== 'random') return setup.near;
    return pick(mulberry32(setup.seed), crafts.get(setup.craft).landscapes);
  }

  static async create(setup: FlightSetup, world: World, scene: THREE.Scene, saved?: SavedFlight): Promise<Session> {
    await preloadPhysics();
    const kind = saved?.kind ?? setup.craft;
    const craft = await crafts.get(kind).create(kind === setup.craft ? setup.craftOptions : {});
    const s = new Session(setup, craft, kind, world, scene);
    const { body } = craft;
    if (saved) {
      craft.restore(saved.craft);
      body.position.fromArray(saved.body.p);
      body.velocity.fromArray(saved.body.v);
      body.quaternion.fromArray(saved.body.q as [number, number, number, number]);
      body.omega.fromArray(saved.body.w);
      Object.assign(s.stats, saved.stats);
      s.start.fromArray(saved.start);
      s.waypoint = saved.waypoint ?? null;
      s.pivot = saved.pivot;
    } else {
      s.launch = await launches.get(setup.launch).create({ world, craft, options: setup.launchOptions, scene });
      s.start.copy(body.position);
      s.stats.startAltitude = s.stats.maxAltitude = body.position.y;
    }
    // Nobody takes off into cloud from a hill, or is towed into one. A jump from an aeroplane may go through it.
    const aloft = s.start.y - world.field.height(s.start.x, s.start.z) > 600;
    world.liftClouds(aloft ? 0 : Math.max(s.start.y + 180, (s.launch?.ceiling ?? 0) + 120));
    craft.free = !s.env.assist;
    s.controls.setDefs(craft.controls(), kind);
    if (saved?.throttle && craft.controls().some((c) => c.id === 'throttle')) s.controls.set('throttle', saved.throttle);
    scene.add(craft.object);
    if (s.companion) scene.add(s.companion.object);
    s.sync(craft);
    // A long first step lets every smoothed pose settle, since the menu shows the craft at rest.
    craft.animate(10, s.controls, s.env);
    s.accompany(10);
    return s;
  }

  setAssist(on: boolean): void { this.env.assist = on; this.craft.free = !on; }

  /** Advance real time by `dt` seconds. */
  update(dt: number): void {
    const { craft, controls, world, stats } = this;
    const { body } = craft;
    controls.update(dt);
    world.weather.prepare(body.position, dt);
    const flying = !craft.attached && !craft.grounded;
    // Whole steps that exactly fill the frame. Carrying a remainder over would make the craft
    // jump by v/120 against the camera whenever the display's frames come unevenly.
    const steps = dt < 1e-4 ? 0 : Math.max(1, Math.ceil(dt / STEP - 0.05));
    const { companion } = this, near = companion && this.within(2600);
    for (let i = 0; i < steps; i++) {
      if (near) companion.step(dt / steps, this.idle, this.quiet);
      craft.step(dt / steps, controls, this.env);
    }
    const p = body.position;
    this.feel();
    this.agl = p.y - world.field.top(p.x, p.z);
    world.weather.sample(p, this.agl, this.wind);
    this.vario += (body.velocity.y - this.vario) * (1 - Math.exp(-dt * 2.5));
    if (flying && !this.result) {
      stats.time += dt;
      stats.maxAltitude = Math.max(stats.maxAltitude, p.y);
      stats.bestClimb = Math.max(stats.bestClimb, this.vario);
      stats.distance = Math.hypot(p.x - this.start.x, p.z - this.start.z);
    }
    for (const l of this.helpers) l.animate(dt);
    this.launch?.animate(dt);
    // The host carries the guest along, so it goes first.
    if (companion?.guest !== undefined) this.accompany(dt);
    this.sync(craft);
    craft.animate(dt, controls, this.env);
    if (companion && companion.guest === undefined) this.accompany(dt);
    if (craft.swap) this.change();
    this.judge(dt);
  }

  private within(range: number): boolean { return !!this.companion && this.companion.body.position.distanceToSquared(this.craft.body.position) < range * range; }

  private accompany(dt: number): void {
    const c = this.companion;
    if (!c) return;
    c.object.visible = this.within(2600);
    if (!c.object.visible) return;
    this.sync(c);
    c.animate(dt, this.idle, this.quiet);
  }

  /** Change places with the companion. A guest gets his own way out as a new launch. */
  private change(): void {
    const { craft, companion: other, world, scene } = this;
    craft.swap = false;
    if (!other) return;
    craft.look(null);
    this.craft = other;
    this.companion = craft;
    this.controls.reset();
    if (craft.guest === other && craft.release) {
      if (this.launch) this.helpers.push(this.launch);
      craft.minded = true;
      this.kind = craft.guestKind ?? this.kind;
      this.launch = craft.release({ world, craft: other, options: {}, scene });
    } else {
      other.minded = false;
      this.kind = this.setup.craft;
      this.launch?.dispose();
      this.launch = null;
    }
  }

  /** Radius the shadows must cover, and the burner as heard from here. */
  get size(): number { return Math.max(this.craft.size, this.companion && this.within(60) ? this.companion.size : 0); }
  get roar(): number {
    const far = this.companion?.roar ? this.companion.body.position.distanceTo(this.craft.body.position) : 0;
    return Math.max(this.craft.roar ?? 0, (this.companion?.roar ?? 0) / (1 + (far / 25) ** 2));
  }

  /** Trees and buildings are solid while the craft is moving. */
  private feel(): void {
    const { craft, world } = this, { body } = craft;
    if (craft.attached || craft.touchdown?.outcome || body.velocity.lengthSq() < 4) return;
    for (const f of craft.feelers) {
      probe.set(f.x, f.y, f.z).applyQuaternion(body.quaternion).add(body.position);
      const hit = world.obstacle(probe, f.w);
      if (hit) { craft.collide(hit); return; }
    }
  }

  private judge(dt: number): void {
    const { craft, world } = this;
    if (this.result || !craft.touchdown) return;
    const still = craft.body.velocity.length() < 0.6;
    this.rest = still ? this.rest + dt : 0;
    if (this.rest < 1.4) return;
    const t = world.field.target, p = craft.body.position;
    this.result = { ...this.stats, outcome: craft.touchdown.outcome, sink: craft.touchdown.sink, targetDistance: Math.hypot(p.x - t.x, p.z - t.z) };
  }

  private sync(c: Craft): void {
    c.object.position.copy(c.body.position);
    c.object.quaternion.copy(c.body.quaternion);
  }

  /** Null while there is nothing worth saving (before take-off or after landing). */
  save(): SavedFlight | null {
    if (this.result || this.craft.touchdown || this.craft.attached || (this.launch && !this.launch.done)) return null;
    const b = this.craft.body;
    return {
      setup: this.setup, kind: this.kind, throttle: this.controls.get('throttle') || undefined, clock: this.world.forecast.clock, craft: this.craft.save(), stats: { ...this.stats }, start: this.start.toArray(), pivot: this.pivot, waypoint: this.waypoint ?? undefined,
      body: { p: b.position.toArray(), v: b.velocity.toArray(), q: b.quaternion.toArray(), w: b.omega.toArray() },
    };
  }

  dispose(): void {
    for (const l of [...this.helpers, this.launch]) l?.dispose();
    for (const c of [this.craft, this.companion]) if (c) { this.scene.remove(c.object); c.dispose(); }
  }
}
