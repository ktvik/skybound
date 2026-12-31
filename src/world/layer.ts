import type * as THREE from 'three';
import type { Registered } from '@/core/registry';
import type { Rng } from '@/core/random';
import type { Weather } from '@/flight/weather';
import type { ListKey } from '@/maps/common/shares';
import type { Sea } from './sea';
import type { HeightField } from './heightField';

export interface LayerContext {
  /** Only a rough version is wanted, for what is seen from many kilometres away. */
  far?: boolean;
  field: HeightField;
  weather: Weather;
  sea: Sea;
  rng: Rng;
  /** Month of the flight, 1..12. */
  month: number;
  /** Local time in seconds since midnight, for whatever keeps a timetable. It runs true even when the weather is in a hurry. */
  clock(): number;
  /** Baked vehicle bodies by name: nose towards -Z, wheels at y = 0, metres. */
  models: ReadonlyMap<string, THREE.BufferGeometry>;
}

/** Everything of one kind in the current world, moving or not. */
export interface Layer {
  readonly object: THREE.Object3D;
  update(dt: number, camera: THREE.Vector3): void;
  /** Whether a sphere touches something solid. */
  hit?(p: THREE.Vector3, radius: number): boolean;
  dispose?(): void;
}

/** One file per kind in `kinds/`. Return null when the world has no place for it. */
export interface LayerModule extends Registered {
  /**
   * On a map in squares, made once for each square with only the things that stand there: `near` for those round the
   * player, `far` for a rough version (see `far` in the context) of the others as well. Left out: made once, for the whole map.
   */
  local?: 'near' | 'far';
  /** Lists that may be long, and how many things to build at one go. */
  split?: Partial<Record<ListKey | 'landmarks', number>>;
  create(ctx: LayerContext): Layer | null;
}
