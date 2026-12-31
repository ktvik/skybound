import * as THREE from 'three';
import { smoothstep } from '@/core/math';
import type { PlaceMap } from '@/maps/common/map';
import { duties, trips, type Duty, type Line, type Path, type Timetable } from '@/maps/common/timetable';
import type { LinePoint } from '../features/polyline';
import type { Route } from '../features/routes';
import { Track } from './common';

/** A track that knows its stops by name. */
export class Way extends Track implements Path {
  readonly stops = new Map<string, number>();
  constructor(line: readonly LinePoint[]) { super(line); }

  /** How far along the point nearest to a place is, and how far off it lies. */
  nearest(x: number, z: number): { s: number; d: number } {
    let best = 0, d = Infinity;
    this.line.forEach((p, i) => { const q = Math.hypot(p.x - x, p.z - z); if (q < d) { d = q; best = i; } });
    return { s: this.distanceOf(best), d };
  }
}

/** The pieces of a railway joined into one, from the western end of the map to the eastern. */
export function railway(routes: readonly Route[], map: PlaceMap | null): Way | null {
  const rest = routes.filter((r) => r.kind === 'rail' && !r.idle).map((r) => [...r.points]);
  if (!rest.length) return null;
  let line = rest.shift()!;
  const gap = (a: LinePoint, b: LinePoint): number => Math.hypot(a.x - b.x, a.z - b.z);
  for (let found = true; found; ) {
    found = false;
    for (let i = 0; i < rest.length; i++) {
      const p = rest[i]!, turned = [...p].reverse(), tail = line.at(-1)!, head = line[0]!, next = [p, turned].find((q) => gap(tail, q[0]!) < 45), before = [p, turned].find((q) => gap(head, q.at(-1)!) < 45);
      if (!next && !before) continue;
      // The pieces overlap by a point or so.
      line = next ? [...line, ...next.filter((q) => gap(q, tail) > 6)] : [...before!.filter((q) => gap(q, head) > 6), ...line];
      rest.splice(i, 1); found = true; break;
    }
  }
  if (map && map.frame.east(line[0]!.x, line[0]!.z) > map.frame.east(line.at(-1)!.x, line.at(-1)!.z)) line.reverse();
  return new Way(line);
}

/** How far to the side of the main line a station track runs, by the distance along the line; 0 where it has joined it. */
export class Siding {
  private readonly off = new Map<number, number>();
  private readonly step = 6;
  constructor(way: Way, p: readonly { x: number; z: number }[], at: number) {
    const v = new THREE.Vector3(), reach = 900;
    const raw: [number, number][] = [];
    for (let k = Math.ceil((at - reach) / this.step); k * this.step < at + reach; k++) {
      const dir = way.sample(k * this.step, v);
      if (!dir) continue;
      // Where the siding crosses the line square to the track.
      const tx = Math.sin(dir[0]), tz = -Math.cos(dir[0]);
      let found = NaN;
      for (let i = 1; i < p.length; i++) {
        const a = p[i - 1]!, b = p[i]!, sa = (a.x - v.x) * tx + (a.z - v.z) * tz, sb = (b.x - v.x) * tx + (b.z - v.z) * tz;
        if (sa * sb > 0 || sa === sb) continue;
        const t = sa / (sa - sb), o = (a.x + (b.x - a.x) * t - v.x) * -tz + (a.z + (b.z - a.z) * t - v.z) * tx;
        if (Math.abs(o) < 25 && !(Math.abs(found) < Math.abs(o))) found = o;
      }
      if (found === found) raw.push([k, found]);
    }
    if (!raw.length) return;
    // Where the drawing ends before the points, the last metres lead back to the line.
    const [k0, o0] = raw[0]!, [k1, o1] = raw.at(-1)!, n = 14;
    for (let i = 1; i < n; i++) { this.off.set(k0 - i, o0 * smoothstep(n, 0, i)); this.off.set(k1 + i, o1 * smoothstep(n, 0, i)); }
    for (const [k, o] of raw) this.off.set(k, o);
  }
  at(s: number): number { const k = Math.floor(s / this.step), t = s / this.step - k, a = this.off.get(k) ?? 0, b = this.off.get(k + 1) ?? 0; return a + (b - a) * t; }
}

/** Every vehicle of one mode in the timetable of a map. `way` finds what a line runs along. */
export function onDuty(table: Timetable | null | undefined, mode: Line['mode'], way: (line: Line) => Way | null): Duty<Way>[] {
  const all = (table?.lines ?? []).filter((l) => l.mode === mode).flatMap((l) => { const w = way(l); return w ? trips(l, w) : []; });
  return duties(all);
}
