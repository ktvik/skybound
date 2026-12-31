import { t } from '@/i18n';
import { places } from '@/maps';
import { clock, departures } from '@/maps/common/timetable';
import { packs, type PackedBuilding, type PackHeader } from '@/maps/common/pack';
import { Atlas, type Sheet } from '@/maps/common/atlas';
import { BLOCK } from '@/maps/common/country';
import type { World } from '@/world/world';

/** Scale from which blocks of the country are fetched in full, px/m. */
const CLOSE = 0.006;

/** What the map draws at one point. */
export interface MapSample { /** Off the map. */ blank?: boolean; height: number; water: boolean; wood: number; farm: number; town: number; bare: number }
export type LineKind = 'trunk' | 'mainline' | 'main' | 'road' | 'track' | 'rail' | 'lift' | 'power' | 'piste' | 'river';
export interface MapLine { kind: LineKind; /** East and north in turn, m. */ p: Float32Array; w: number; box: [number, number, number, number]; tunnel?: Uint8Array }
export type LabelKind = 'place' | 'town' | 'hamlet' | 'peak' | 'hill' | 'water' | 'tarn' | 'land' | 'farm' | 'poi' | 'site';
export interface MapLabel { /** Shows from this scale on, px/m, if not as its kind does. */ from?: number; name: string; kind: LabelKind; e: number; n: number; /** What sort of point of interest. */ poi?: string; /** What leaves from here next, by the timetable. */ next?: string }

/** The world as a map with north up. Real places use the surveyed grid, made-up ones the game's own axes. */
export interface MapSource {
  key: string;
  /** The area one can look at and travel in: west, south, east, north, m. */
  box: readonly [number, number, number, number];
  real: boolean;
  e(x: number, z: number): number;
  n(x: number, z: number): number;
  x(e: number, n: number): number;
  z(e: number, n: number): number;
  sample(e: number, n: number, out: MapSample): void;
  lines: MapLine[];
  /** Corners of houses, four or more each: east and north in turn. */
  houses: Float32Array[];
  labels: MapLabel[];
  /** Roads, streams and houses of a map in squares, which are only fetched when somebody looks. Fills `lines` and `houses`. */
  more?: () => Promise<void>;
  /** The rest of the country, coarse until one looks closer: call it with what the view takes in. `changed` tells of an area that is known better now. */
  look?: (view: readonly [number, number, number, number], scale: number, changed: (area: readonly number[] | null) => void) => void;
  /** Areas mapped in detail. */
  detailed?: readonly (readonly [number, number, number, number])[];
}

/** The next trains, buses or boats from a stop. */
function timesAt(world: World, ...stops: string[]): string | undefined {
  const table = world.field.map?.module.timetable;
  if (!table) return undefined;
  return departures(table, stops, world.forecast.time, stops.length > 1 ? 6 : 4).map((d) => `${clock(d.at)} ${d.line} ${d.to}`).join(' · ') || undefined;
}

const poi = (name: string, sort: string, e: number, n: number): MapLabel => ({ name, kind: 'poi', poi: sort, e, n });

function line(kind: LineKind, w: number, p: Float32Array, tunnel?: Uint8Array): MapLine {
  const box: MapLine['box'] = [Infinity, Infinity, -Infinity, -Infinity];
  for (let i = 0; i < p.length; i += 2) { box[0] = Math.min(box[0], p[i]!); box[1] = Math.min(box[1], p[i + 1]!); box[2] = Math.max(box[2], p[i]!); box[3] = Math.max(box[3], p[i + 1]!); }
  return { kind, p, w, box, tunnel };
}
const pairs = (e: readonly number[], n: readonly number[]): Float32Array => { const a = new Float32Array(e.length * 2); e.forEach((v, i) => { a[i * 2] = v / 10; a[i * 2 + 1] = n[i]! / 10; }); return a; };

type Everything = Pick<PackHeader, 'rivers' | 'routes' | 'buildings'>;
/** Kept once fetched: the map is looked at again and again. */
const everything = new Map<string, Promise<Everything>>();
async function wholeMap(pack: string, { count, group }: NonNullable<PackHeader['tiles']>): Promise<Everything> {
  const n = Math.ceil(count / group), [l, ...h] = await Promise.all(['lines', ...Array.from({ length: n * n }, (_, k) => `h${k % n}_${Math.floor(k / n)}`)].map((f) => packs.piece(pack, f)));
  return { rivers: l!.header.rivers, routes: l!.header.routes, buildings: h.flatMap((p) => p.header.buildings) };
}

/** Everything the map needs to know about the world as it is now. `key` changes with the country, not with the origin. */
export function mapSource(world: World, key: string): MapSource {
  const { field } = world, { map } = field;
  if (!map) {
    const cover = { forest: 0, farm: 0, sand: 0, snowline: 0 }, f = field.features;
    return {
      key, box: [-5600, -5600, 5600, 5600], real: false, e: (x) => x, n: (_x, z) => -z, x: (e) => e, z: (_e, n) => -n,
      sample(e, n, o) {
        const h = (o.height = field.height(e, -n));
        field.surface(e, -n, h, 0.05, cover);
        o.water = h < 0 || f.water(e, -n) > h; o.wood = cover.forest; o.farm = cover.farm; o.town = 0; o.bare = h > cover.snowline ? 1 : 0;
      },
      lines: [
        ...f.rivers.map((r) => line('river', 2 * (r[0]?.w ?? 3), new Float32Array(r.flatMap((p) => [p.x, -p.z])))),
        ...f.plan.routes.map((r) => line(r.kind === 'rail' ? 'rail' : r.kind === 'track' ? 'track' : 'road', 7, new Float32Array(r.points.flatMap((p) => [p.x, -p.z])), Uint8Array.from(r.points, (p) => (p.bed < 0 ? 1 : 0)))),
      ],
      houses: [],
      labels: [
        ...f.plan.hamlets.map((p, i) => poi(t('poi.hamletNo', { n: i + 1 }), 'hamlet', p.x, -p.z)),
        ...f.plan.stations.map((s, i) => poi(s.name ?? t('poi.stationNo', { n: i + 1 }), 'station', s.x, -s.z)),
        ...(f.harbour ? [poi(t('poi.harbour'), 'harbour', f.harbour.x, -f.harbour.z)] : []),
        poi(t('poi.landing'), 'airfield', field.target.x, -field.target.z),
      ],
    };
  }
  const { frame, header: h, module } = map, pack = module.pack, dug = (bed: readonly number[]): Uint8Array => Uint8Array.from(bed, (b) => (b < 0 ? 1 : 0));
  const outline = (b: PackedBuilding): Float32Array => {
    if (Array.isArray(b[10]) && b[10].length > 5) return Float32Array.from(b[10], (v) => v / 10);
    const c = Math.cos(b[4] / 1000), s = Math.sin(b[4] / 1000), w = b[2] / 20, d = b[3] / 20;
    return Float32Array.from([[-w, -d], [w, -d], [w, d], [-w, d]].flatMap(([u, v]) => [b[0] / 10 + u! * c - v! * s, b[1] / 10 + u! * s + v! * c]));
  };
  const nature = (l: Pick<PackHeader, 'rivers' | 'routes'>): MapLine[] => [
    ...l.rivers.filter((r) => r.w > 1.2).map((r) => line('river', r.w * 2, pairs(r.p[0], r.p[1]))),
    ...l.routes.map((r) => line(r.k === 'track' ? 'track' : r.c === 'E' || r.c === 'R' || r.c === 'F' ? 'main' : 'road', r.w, pairs(r.p[0], r.p[1]), dug(r.p[3]))),
  ];
  const houses = h.buildings.map(outline), lines: MapLine[] = nature(h), { tiles } = h;
  lines.push(
      ...h.rail.map((r) => line('rail', 4, pairs(r.p[0], r.p[1]), dug(r.p[3]))),
      ...h.pistes.map((r) => line('piste', 20, pairs(r.p[0], r.p[1]))),
      ...h.power.map((r) => line('power', 2, pairs(r[0], r[1]))),
      ...h.ropes.map((r) => line('lift', 4, pairs(r.p.map((q) => q[0]), r.p.map((q) => q[1])))),
  );
  const labels: MapLabel[] = [
    ...places.list.filter((p) => p.pack === pack).flatMap((p) => p.survey.sites.map((s) => ({ name: `site.${s.id}`, kind: 'site' as const, e: s.e, n: s.n }))),
    ...(h.pois ?? []).map(([name, e, n, , kind]) => poi(name, kind, e / 10, n / 10)),
    ...h.stations.filter((s) => s[1] === 'S').map(([name, , e, n]) => ({ ...poi(t('poi.stationOf', { name }), 'station', e / 10, n / 10), next: timesAt(world, name, `${name} stasjon`) })),
    ...(h.buses ?? []).flatMap((b) => b.stops.map(([name, i]) => ({ ...poi(name, 'bus', b.p[0][i]! / 10, b.p[1][i]! / 10), next: timesAt(world, name) }))).filter((l, i, all) => l.next && !/[<>]|stasjon$/.test(l.name) && all.findIndex((o) => o.name === l.name) === i),
    ...h.ferries.flatMap((f) => (f.names ?? []).map((name, k) => { const i = f.stops[k]!; return { ...poi(name, 'ferry', f.p[0][i]! / 10, f.p[1][i]! / 10), next: timesAt(world, name) }; })).filter((l) => l.next),
    ...h.ropes.filter((r) => r.name).map((r) => { const [e, n] = r.p.at(-1)!; return poi(r.name, 'lift', e / 10, n / 10); }),
    ...(h.names ?? []).map(([name, kind, e, n]) => ({ name, kind: kind as LabelKind, e: e / 10, n: n / 10 })),
  ], { e: E, n: N } = module.survey, reach = map.reach - 700, box: [number, number, number, number] = [-reach, -reach, reach, reach];
  let atlas: Atlas | null = null, asked = false;
  const inside = (e: number, n: number): boolean => Math.max(Math.abs(e), Math.abs(n)) < reach, fresh = new Map<Sheet, { lines: Set<MapLine>; labels: Set<MapLabel>; houses: Set<Float32Array> }>(), detailed: [number, number, number, number][] = [];
  for (const p of new Map(places.list.filter((q) => q.survey.side && q.pack !== pack).map((q) => [q.pack, q])).values()) {
    const { survey: s } = p, h2 = s.side / 2, u = s.e - E, v = s.n - N;
    detailed.push([u - h2, v - h2, u + h2, v + h2]);
  }
  const shift = (p: ArrayLike<number>): Float32Array => Float32Array.from(p, (v, i) => v - (i % 2 ? N : E));
  /** Lines and names of a block, where the map one is on does not have its own. */
  const spread = (s: Sheet): void => {
    const own = { lines: new Set<MapLine>(), labels: new Set<MapLabel>(), houses: new Set<Float32Array>() }, free = (l: MapLine): boolean => !(inside(l.box[0], l.box[1]) && inside(l.box[2], l.box[3]));
    const put = (l: MapLine): void => { if (free(l)) { own.lines.add(l); lines.push(l); } };
    for (const b of s.brooks) put(line('river', b.w * 2, shift(b.p)));
    for (const r of s.roads) { const p = shift(r.p); put(line(r.track ? 'track' : r.c === 'E' || r.c === 'R' || r.c === 'F' ? 'main' : 'road', r.track ? 3 : 6, p, r.m < 0 ? new Uint8Array(p.length / 2).fill(1) : undefined)); }
    for (const r of s.rail) { const p = shift(r.p); put(line('rail', 4, p, r.m < 0 ? new Uint8Array(p.length / 2).fill(1) : undefined)); }
    for (const l of s.power) put(line('power', 2, shift(l.p)));
    for (const [name, kind, e, n] of s.names) if (!inside(e - E, n - N)) { const l: MapLabel = { name, kind: kind as LabelKind, e: e - E, n: n - N }; own.labels.add(l); labels.push(l); }
    for (const [e, n] of s.houses) if (!inside(e - E, n - N)) { const x = e - E, y = n - N, q = Float32Array.of(x - 6, y - 5, x + 6, y - 5, x + 6, y + 5, x - 6, y + 5); own.houses.add(q); houses.push(q); }
    fresh.set(s, own);
  };
  const drop = (s: Sheet): void => {
    const own = fresh.get(s);
    if (!own) return;
    const keep = <T>(list: T[], gone: Set<T>): void => { let k = 0; for (const v of list) if (!gone.has(v)) list[k++] = v; list.length = k; };
    keep(lines, own.lines); keep(labels, own.labels); keep(houses, own.houses); fresh.delete(s);
  };
  const areaOf = (s: Sheet): number[] => [s.i * BLOCK - E, s.j * BLOCK - N, (s.i + 1) * BLOCK - E, (s.j + 1) * BLOCK - N];
  /** The overview: main roads, railways, and names that can be read from far off. */
  const sketch = (a: Atlas): void => {
    const { over } = a, path = (e: number[], n: number[]): Float32Array => { const p = new Float32Array(e.length * 2); let x = over.e - E, y = over.n - N; e.forEach((d, i) => { x += d; y += n[i]!; p[i * 2] = x; p[i * 2 + 1] = y; }); return p; };
    for (const [, m, e, n] of over.main) lines.push({ ...line('trunk', 6, path(e, n)), tunnel: undefined, w: m < 0 ? 5 : 6 });
    for (const [, e, n] of over.rail) lines.push(line('mainline', 4, path(e, n)));
    for (const [name, kind, e, n] of over.names) labels.push({ name, kind: kind as LabelKind, e: e + over.e - E, n: n + over.n - N, from: kind === 'town' ? 0 : kind === 'hamlet' ? 0.004 : 0.0022 });
    for (const p of new Map(places.list.filter((q) => q.survey.side).map((q) => [q.pack, q])).values()) labels.push({ name: t(`place.${p.id}`), kind: 'place', e: p.survey.e - E, n: p.survey.n - N });
    const [w, s, e, n] = a.box; box.splice(0, 4, w - E, s - N, e - E, n - N);
  };
  return {
    key: pack, box, real: true, detailed,
    look(view, scale, changed) {
      if (!atlas) { if (!asked) { asked = true; void Atlas.open().then((a) => { atlas = a; sketch(a); for (const s of a.open) spread(s); changed(null); }, () => { asked = false; }); } return; }
      if (scale > CLOSE) atlas.look([view[0] + E, view[1] + N, view[2] + E, view[3] + N], (s, gone) => { if (gone) drop(s); else { spread(s); changed(areaOf(s)); } });
    },
    e: (x, z) => frame.east(x, z), n: (x, z) => frame.north(x, z), x: (e, n) => frame.x(e, n), z: (e, n) => frame.z(e, n),
    sample(e, n, o) {
      if (!inside(e, n)) {
        const s = atlas?.at(e + E, n + N), land = s ? s.land & 127 : 0, wood = !!s && s.land >= 128;
        o.blank = !s || s.unknown; o.height = s && !s.unknown ? s.height : 1; o.water = !!s && !s.unknown && (s.water || s.height < 0); o.wood = wood ? 0.8 : 0; o.farm = land === 1 ? 1 : 0; o.town = land === 2 || land >= 6 ? 1 : 0; o.bare = land === 5 || (!wood && o.height > module.bare) ? 1 : 0;
        return;
      }
      o.blank = false;
      const x = frame.x(e, n), z = frame.z(e, n), y = map.height(x, z);
      o.height = y; o.water = y < 0 || map.water(x, z) > -1e3; o.wood = map.wood(x, z); o.farm = map.farm(x, z); o.town = Math.max(map.garden(x, z), map.paved(x, z)); o.bare = y > module.bare ? 1 : 0;
    },
    lines,
    more: tiles && (() => (everything.get(pack) ?? everything.set(pack, wholeMap(pack, tiles)).get(pack)!).then((all) => { lines.unshift(...nature(all)); houses.push(...all.buildings.map(outline)); }, () => { everything.delete(pack); })),
    houses,
    labels,
  };
}
