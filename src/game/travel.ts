import * as THREE from 'three';
import type { PlaceMap } from '@/maps';
import type { EN, Pivot } from '@/maps/types';
import type { Weather } from '@/flight/weather';
import type { HeightField } from '@/world/heightField';
import type { SavedFlight, Waypoint } from './session';
import type { FlightSetup } from './settings';

/** Beyond this the origin moves along, m: roads, shores and fields are laid out round it. */
export const NEAR = 3500;
/** Lowest arrival over the ground, and over anything close by, m. */
const LOWEST = 150, CLEAR = 70;

/** Grown country is left for the next piece of it this far from its edge, m: the window of squares must still be full. */
export const EDGE = 9500;

export interface Trip {
  /** What to fly with over there, when it is another map. */
  setup?: FlightSetup;
  pivot?: Pivot;
  /** The flight as it goes on over there. Ask once that country is built. */
  make(field: HeightField, weather: Weather): SavedFlight;
}

/** Height to put a craft at: `agl` over the ground, and clear of everything close by. */
export function above(field: HeightField, x: number, z: number, agl: number): number {
  let y = field.top(x, z) + agl;
  for (let i = 0; i < 12; i++) for (const r of [140, 320]) y = Math.max(y, field.top(x + Math.sin(i * 0.524) * r, z + Math.cos(i * 0.524) * r) + CLEAR);
  return y;
}

/**
 * Moves a flight to the air over another point of the same country, as high above the ground as it was.
 * @param goal the same point as the place counts, or null in made-up country, where the origin stays put
 */
export function planTrip(saved: SavedFlight, to: Waypoint, goal: EN | null, agl: number): Trip {
  const far = goal !== null && Math.hypot(to.x, to.z) > NEAR, pivot = far ? goal : saved.pivot, shift = far ? to : { x: 0, z: 0 };
  return carry(saved, saved.setup, pivot, (x, z) => ({ x: x - shift.x, z: z - shift.z }), to, agl);
}

/**
 * Moves a flight on to another map. The two may be turned against each other, since each faces its own take-off.
 * @param from the map it leaves
 * @param to where on the old map it goes; its own position lets it fly straight on
 * @param agl height above the ground, or null to keep its altitude
 */
export function planCrossing(saved: SavedFlight, setup: FlightSetup, from: PlaceMap, to: Waypoint, agl: number | null): Trip {
  const { frame } = from, { survey } = from.module, pivot = { ...setup.aloft!.at! };
  return {
    pivot,
    make(field, weather) {
      const map = field.map!, there = (x: number, z: number): { x: number; z: number } => { const u = frame.east(x, z) + survey.e - map.module.survey.e, v = frame.north(x, z) + survey.n - map.module.survey.n; return { x: map.frame.x(u, v), z: map.frame.z(u, v) }; };
      return carry(saved, setup, pivot, there, to, agl).make(field, weather);
    },
  };
}

/** @param move turns points of the old country into the new; the way things face follows along. */
function carry(saved: SavedFlight, setup: FlightSetup, pivot: EN | undefined, move: (x: number, z: number) => { x: number; z: number }, to: Waypoint, agl: number | null): Trip {
  return {
    pivot,
    make(field) {
      const { x, z } = move(to.x, to.z), [ox, oy, oz] = saved.body.p as [number, number, number], [sx, sy, sz] = saved.start as [number, number, number], w = saved.waypoint;
      const o = move(0, 0), a = move(0, -1000), turn = new THREE.Quaternion().setFromAxisAngle(UP, Math.atan2(-(a.x - o.x), -(a.z - o.z)));
      const y = agl === null ? Math.max(oy, above(field, x, z, 40)) : above(field, x, z, Math.max(agl, LOWEST)), back = new THREE.Vector3(ox - sx, 0, oz - sz).applyQuaternion(turn), goal = w && Math.hypot(w.x - to.x, w.z - to.z) > 150 ? move(w.x, w.z) : null;
      return {
        ...saved, setup, pivot,
        body: { ...saved.body, p: [x, y, z], v: new THREE.Vector3().fromArray(saved.body.v).applyQuaternion(turn).toArray(), q: new THREE.Quaternion().fromArray(saved.body.q as [number, number, number, number]).premultiply(turn).toArray() },
        // What has been flown so far counts, the trip does not.
        start: [x - back.x, sy, z - back.z], waypoint: goal ? { ...w!, ...goal } : undefined,
      };
    },
  };
}
const UP = new THREE.Vector3(0, 1, 0);
