import type { LinePoint } from '@/world/features/polyline';
import type { Route, Station } from '@/world/features/routes';
import { tangent } from '@/world/features/polyline';
import type { PackedLine, PackHeader } from './pack';
import type { Frame } from './frame';
import type { PlaceMap } from './map';

/** Roads, railways and streams from the map, in the form the planners of made-up country deliver. */
export interface Surveyed { rivers: LinePoint[][]; routes: Route[]; stations: Station[] }

const trace = (frame: Frame, [e, n, y, bed]: PackedLine | [number[], number[], number[]], w: number): LinePoint[] => e.map((v, i) => ({
  ...frame.spot(v, n[i]!), y: y[i]! / 10, w, bed: bed ? bed[i]! : 1, left: 0, right: 0,
}));

/** A road from the map. Speed in m/s; flow is vehicles per hour both ways through a normal day. */
export const roadOf = (frame: Frame, r: PackHeader['routes'][number]): Route => ({
  kind: r.k, points: trace(frame, r.p, Math.max(r.w / 2 + 0.35, 1.7)), speed: (r.v / 3.6) * 0.95, oneWay: r.one, plain: r.w < 5.4 || !!r.runway,
  flow: r.q ? r.q / 17 : { K: 14, S: 0, P: r.k === 'road' ? 3 : 0 }[r.c] ?? 20,
});
export const streamOf = (frame: Frame, r: PackHeader['rivers'][number]): LinePoint[] => trace(frame, r.p, r.w);

export function survey(map: PlaceMap): Surveyed {
  const { frame, header } = map, line = (p: PackedLine | [number[], number[], number[]], w: number): LinePoint[] => trace(frame, p, w);
  const rail: Route[] = header.rail.map((r) => ({ kind: 'rail', points: line(r.p, 2.6), idle: !r.live }));
  const roads = header.routes.map((r) => roadOf(frame, r));
  // Sidings lie as high as the main line beside them.
  const main = rail.flatMap((r) => r.points);
  for (const y of header.yard ?? []) {
    const p = line([y.p[0], y.p[1], y.p[0].map(() => 0)], 1.9);
    for (const q of p) { let best = 160; for (const o of main) { const d = Math.hypot(o.x - q.x, o.z - q.z); if (d < best) { best = d; q.y = o.y; } } }
    if (p.every((q) => q.y !== 0)) rail.push({ kind: 'rail', points: p, idle: true });
  }
  const stations: Station[] = [];
  for (const [name, type, e, n] of header.stations) {
    const { x, z } = frame.spot(e, n);
    let best = 60, route: Route | null = null, at = 0;
    for (const r of rail) r.points.forEach((p, i) => { const d = Math.hypot(p.x - x, p.z - z); if (d < best && p.bed > 0 && i > 1 && i < r.points.length - 2) { best = d; route = r; at = i; } });
    if (!route) continue;
    const p = (route as Route).points[at]!, t = tangent((route as Route).points, at);
    stations.push({ x: p.x, z: p.z, y: p.y, dx: t.x, dz: t.z, route, at, name, minor: type !== 'S' });
  }
  return { rivers: header.rivers.map((r) => streamOf(frame, r)), routes: [...rail, ...roads], stations };
}
