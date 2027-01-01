import type { Landmark } from '@/models/kit/landmark';
import { registryOf } from '@/core/registry';
import { DEG } from '@/core/math';
import { observe } from '@/weather/almanac';
import type { Landscape } from '@/landscapes/types';
import type { LandformFactory } from '@/launches/types';
import { Frame } from './common/frame';
import { moved, siteLandform } from './common/landform';
import { PlaceMap } from './common/map';
import { GROWN, packs } from './common/pack';
import { REACH } from './common/country';
import type { Timetable } from './common/timetable';
import type { EN, Pivot, MapLook, PlaceModule, Site, Survey } from './types';

const looks = import.meta.glob<MapLook>(['./*/index.ts', '!./live/**'], { eager: true, import: 'default' });
const surveys = import.meta.glob<Survey>('./*/survey.json', { eager: true, import: 'default' });
const timetables = import.meta.glob<Timetable>(['./*/timetable.ts', '!./common/**'], { eager: true, import: 'default' });
const landmarks = import.meta.glob<Landmark>('./*/landmarks/*.ts', { eager: true, import: 'default' });

/** Everything in the folder of a map, listed once for each name it has. */
function placesOn(path: string, look: MapLook): PlaceModule[] {
  const pack = path.split('/')[1]!, survey = surveys[`./${pack}/survey.json`];
  // Not built yet: tools/maps/build.py writes the survey and the pack.
  if (!survey) return pack === NORWAY ? [{ ...look, id: NORWAY, pack: NORWAY, landmarks: [], timetable: null, survey: { e: 0, n: 0, side: 0, lat: 0, lon: 0, north: 0, sites: [] } }] : [];
  const own = Object.entries(landmarks).filter(([p]) => p.startsWith(`./${pack}/`)).map(([, l]) => ({ ...l, e: l.e - survey.e, n: l.n - survey.n }));
  return (look.places ?? [pack]).map((id, i) => ({ ...look, id, order: look.order + i / 100, pack, landmarks: own, timetable: timetables[`./${pack}/timetable.ts`] ?? null, survey: look.places ? { ...survey, sites: survey.sites.filter((s) => s.area === id) } : survey }));
}

/** The place that is all of Norway: positions count from the zero point of UTM zone 33 itself. */
export const NORWAY = 'norge';

/** Real places. A new folder is all it takes: see README. */
export const places = registryOf<PlaceModule>('place', Object.entries(looks).flatMap(([path, look]) => placesOn(path, look)));

export const sitesFor = (place: string, launch: string): readonly Site[] => places.get(place).survey.sites.filter((s) => s.launches.includes(launch));
/** Whether a craft with these launches can leave from the place at all. */
export const suits = (place: string, launches: readonly string[]): boolean => launches.some((l) => sitesFor(place, l).length > 0);

/** The take-off and the landing field are levelled when the country is made, so the exact ground there must be known by then. */
async function layStart(map: PlaceMap, site: Site): Promise<void> {
  // In grown country nothing is levelled.
  if (!map.header.tiles || map.module.pack.startsWith(GROWN)) return;
  const squares = new Set<number>(), around = (p: EN, r: number): void => { for (const a of [-r, 0, r]) for (const b of [-r, 0, r]) squares.add(map.square(p.e + a, p.n + b)); };
  around(site, 150 + (site.strip?.length ?? 0));
  if (site.landing) around(site.landing, 150);
  await Promise.all([...squares].filter((k) => k >= 0).map(async (k) => map.lay(k, await packs.piece(map.module.pack, map.file(k)))));
}

/** Where one begins in Norway without having chosen: Galdhøpiggen. */
export const START: EN & { name: string } = { e: 146009, n: 6851895, name: 'Galdhøpiggen' };
/** Middles of grown country lie on whole cells of the seed. */
const RASTER = 3840;

/** Middle of the country that is grown for a point, and what it is called. */
export const middleOf = (p: EN): EN => ({ e: Math.round(p.e / RASTER) * RASTER, n: Math.round(p.n / RASTER) * RASTER });
export const grownName = (m: EN): string => `${GROWN}${m.e}_${m.n}`;

/** The module for country grown round a point. */
function wilds(p: EN & { middle?: EN }): PlaceModule {
  const { e, n } = p.middle ?? middleOf(p), { lat, lon } = geographic(p.e, p.n), base = places.get(NORWAY), far = Math.max(0, lat - 60);
  // The tree line sinks towards the north.
  const bare = Math.max(320, 1130 - far * 88);
  return {
    ...base, pack: grownName({ e, n }), bare, birch: bare * 0.82, snowline: Math.max(900, 1680 - far * 78),
    survey: { e, n, side: REACH * 2, lat, lon, north: Math.atan(Math.tan((15 - lon) * DEG) * Math.sin(lat * DEG)) / DEG, sites: [{ id: '', e: p.e - e, n: p.n - n, y: 0, heading: 0, launches: [] }] },
  };
}

/** Latitude and longitude of a point in UTM zone 33, good to some metres. */
export function geographic(e: number, n: number): { lat: number; lon: number } {
  const a = 6378137, f = 1 / 298.257222, e2 = f * (2 - f), k = 0.9996, m = n / k, mu = m / (a * (1 - e2 / 4 - (3 * e2 * e2) / 64)), q = (1 - Math.sqrt(1 - e2)) / (1 + Math.sqrt(1 - e2));
  const p = mu + (1.5 * q - (27 * q ** 3) / 32) * Math.sin(2 * mu) + ((21 * q * q) / 16) * Math.sin(4 * mu) + ((151 * q ** 3) / 96) * Math.sin(6 * mu);
  const s = Math.sin(p), c = Math.cos(p), t = Math.tan(p) ** 2, h = (e2 / (1 - e2)) * c * c, N = a / Math.sqrt(1 - e2 * s * s), R = (a * (1 - e2)) / (1 - e2 * s * s) ** 1.5, d = (e - 500000) / (N * k);
  return {
    lat: (p - ((N * Math.tan(p)) / R) * ((d * d) / 2 - ((5 + 3 * t + 10 * h) * d ** 4) / 24 + ((61 + 90 * t) * d ** 6) / 720)) / DEG,
    lon: 15 + (d - ((1 + 2 * t + h) * d ** 3) / 6 + ((5 + 28 * t + 24 * t * t) * d ** 5) / 120) / c / DEG,
  };
}

/** Detailed ground must reach at least this far beyond a point for its map to be the right one, m. */
const MARGIN = 2500;
export interface Spot { near: string; site: string; /** The point, counted as the place counts. */ at: EN }
/** The best map for a point in UTM zone 33: a detailed one where there is one, else country grown on the spot. */
export function placeAt(e: number, n: number, prefer = '', margin = MARGIN): Spot {
  let best: Spot | null = null, least = Infinity;
  for (const p of places.list) {
    // The map one is on is good right out to its edge.
    const { survey: s } = p, u = e - s.e, v = n - s.n, reach = s.side / 2 - (p.pack === prefer ? 700 : margin);
    if (p.id === NORWAY || Math.max(Math.abs(u), Math.abs(v)) > reach) continue;
    for (const o of s.sites) { const d = Math.hypot(o.e - u, o.n - v) + (p.pack === prefer ? 0 : 1e6); if (d < least) { least = d; best = { near: p.id, site: o.id, at: { e: u, n: v } }; } }
  }
  return best ?? { near: NORWAY, site: '', at: { e, n } };
}

/** Loads the map and turns it into a landscape that a launch can use like any other. */
export async function openPlace(id: string, siteId: string, launch: string, pivot?: Pivot): Promise<{ landscape: Landscape; landform: LandformFactory; home: { x: number; z: number }; survey: Survey }> {
  const grown = id === NORWAY, module = grown ? wilds(pivot ?? START) : places.get(id), { survey } = module, options = grown ? survey.sites : sitesFor(id, launch), site = options.find((s) => s.id === siteId) ?? options[0] ?? survey.sites.find((s) => s.id === siteId) ?? survey.sites[0]!;
  // Over open country there is no take-off to level the ground for.
  if (grown || !options.length) launch = 'planeDrop';
  if (grown) pivot = undefined;
  // The game's origin lies at the take-off, or where the player has travelled to; the compass stays as it was.
  const start = new Frame(site, module.survey), frame = pivot ? new Frame({ ...site, ...pivot }, module.survey) : start, map = new PlaceMap(await packs.load(module.pack), frame, module);
  await layStart(map, site);
  const landscape: Landscape = {
    id, map, order: 0, palette: module.palette, trees: module.trees, settlement: 0,
    create: () => ({
      height: (x, z) => map.height(x, z),
      surface(x, z, _h, _slope, out) {
        out.forest = map.wood(x, z); out.farm = map.farm(x, z);
        // Gardens and churchyards are tended: no bare rock or heather there.
        if (map.module.knolls) out.farm = Math.max(out.farm, map.garden(x, z) * 0.19); out.sand = 0;
        out.snowline = map.ice(x, z) > 0.4 ? 0 : module.snowline;
      },
    }),
  };
  return { landscape, landform: pivot ? moved(siteLandform(start, launch), start.point(pivot)) : siteLandform(start, launch), home: frame.point(site), survey };
}

/** Sun, moon and stars as seen from a place, or from Voss for made-up country. */
export function lookFrom(s: Survey | null): void {
  observe(s?.lat ?? 60.63, s?.lon ?? 6.42);
}
export type { PlaceModule, Site } from './types';
export type { PlaceMap } from './common/map';
