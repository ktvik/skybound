import * as THREE from 'three';
import { castShadows } from '@/core/three';
import type { Controls } from '@/controls/state';
import { DEG } from '@/core/math';
import type { Gauge, StartStep } from '../../types';
import { BaseCraft } from '../baseCraft';
import { Engine, type EngineSpec } from './engine';
import { metal, plastic, tube, v3 } from '../build/materials';
import { Pilot, type Pose, type PilotColors } from '../pilot/pilot';

/** Upright in a bucket seat with the feet on the pedals. */
export const SEATED: Pose = { lean: 0.24, spine: -0.05, head: -0.12, arm: 0.6, spread: 0.12, elbow: 1.1, leg: 1.36, straddle: 0.12, knee: 0.72, foot: -0.05 };

/** What all light engine aircraft share: an engine to start, a throttle, brakes, and a pilot in a seat. */
export abstract class Microlight extends BaseCraft {
  protected readonly pilot: Pilot;
  protected readonly motor: Engine;
  protected throttle = 0;
  private started = false;

  constructor(engine: EngineSpec, colors: PilotColors, spinner?: number) {
    super();
    this.motor = new Engine(engine, undefined, undefined, spinner);
    this.pilot = new Pilot(colors);
    this.pilot.strapped = 1;
    this.object.add(this.motor.object, this.pilot.root);
  }

  protected override get figure(): Pilot { return this.pilot; }
  /** Shoulder belts leave some room to turn. */
  override get reach(): number { return 34 * DEG; }
  get gauge(): Gauge | null { return { label: 'hud.engine', value: Math.round(this.motor.rpm / 50) * 50, unit: 'rpm' }; }

  protected readonly engineStart: readonly StartStep[] = [
    { label: 'action.startEngine', hint: 'hint.startEngine', press: (on) => { if (on) this.started = this.motor.running = true; }, done: () => this.started && this.motor.speed > 0.2 },
  ];
  readonly startSteps: readonly StartStep[] = this.engineStart;

  /** Runs the engine; returns its pull in newtons. */
  protected power(dt: number, c: Controls): number {
    this.throttle = c.get('throttle');
    this.motor.running = this.started && !c.on('engineOff') && !this.stopped;
    this.motor.update(dt, this.throttle);
    this.engine = this.motor.running ? 0.22 + this.motor.speed * 0.75 : this.motor.speed * 0.4;
    this.brake = c.get('wheelBrake');
    return this.attached ? 0 : this.motor.pull(this.body.airspeed);
  }

  override save(): Record<string, unknown> { return { throttle: this.throttle, running: this.motor.running }; }
  override restore(d: Record<string, unknown>): void { this.started = this.motor.running = d.running !== false; this.motor.speed = 0.6; }
}

/** Small aircraft wheel. The axle lies along X. */
export function wheel(radius: number, width: number): THREE.Group {
  const g = new THREE.Group();
  const tyre = new THREE.Mesh(new THREE.TorusGeometry(radius - width / 2, width / 2, 12, 30).rotateY(Math.PI / 2), plastic(0x17181a, 0.85));
  tyre.scale.x = 1.15;
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(radius - width * 0.75, radius - width * 0.75, width * 0.7, 20).rotateZ(Math.PI / 2), metal(0xc6cacf));
  g.add(tyre, hub);
  return castShadows(g);
}

/** Moulded bucket seat; its origin is where the pelvis of the pilot goes. */
export function seat(color: number, width = 0.44): THREE.Group {
  const g = new THREE.Group(), shell = plastic(color, 0.6);
  const add = (w: number, h: number, d: number, y: number, z: number, tilt: number): void => {
    const b = new THREE.Mesh(new THREE.CapsuleGeometry(0.035, 1, 4, 10).rotateZ(Math.PI / 2), shell);
    b.geometry.scale(w / 1.07, h / 0.07, d / 0.07);
    b.position.set(0, y, z);
    b.rotation.x = tilt;
    b.castShadow = b.receiveShadow = true;
    g.add(b);
  };
  add(width, 0.07, 0.46, -0.15, -0.12, 0.12);
  add(width, 0.62, 0.07, 0.2, 0.235, 0.24);
  return g;
}

/** Lap and shoulder straps drawn on a seated pilot. Add to `pilot.worn`. */
export function belts(color = 0x22262b): THREE.Group {
  const g = new THREE.Group(), web = plastic(color, 0.9);
  for (const s of [-1, 1]) g.add(tube(v3(s * 0.1, 0.44, 0.02), v3(s * 0.1, 0.34, -0.13), 0.014, web), tube(v3(s * 0.1, 0.34, -0.13), v3(s * 0.05, 0.03, -0.14), 0.014, web));
  return g;
}

