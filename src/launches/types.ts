import type * as THREE from 'three';
import type { Noise2D } from '@/core/noise';
import type { Registered } from '@/core/registry';
import type { Rng } from '@/core/random';
import type { Craft } from '@/crafts/types';
import type { OptionDef, OptionValues } from '@/core/options';
import type { World } from '@/world/world';

/** Shapes the ground around the origin so every launch has a suitable site. */
export interface Landform {
  apply(x: number, z: number, h: number): number;
  /** 1 where trees and houses must stay away. */
  clearing(x: number, z: number): number;
  /** How far ahead to look for a landing field, m. */
  targetDistance: number;
  /** Fixed landing field instead of a searched one, e.g. the home runway. */
  targetAt?: { x: number; z: number };
  /** Nothing is levelled round the target: it is only a spot on the ground, which may get better known later. */
  asFound?: boolean;
  /** Real ground: level only the landing field itself. */
  real?: boolean;
  /** Mown runway, if any. */
  /** Short grass around the start, a circle. */
  mown?: { x: number; z: number; radius: number };
  strip?: { x: number; z: number; halfWidth: number; halfLength: number };
}
export type LandformFactory = (ctx: { base(x: number, z: number): number; noise: Noise2D; rng: Rng }) => Landform;

export type Shaping = (options: OptionValues) => LandformFactory;

export interface LaunchContext {
  world: World;
  craft: Craft;
  options: OptionValues;
  /** Objects drawn together with the craft (tow plane, rope). */
  scene: THREE.Scene;
}

/** The big contextual button shown while launching. */
export interface LaunchAction { label: string; mode: 'press' | 'hold' }

/** A running launch. Always faces -Z, into the wind. */
export interface Launch {
  /** Altitude the launch may take the craft to; clouds stay above it. */
  ceiling?: number;
  /** Current action button, or null when there is nothing to press. */
  action: LaunchAction | null;
  /** Translation key with advice for the pilot. */
  hint: string | null;
  /** True once the craft flies on its own. The launch may keep animating helpers. */
  done: boolean;
  onAction(pressed: boolean): void;
  /** Runs between reading the controls and integrating the craft. */
  step(dt: number): void;
  /** Per-frame visuals. */
  animate(dt: number): void;
  dispose(): void;
}

export interface LaunchModule extends Registered {
  options: readonly OptionDef[];
  /** From `landform.ts` in the same folder, which the ground worker reads on its own. */
  landform: Shaping;
  create(ctx: LaunchContext): Promise<Launch>;
}
