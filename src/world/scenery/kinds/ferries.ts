import * as THREE from 'three';
import { upright } from '@/core/three';
import { smoothstep, turnTo } from '@/core/math';
import { vessels } from '@/models/boats';
import { Flotilla } from '../../boats/fleet';
import { Wakes } from '../../boats/wake';
import type { LinePoint } from '../../features/polyline';
import { smoothLine } from '../../features/polyline';
import { onDuty, Way } from '../../traffic/ways';
import type { LayerModule } from '../../layer';
import { Blocks } from '../solids';

/** Time at each quay, s. Shorter than life, so there is something to see. */
const CALL = 40;

/** Boats in regular service on the routes of the map, and ships that lie still. */
const ferries: LayerModule = {
  id: 'ferries', order: 45,
  create({ field, sea, month, rng, clock }) {
    const { map } = field;
    if (!map || (!map.header.ferries.length && !map.header.ships.length)) return null;
    const { frame, header } = map, group = new THREE.Group(), all: string[] = [];
    const table = map.module.timetable, timed = new Set(table?.lines.filter((l) => l.mode === 'ferry').map((l) => l.id)), ways = new Map<string, { way: Way; level: number; f: (typeof header.ferries)[number] }>();
    const lines = header.ferries.flatMap((f) => {
      const raw = f.p[0].map((e, i) => frame.spot(e, f.p[1][i]!)), quays = [0, ...f.stops.filter((k) => k > 0 && k < raw.length - 1).sort((a, b) => a - b), raw.length - 1];
      // Smooth curves between the quays, but right up to each of them.
      const line = quays.slice(1).flatMap((k, i) => smoothLine(raw.slice(quays[i], k + 1), 2).slice(i ? 1 : 0));
      const level = Math.max(0, ...raw.map((q) => field.waterLevel(q.x, q.z, field.height(q.x, q.z))));
      const track = new Way(line.map((p): LinePoint => ({ ...p, y: level, w: 1, bed: 1, left: 0, right: 0 })));
      const calls = f.stops.map((k) => { let best = 0, d = Infinity; line.forEach((p, i) => { const q = Math.hypot(p.x - raw[k]!.x, p.z - raw[k]!.z); if (q < d) { d = q; best = i; } }); return track.distanceOf(best); });
      if (f.id && timed.has(f.id)) {
        f.names!.forEach((name, i) => track.stops.set(name, calls[i]!));
        ways.set(f.id, { way: track, level, f });
        return [];
      }
      all.push(f.vessel);
      const idle = !!f.months && !f.months.includes(month);
      return { ...f, track, calls, level, s: idle ? 1 : rng() * track.length * 0.6, dir: 1, v: 0, wait: idle ? Infinity : 0, called: -1, heading: NaN };
    });
    // Those with a timetable are where the clock says, and wait at the quay in between.
    const work = onDuty(table, 'ferry', (l) => ways.get(l.id)?.way ?? null).map((duty) => { const w = ways.get(duty.trips[0]!.line.id)!; all.push(w.f.vessel); return { duty, ...w, heading: NaN }; });
    const ships = header.ships.filter((s) => s.months.includes(month)).map((s) => { all.push(s.vessel); return { ...s, ...frame.spot(s.e, s.n), y: (s.y ?? 0) / 10, yaw: -(s.course / 1000 - frame.turn) }; });
    const fleet = new Flotilla(all), wakes = new Wakes(lines.length + work.length), solid = new Blocks(), v = new THREE.Vector3(), m = new THREE.Matrix4();
    group.add(fleet, wakes.mesh);
    for (const s of ships) {
      const l = vessels.get(s.vessel).length * (s.scale ?? 1), big = l > 200;
      solid.add({ x: s.x, z: s.z, cos: Math.cos(s.yaw), sin: Math.sin(s.yaw), w: l * (big ? 0.06 : 0.1), d: l * 0.49, bottom: s.y - 10, top: s.y + l * (big ? 0.145 : 0.24) });
    }
    return {
      object: group,
      update(dt, camera) {
        fleet.begin();
        lines.forEach((b, i) => {
          const long = vessels.get(b.vessel).length * b.scale;
          if (b.wait > 0) b.wait -= dt;
          else {
            // Slow down for the next quay, then turn or carry on.
            let target = b.speed;
            b.calls.forEach((at, k) => { const left = (at - b.s) * b.dir; if (k !== b.called && left >= 0 && left < 600) target = Math.min(target, 0.6 + Math.sqrt(left * 0.16 * Math.max(1, b.speed / 8))); if (k !== b.called && Math.abs(left) < 2.5) { b.called = k; b.wait = CALL; b.v = 0; } });
            if (b.wait <= 0) { b.v += Math.sign(target - b.v) * Math.min(Math.abs(target - b.v), dt * 0.7); b.s += b.dir * b.v * dt; }
            if (b.s >= b.track.length - 1) { if (b.round) { b.s = 1; b.called = 0; b.wait = CALL; } else { b.dir = -1; b.s = b.track.length - 2; b.called = -1; } }
            if (b.s <= 0.5) { b.dir = 1; b.s = 1; }
          }
          const at = b.track.sample(b.s, v);
          if (!at) return;
          const want = b.dir > 0 ? at[0] : at[0] + Math.PI;
          b.heading = Number.isNaN(b.heading) ? want : b.heading + turnTo(b.heading, want) * Math.min(1, dt * (12 / (long + 12)));
          const d = v.distanceTo(camera);
          if (b.level < 0.5 && d < 2500) v.y = sea.at(v.x, v.z).height * Math.min(1, 6 / long);
          fleet.place(b.vessel, upright(m, v, -b.heading, b.scale), d);
          wakes.put(i, v.x, b.level, v.z, b.heading, long, (long * 2 + b.v * 5) * smoothstep(0.5, b.speed, b.v));
        });
        const now = clock() % 86400;
        work.forEach((b, i) => {
          const w = b.duty.at(now), at = w && w.trip.path.sample(Math.min(Math.max(w.s, 0.5), w.trip.path.length - 1), v), slot = lines.length + i, long = vessels.get(b.f.vessel).length * b.f.scale;
          if (!at) { wakes.hide(slot); b.heading = NaN; return; }
          // A car ferry has a bow at each end and never turns round.
          const ends = b.f.vessel === 'ferry', want = w.dir > 0 || ends ? at[0] : at[0] + Math.PI;
          b.heading = Number.isNaN(b.heading) ? want : b.heading + turnTo(b.heading, want) * Math.min(1, dt * (12 / (long + 12)));
          const d = v.distanceTo(camera);
          if (b.level < 0.5 && d < 2500) v.y = sea.at(v.x, v.z).height * Math.min(1, 6 / long);
          fleet.place(b.f.vessel, upright(m, v, -b.heading, b.f.scale), d);
          wakes.put(slot, v.x, b.level, v.z, ends && w.dir < 0 ? b.heading + Math.PI : b.heading, long, (long * 2 + w.speed * 5) * smoothstep(0.5, b.f.speed, w.speed));
        });
        for (const s of ships) { v.set(s.x, s.y, s.z); fleet.place(s.vessel, upright(m, v, s.yaw, s.scale), v.distanceTo(camera)); }
        fleet.end();
      },
      hit: (p, r) => solid.hit(p, r),
    };
  },
};
export default ferries;
