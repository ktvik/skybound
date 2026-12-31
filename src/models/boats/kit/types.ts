import type { BufferGeometry } from 'three';
import type { Registered } from '@/core/registry';
import type { HullLines } from './hull';

export type V3 = [number, number, number];

export interface SailSpec {
  kind: 'main' | 'gaff' | 'jib' | 'square';
  /** Tack, clew, head and peak with the boom amidships. Square sails: lower port, lower starboard, upper port, upper starboard. */
  corners: [V3, V3, V3, V3];
  color?: number;
}
export type Pose = 'helm' | 'tiller' | 'row' | 'sit' | 'stand' | 'hike' | 'rail';
export interface CrewSpec { pose: Pose; at: V3; yaw?: number; jacket?: number }

/** A boat as data. Metres, y = 0 at the waterline, bow towards -z. */
export interface BoatSpec {
  hull: HullLines;
  /** Distance from the centre line to each hull; [0] for one hull. */
  hulls: number[];
  thruster?: { force: number; t: number; radius: number };
  sails: SailSpec[];
  crew: CrewSpec[];
  /** Foot of the flagstaff. */
  flag: V3 | null;
}

/** Quays and jetties by the sea and by lakes, floating piers, their wide berths, and fishing harbours. */
export type Berth = 'quay' | 'lake' | 'pontoon' | 'wide' | 'fishing';

/** Something that floats. One file per vessel in `models/boats`; that is all it takes to have it in the game. */
export interface Vessel extends Registered {
  /** Length and greatest width, and how deep it lies, m. */
  length: number;
  beam: number;
  draft: number;
  shape(sailing: boolean): BufferGeometry;
  /** Lines of an open hull, where a lid keeps the sea out. */
  open?: HullLines;
  /** Seen under way on its own: speed in m/s, water it needs in m, how common at sea, and whether it goes by sail. */
  cruise?: { speed: number; depth: number; share: number; sail?: boolean; /** How common on lakes. */ lake?: number };
  /** Where it lies at rest, and how common it is there. */
  moored?: Partial<Record<Berth, number>>;
}
