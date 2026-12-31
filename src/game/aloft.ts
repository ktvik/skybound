import * as THREE from 'three';
import { crafts } from '@/crafts';
import { NORWAY, places } from '@/maps';
import type { HeightField } from '@/world/heightField';
import type { Weather } from '@/flight/weather';
import type { FlightSetup } from './settings';
import { above, NEAR, type Trip } from './travel';

/** Begins a flight in the middle of the air: over the chosen point, or the take-off if none is chosen, at cruising speed and into the wind. */
export function startAloft(setup: FlightSetup): Trip | undefined {
  if (!setup.aloft) return undefined;
  const { at, agl } = setup.aloft, { glide: [ahead, down], power = 0 } = crafts.get(setup.craft).cruise;
  const real = places.has(setup.near), site = real ? places.get(setup.near).survey.sites.find((s) => s.id === setup.site) : undefined;
  const pivot = at && (setup.near === NORWAY || (site && Math.hypot(at.e - site.e, at.n - site.n) > NEAR)) ? { e: at.e, n: at.n } : undefined;
  return {
    pivot,
    make(field: HeightField, weather: Weather) {
      const { frame } = field.map ?? {}, x = !at || pivot ? 0 : frame ? frame.x(at.e, at.n) : at.e, z = !at || pivot ? 0 : frame ? frame.z(at.e, at.n) : -at.n;
      const y = above(field, x, z, agl), { heading: w } = weather, q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(w.x, w.z)), v = new THREE.Vector3(0, -down, -ahead).applyQuaternion(q).add(weather.wind);
      return {
        setup, pivot, craft: {}, throttle: power, start: [x, y, z],
        stats: { time: 0, distance: 0, maxAltitude: y, startAltitude: y, bestClimb: 0 },
        body: { p: [x, y, z], v: v.toArray(), q: q.toArray(), w: [0, 0, 0] },
      };
    },
  };
}
