import { clamp, DEG } from '@/core/math';
import { crafts } from '@/crafts';
import { t } from '@/i18n';
import { launches } from '@/launches';
import { geographic, NORWAY, placeAt, places, suits } from '@/maps';
import { search } from '@/maps/live/search';
import { DAYS_IN } from '@/weather/almanac';
import { norwegianTime } from '@/weather/live';
import { weatherKinds } from '@/weather/types';
import { normaliseSetup, type FlightSetup } from './settings';

/**
 * A flight as an address, to be shared, kept as a bookmark or written by hand:
 * `?loc=60.6286,6.4145&alt=800&date=2027-01-01&time=15:16&craft=paraglider&weather=live`
 *
 * loc      latitude and longitude in either order (or `lat` and `lon` by themselves), a postcode, the name of a place, an address, or a place with a map of its own (`voss`)
 * site     take-off at such a place; without `alt` the flight begins there
 * alt      metres above the ground where the flight begins in the air
 * date     year-month-day (the year makes no difference), or `now`
 * time     hours:minutes, Norwegian time
 * craft, launch, weather     as the game calls them
 * wind, from, cover, base, rain, thermals, turbulence     weather made by hand: m/s, degrees, %, m, mm/h, %, %
 */
const KEYS = ['loc', 'lat', 'lon', 'lng', 'long', 'site', 'alt', 'date', 'time', 'craft', 'launch', 'weather', 'wind', 'from', 'cover', 'base', 'rain', 'thermals', 'turbulence'] as const;
/** Parts of weather made by hand: lowest, highest, and what one of ours is in the address. */
const HAND = { wind: [0, 15, 1], cover: [0, 100, 100], base: [200, 2500, 1], rain: [0, 10, 1], thermals: [0, 100, 100], turbulence: [0, 100, 100] } as const;
/** Where the game is for everybody. The game inside another page, or on a disk, cannot be linked to. */
const HOME = 'https://ktvik.github.io/skybound/';
/** Longest wait for a place to be looked up, ms. */
const PATIENCE = 9000;
/** The mainland with its coast, in degrees. */
const inNorway = (lat: number, lon: number): boolean => lat > 57.5 && lat < 71.6 && lon > 3.5 && lon < 31.6;

/** A point in UTM zone 33 from latitude and longitude, by way of the opposite. */
export function projected(lat: number, lon: number): { e: number; n: number } {
  let e = 500000 + (lon - 15) * 111320 * Math.cos(lat * DEG), n = lat * 111200;
  for (let k = 0; k < 12; k++) {
    // North turns away from the meridian, so each step is turned the same way.
    const g = geographic(e, n), u = (lon - g.lon) * 111320 * Math.cos(lat * DEG), v = (lat - g.lat) * 111200, a = (lon - 15) * DEG * Math.sin(lat * DEG);
    e += u * Math.cos(a) - v * Math.sin(a);
    n += u * Math.sin(a) + v * Math.cos(a);
  }
  return { e, n };
}

interface Where { e: number; n: number; name: string }
/** Finds out where `loc` is. Null when there is no such place. */
async function locate(loc: string): Promise<Where | null> {
  const p = /^(-?\d+(?:\.\d+)?)\s*[,; ]\s*(-?\d+(?:\.\d+)?)$/.exec(loc);
  if (p) { let lat = Number(p[1]), lon = Number(p[2]); if (inNorway(lon, lat)) [lat, lon] = [lon, lat]; return inNorway(lat, lon) ? { ...projected(lat, lon), name: '' } : null; }
  const found = await Promise.race([search(loc), new Promise<never>((_, no) => setTimeout(() => no(new Error('timeout')), PATIENCE))]);
  return found[0] ?? null;
}

function dateOf(text: string): { month: number; day: number } | null {
  const iso = /^(?:\d{4}-)?(\d{1,2})-(\d{1,2})$/.exec(text), no = /^(\d{1,2})\.(\d{1,2})(?:\.(?:\d{2}|\d{4})?)?$/.exec(text), month = Number(iso?.[1] ?? no?.[2]), day = Number(iso?.[2] ?? no?.[1]);
  return month >= 1 && month <= 12 && day >= 1 && day <= DAYS_IN[month - 1]! ? { month, day } : /^(?:\d{4}-)?0?2-29$|^29\.0?2/.test(text) ? { month: 2, day: 28 } : null;
}
function timeOf(text: string): number | null {
  const m = /^(\d{1,2})(?:[:.]?(\d{2}))?$/.exec(text), h = Number(m?.[1]), min = Number(m?.[2] ?? 0);
  return m && h < 24 && min < 60 ? h + min / 60 : null;
}

/** Reads the address the game was opened with. What is not told stays as in `base`; what cannot be understood is left out and named in `trouble`. Null if it tells of no flight. */
export async function fromLink(query: string, base: FlightSetup): Promise<{ setup: FlightSetup; trouble: string[] } | null> {
  const q = new URLSearchParams(query), across = q.get('lon') ?? q.get('lng') ?? q.get('long');
  if (!q.get('loc') && q.get('lat') && across) q.set('loc', `${q.get('lat')},${across}`);
  const get = (k: (typeof KEYS)[number]): string => q.get(k)?.trim() ?? '';
  if (!KEYS.some((k) => get(k))) return null;
  const s: FlightSetup = { ...base }, trouble: string[] = [], bad = (k: (typeof KEYS)[number]): void => { trouble.push(`${k}=${get(k).slice(0, 40)}`); };

  if (get('craft')) {
    const name = get('craft').toLowerCase(), c = crafts.list.find((o) => o.id === name || t(`craft.${o.id}.name`).toLowerCase() === name);
    if (!c) bad('craft'); else if (c.id !== s.craft) { Object.assign(s, { craft: c.id, craftOptions: {}, launch: c.launches[0]!, launchOptions: {} }); if (s.aloft) s.aloft = { ...s.aloft, agl: c.cruise.agl }; }
  }
  const craft = crafts.get(s.craft), agl = Number(get('alt').replace(/\s*m$/, '').replace(',', '.')), high = get('alt') !== '' && agl >= 0;
  if (get('alt') && !high) bad('alt');
  if (get('launch')) { if (craft.launches.includes(get('launch')) && launches.has(get('launch'))) { s.launch = get('launch'); s.launchOptions = {}; } else bad('launch'); }

  if (get('loc')) {
    const id = get('loc').toLowerCase();
    if (id !== NORWAY && places.has(id)) {
      const { sites } = places.get(id).survey, site = sites.some((o) => o.id === get('site')) ? get('site') : '';
      if (get('site') && !site) bad('site');
      Object.assign(s, { near: id, site, aloft: high || !suits(id, craft.launches) ? { agl: high ? agl : craft.cruise.agl, at: null } : null });
      // A take-off that this way of starting cannot use calls for one that can.
      if (site && !get('launch') && !s.aloft) { const way = sites.find((o) => o.id === site)!.launches.find((l) => craft.launches.includes(l)); if (way) s.launch = way; }
    } else {
      const at = await locate(get('loc')).catch((e: unknown) => { console.info('Place not looked up:', String(e)); return null; });
      if (at) { const spot = placeAt(at.e, at.n); Object.assign(s, { near: spot.near, site: spot.site, aloft: { agl: high ? agl : craft.cruise.agl, at: { ...spot.at, name: at.name } } }); } else bad('loc');
    }
  }
  if (high) s.aloft = { agl, at: s.aloft?.at ?? null };

  const now = norwegianTime();
  if (get('date') === 'now') Object.assign(s, get('time') ? { month: now.month, day: now.day } : now);
  else if (get('date')) { const d = dateOf(get('date')); if (d) Object.assign(s, d); else bad('date'); }
  if (get('time')) { const h = timeOf(get('time')); if (h === null) bad('time'); else s.hour = h; }

  const kind = get('weather');
  if (kind) { if (kind === 'live' || kind === 'random' || kind === 'custom' || (weatherKinds as readonly string[]).includes(kind)) { s.weather = kind as FlightSetup['weather']; s.live = null; } else bad('weather'); }
  // The weather right now is only for right now.
  if (s.weather === 'live') { if (get('date') && get('date') !== 'now' || get('time')) s.weather = 'cumulus'; else Object.assign(s, now); }
  const hand = Object.entries(HAND) as [keyof typeof HAND, readonly [number, number, number]][], told = hand.filter(([k]) => get(k));
  if (told.length) {
    if (s.weather !== 'custom') Object.assign(s, { weather: 'custom', cover: 0.3, base: 1300, rain: 0, wind: 3.5, thermals: 0.4, turbulence: 0.25 });
    for (const [k, [lo, hi, one]] of told) { const v = Number(get(k).replace(',', '.')); if (Number.isFinite(v)) s[k] = clamp(v, lo, hi) / one; else bad(k); }
  }
  if (get('from')) { const v = Number(get('from')); if (Number.isFinite(v)) s.windFrom = (((Math.round(v / 45) * 45) % 360) + 360) % 360; else bad('from'); }
  return { setup: normaliseSetup(s), trouble };
}

const two = (v: number): string => String(v).padStart(2, '0');

/** The address of a flight. Null for country of the game's own making, which is nowhere. */
export function linkOf(s: FlightSetup): string | null {
  if (!places.has(s.near)) return null;
  const q: [string, string | number][] = [], { survey } = places.get(s.near), at = s.aloft?.at;
  if (at) {
    // A point on a map of its own counts from the middle of that map.
    const g = s.near === NORWAY ? geographic(at.e, at.n) : geographic(survey.e + at.e, survey.n + at.n);
    q.push(['loc', `${g.lat.toFixed(5)},${g.lon.toFixed(5)}`]);
  } else q.push(['loc', s.near], ['site', s.site]);
  if (s.aloft) q.push(['alt', Math.round(s.aloft.agl)]); else q.push(['launch', s.launch]);
  if (s.weather !== 'live') { const m = Math.round(s.hour * 60) % 1440; q.push(['date', `${new Date().getFullYear()}-${two(s.month)}-${two(s.day)}`], ['time', `${two(Math.floor(m / 60))}:${two(m % 60)}`]); }
  q.push(['craft', s.craft], ['weather', s.weather]);
  if (s.weather === 'custom') for (const [k, [, , one]] of Object.entries(HAND) as [keyof typeof HAND, readonly [number, number, number]][]) q.push([k, Math.round(s[k] * one * 10) / 10]);
  if (s.windFrom >= 0 && s.weather !== 'live') q.push(['from', s.windFrom]);
  let home = HOME;
  try { if (window.top === window && /^https?:$/.test(location.protocol)) home = location.origin + location.pathname; } catch { /* inside another page */ }
  // Commas and colons may stand as they are, and are easier to read so.
  return `${home}?${q.filter(([, v]) => v !== '').map(([k, v]) => `${k}=${encodeURIComponent(v).replace(/%2C/g, ',').replace(/%3A/g, ':')}`).join('&')}`;
}

/** Takes the flight out of the address once the player has chosen something else, so that a reload does not bring it back. */
export function forgetLink(): void {
  const q = new URLSearchParams(location.search);
  if (!KEYS.some((k) => q.has(k))) return;
  for (const k of KEYS) q.delete(k);
  try { history.replaceState(null, '', `${location.pathname}${q.size ? `?${q}` : ''}${location.hash}`); } catch { /* not allowed here */ }
}
