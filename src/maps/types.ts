import type { Registered } from '@/core/registry';
import type { Palette } from '@/landscapes/types';
import type { Landmark } from '@/models/kit/landmark';
import type { RopewaySpec } from '@/models/ropeways';

import type { Timetable } from './common/timetable';

export interface EN { e: number; n: number }
/** Where the game's origin lies. In grown country the middle of it may have been settled beforehand. */
export interface Pivot extends EN { middle?: EN }

/** A real take-off. Positions are metres east and north of the grid centre; `heading` is the true course ahead, degrees. */
export interface Site extends EN {
  id: string;
  /** The place it is listed under, where several places share one map. */
  area?: string;
  /** Ways to launch from here (ids of launch modules). */
  launches: readonly string[];
  y: number;
  heading: number;
  landing?: EN;
  strip?: { length: number; width: number };
}

/** What `survey.json` holds, written by tools/maps/build.py. Positions of sites count from the centre. */
export interface Survey extends EN {
  /** Of the detailed area, m. */
  side: number;
  lat: number;
  lon: number;
  /** Bearing of true north on the map grid, degrees. */
  north: number;
  sites: readonly Site[];
}

/** How a mapped area looks. Its folder also holds `map.toml` (what to fetch and where to take off), `survey.json`, `locales` and `landmarks`. */
export interface MapLook {
  /** Lower comes first in the menu. */
  readonly order: number;
  /** Names to list its take-offs under, by the `area` of each; the map's own id if left out. */
  places?: readonly string[];
  palette: Palette;
  /** Relative frequency of tree species: fir, slender fir, pine, broadleaf, gnarled. */
  trees: readonly [number, number, number, number, number];
  /** Height above which only birch grows, m. */
  birch: number;
  /** Height above which there is mostly stone, m. */
  bare: number;
  /** Height of the valley floor, which temperatures refer to, m. */
  valley: number;
  /** Altitude where snow lies all year, m. */
  snowline: number;
  /** Ropeways that differ from the common kinds, by name. */
  ropeways?: Readonly<Record<string, Partial<RopewaySpec>>>;
  /** Fishing villages: how many boats lie at the quays, 0..1. */
  boats?: number;
  /** Colours of walls and roofs by kind of house, where they differ from the usual. */
  paint?: { wall?: Readonly<Record<string, readonly number[]>>; roof?: Readonly<Record<string, readonly number[]>> };
  /** How readily knolls and slopes show bare rock, 0..1. */
  knolls?: number;
  /** Red fishermen's cabins instead of ordinary houses near the sea. */
  houses?: 'rorbu';
}

/** A place in the menu: a mapped area, or one of several names on the same map, so a flight goes on from one to the next. */
export interface PlaceModule extends Registered, MapLook {
  /** Folder and pack of the map it lies on. */
  pack: string;
  survey: Survey;
  /** Buildings and structures modelled by hand, positions from the centre. */
  landmarks: readonly Landmark[];
  /** Trains, buses and ferries that keep time, from `timetable.ts` of the map. */
  timetable: Timetable | null;
}
