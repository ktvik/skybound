import type { Offer } from './common/offers';
import type { Gaze } from './common/pilot/gaze';
import type { Pose } from './common/pilot/pilot';
import type { Launch, LaunchContext } from '@/launches/types';
import type * as THREE from 'three';
import type { Controls } from '@/controls/state';
import type { ControlDef } from '@/controls/types';
import type { OptionDef, OptionValues } from '@/core/options';
import type { Registered } from '@/core/registry';
import type { AeroConfig, AeroInput, RigidBody } from '@/flight/aero';
import type { Weather } from '@/flight/weather';
import type { HeightField } from '@/world/heightField';

export type Outcome = 'perfect' | 'good' | 'hard' | 'crash' | 'water' | 'tree';

export interface Touchdown { sink: number; speed: number; outcome: Outcome }

export interface FlightEnvironment {
  weather: Weather;
  field: HeightField;
  assist: boolean;
  /** Lets a launch add forces after the controls were read (tow rope, running). */
  afterControls(dt: number): void;
}

/** How a craft meets the ground. */
export interface Gear {
  kind: 'feet' | 'wheel' | 'skid';
  /** Origin height above ground, m. */
  height: number;
  /** Sink rates in m/s: up to `soft` is perfect, `firm` good, `limit` hard; beyond is a crash. */
  soft: number;
  firm: number;
  limit: number;
  /** Highest touchdown speed that can still be run or rolled out, m/s. */
  maxSpeed: number;
}

export interface ChaseView {
  distance: number;
  height: number;
  /** Camera swung round the craft, rad; positive goes to its left side. */
  azimuth?: number;
}

/** How a jumper waits for the exit. Set by a launch, drawn by the craft. */
export interface Posture {
  /** 1 crouching on the floor, 0 in free fall. */
  crouch: number;
  /** Where the hands hold on, in the craft's space; null once let go. */
  hands: readonly [THREE.Vector3, THREE.Vector3] | null;
  /** Another way to wait than crouching, and how to look at it. */
  pose?: Pose;
  view?: ChaseView;
}

/** A glider on one wheel rests on a wingtip unless someone holds it or the ailerons bite. */
export interface Wingtip {
  /** Roll now, rad, left wing down; and the roll where the tip touches the ground. */
  lean: number;
  readonly rest: number;
  /** Someone has hold of the wing. */
  held: boolean;
}

/** One thing to do before the craft can leave, shown as the big button. */
export interface StartStep {
  /** Button text and advice, translation keys. Without a label there is only advice. */
  label?: string;
  hint: string;
  mode?: 'press' | 'hold';
  press?(on: boolean): void;
  done(): boolean;
}

/** An extra instrument in place of the glide ratio, for crafts where that says little. */
export interface Gauge { label: string; value: number; unit: string }

export interface Craft {
  /** Worked through in order by the launch. */
  readonly startSteps?: readonly StartStep[];
  readonly gauge?: Gauge | null;
  /** Radius that shadows must cover, m. */
  readonly size: number;
  /** 0..1 roar of a gas burner, for audio. */
  readonly roar?: number;
  /** Someone along for the ride who can be flown instead, the kind of craft he is, and his way out. */
  readonly guest?: Craft | null;
  readonly guestKind?: string;
  release?(ctx: LaunchContext): Launch;
  /** The guest is being flown: whoever is left aboard minds this craft. */
  minded?: boolean;
  /** Ask to change places with the guest or the host. */
  swap?: boolean;
  readonly wingtip?: Wingtip;
  readonly object: THREE.Group;
  readonly body: RigidBody;
  readonly input: AeroInput;
  aero: AeroConfig;
  gear: Gear;
  /** Changes whenever the control set must be rebuilt. */
  phase: string;
  grounded: boolean;
  /** While true the launch owns the motion and physics is paused. */
  attached: boolean;
  touchdown: Touchdown | null;
  /** Waiting inside an aircraft; null everywhere else. */
  posture?: Posture | null;
  /** 0..1: wing raised and ready, used by foot launches. */
  ready: number;
  /** Still on the launch run: a short hop is not a landing. */
  launching?: boolean;
  /** True when the wing rises by itself as the pilot runs; the launch then only gives the start signal. */
  readonly kites?: boolean;
  /** Force from legs while running, set by the launch or landing, 0..1. */
  run: number;
  /** How far the shoulders can help the head turn at the moment, rad. */
  readonly reach: number;
  /** How far up the head can tilt, rad; little when lying face down. */
  readonly tilt: number;
  /** Share of the body's pitch that the pilot's gaze makes up for, 0..1. */
  readonly level: number;
  /** The pilot looks out through the opening of a full-face helmet. */
  readonly helmeted: boolean;
  /** Look around through the pilot's eyes; null when seen from outside. */
  look(gaze: Gaze | null): void;
  /** World position of the eyes when looking along `view`. */
  eyes(view: THREE.Quaternion, out: THREE.Vector3): THREE.Vector3;
  view: ChaseView;
  /** 0..1 engine loudness, for audio. */
  engine: number;
  /** Body-space points tested against trees and buildings, with a radius in w. */
  readonly feelers: readonly THREE.Vector4[];
  /** Fly into something solid. */
  collide(what: 'tree' | 'building'): void;
  /** One-shot message keys for the pilot. */
  message: string | null;
  /** Flown without help: every control by itself, with all the travel it has. */
  free: boolean;
  /** The controls of the mode it is flown in. */
  controls(): ControlDef[];
  step(dt: number, controls: Controls, env: FlightEnvironment): void;
  animate(dt: number, controls: Controls, env: FlightEnvironment): void;
  /** JSON-safe extra state for saving. */
  save(): Record<string, unknown>;
  restore(data: Record<string, unknown>): void;
  dispose(): void;
}

/** Manifest exported by each folder in `crafts/`. */
export interface CraftModule extends Registered {
  /** Ids of launch modules this craft can use, in menu order. */
  launches: readonly string[];
  /** Near landscapes that suit it; the random choice picks from these. */
  landscapes: readonly string[];
  options: readonly OptionDef[];
  /** How it flies when a flight begins in the air: speed ahead and down, m/s, engine power 0..1, and a good height over the ground, m. */
  cruise: { glide: readonly [ahead: number, down: number]; power?: number; agl: number };
  /** Every control it can have, however equipped, for the settings. */
  controls(): Offer[];
  /** Shape drawn on the menu button: SVG path in a 48x32 box. */
  icon: string;
  create(options: OptionValues): Promise<Craft>;
}
