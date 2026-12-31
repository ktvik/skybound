import * as THREE from 'three';
import { lengthOf, trainSets, type TrainSet } from '@/models/trains';
import { containerWagon } from '@/models/vehicles/containerWagon';
import { locomotive } from '@/models/vehicles/locomotive';
import { tankWagon } from '@/models/vehicles/tankWagon';
import { approach, smoothstep } from '@/core/math';
import { pick, range, type Rng } from '@/core/random';
import type { Duty } from '@/maps/common/timetable';
import { Fleet } from '../common';
import { TrainPool } from '../trainPool';
import { onDuty, railway, Siding, Way } from '../ways';
import type { LayerModule } from '../../layer';

const RAIL_TOP = 0.12;
interface Wagon { fleet: number; colour: number; length: number }

const freight = (rng: Rng): Wagon[] => [
  { fleet: 0, colour: pick(rng, [0x9c2a1f, 0x2b5a3c]), length: 18.6 },
  ...Array.from({ length: 9 + Math.floor(rng() * 9) }, (): Wagon => (rng() < 0.7
    ? { fleet: 1, colour: pick(rng, [0x8a2b20, 0x23486e, 0x2e6147, 0xb9762a, 0x8f9498, 0xd8d5cc]), length: 18.6 }
    : { fleet: 2, colour: pick(rng, [0xd0d2d0, 0x3a3e42]), length: 17.6 })),
];

/** Passenger trains by the timetable where the map has one, else as they come, and freight trains when the line is free. */
const trains: LayerModule = {
  id: 'trains', order: 20,
  create({ field, rng, clock }) {
    const { map, features: { plan } } = field, way = railway(plan.routes, map);
    if (!way) return null;
    const towns = plan.stations.filter((s) => !s.minor).map((s) => ({ name: s.name ?? '', ...way.nearest(s.x, s.z) })).filter((s) => s.d < 60);
    for (const s of towns) way.stops.set(s.name, s.s);
    const work: Duty<Way>[] = onDuty(map?.module.timetable, 'rail', () => way);
    const sidings = new Map<string, Siding>();
    for (const y of map?.header.yard ?? []) if (y.track && way.stops.has(y.station!)) sidings.set(y.track, new Siding(way, y.p[0].map((v, i) => map!.frame.spot(v, y.p[1][i]!)), way.stops.get(y.station!)!));

    const group = new THREE.Group(), roaming = trainSets.list.filter((t) => t.roams);
    const pool = new TrainPool(work.length ? work.map((d) => trainSets.get(d.vehicle)) : roaming);
    const fleets = [locomotive(), containerWagon(), tankWagon()].map((g, i) => new Fleet(g, [2, 22, 22][i]!));
    group.add(pool, ...fleets.map((f) => f.mesh));

    /** The one train that keeps no timetable. */
    let loose: { set: TrainSet | null; wagons: Wagon[]; s: number; dir: 1 | -1; speed: number; top: number; dwell: number; called: number } | null = null, wait = 0;
    const send = (s: number, dir: 1 | -1): void => {
      const set = !work.length && rng() < 0.55 ? pick(rng, roaming) : null, wagons = set ? [] : freight(rng), top = set ? Math.min(set.speed, 36) : 21;
      loose = { set, wagons, s, dir, speed: top, top, dwell: 0, called: -1 };
      const n = fleets.map(() => 0);
      for (const c of wagons) fleets[c.fleet]!.paint(n[c.fleet]!++, c.colour);
    };
    /** Whether nothing in the timetable is on the line for the time a freight train needs. */
    const free = (now: number): boolean => { for (let t = -120; t < way.length / 21 + 240; t += 60) if (work.some((d) => { const w = d.at((now + t) % 86400); return w && (w.speed > 0 || !sidings.has(w.trip.track ?? '')); })) return false; return true; };
    if (!work.length) send(way.length * range(rng, 0.25, 0.6), 1);

    const a = new THREE.Vector3(), b = new THREE.Vector3();
    const plain = (s: number, out: THREE.Vector3): boolean | null => { const p = way.sample(s, out); out.y += RAIL_TOP; return p && p[2]; };
    const freightAt = (l: NonNullable<typeof loose>): boolean => {
      const n = fleets.map(() => 0);
      let q = l.s, seen = false;
      for (const c of l.wagons) {
        const slot = n[c.fleet]!++, fleet = fleets[c.fleet]!, front = plain(q - l.dir * 3, a), back = plain(q - l.dir * (c.length - 3), b);
        q -= l.dir * c.length;
        if (front === null || back === null) { fleet.hide(slot); continue; }
        seen = true;
        if (front && back) { fleet.hide(slot); continue; }
        fleet.put(slot, a.clone().add(b).multiplyScalar(0.5), Math.atan2(a.x - b.x, -(a.z - b.z)), Math.atan2(a.y - b.y, Math.hypot(a.x - b.x, a.z - b.z)));
      }
      return seen;
    };
    return {
      object: group,
      update(dt, camera) {
        pool.begin();
        const now = clock();
        const there = work.flatMap((d) => d.at(now % 86400) ?? []);
        for (const w of there) {
          const set = trainSets.get(w.trip.vehicle), side = sidings.get(w.trip.track ?? '');
          // Trains that meet out on the line keep to the right, as at the crossing loops.
          const meet = there.reduce((k, o) => (o.dir !== w.dir && o.speed && w.speed ? Math.max(k, smoothstep(620, 330, Math.abs(o.s - w.s))) : k), 0) * 2.3 * w.dir;
          pool.draw(set, w.s + (w.dir * lengthOf(set)) / 2, w.dir, !side && !meet ? plain : (s, out) => {
            const p = way.sample(s, out), o = side?.at(s) || meet;
            out.y += RAIL_TOP;
            if (p) { out.x += Math.cos(p[0]) * o; out.z += Math.sin(p[0]) * o; }
            return p && p[2];
          }, camera);
        }
        if (!loose) {
          if ((wait -= dt) <= 0) { wait = 30; if (!work.length || free(now)) { const dir = rng() < 0.5 ? 1 : -1; send(dir > 0 ? 0 : way.length, dir); } }
        } else {
          // Brake for the next platform, wait, then carry on.
          const l = loose, long = l.set ? lengthOf(l.set) : 0;
          let target = l.top;
          if (l.dwell > 0) { l.dwell -= dt; target = 0; }
          else if (l.set) towns.forEach(({ s: at }, i) => {
            const left = (at - l.s) * l.dir + long / 2;
            if (i === l.called || left < 0 || left > 900) return;
            target = Math.min(target, Math.sqrt(Math.max(0, left) * 0.9));
            if (left < 1.5) { l.called = i; l.dwell = 14; target = 0; }
          });
          l.speed = approach(l.speed, target, dt * (target < l.speed ? 1.2 : 0.45));
          l.s += l.dir * Math.max(l.speed, l.dwell > 0 ? 0 : 0.4) * dt;
          if (l.set) pool.draw(l.set, l.s, l.dir, plain, camera);
          if (!(l.set ? l.dir > 0 ? l.s - long < way.length : l.s + long > 0 : freightAt(l))) { loose = null; wait = range(rng, 15, 50); fleets.forEach((f) => { for (let i = 0; i < f.mesh.size; i++) f.hide(i); }); }
        }
        pool.end();
      },
    };
  },
};
export default trains;
