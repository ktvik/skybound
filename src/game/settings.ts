import type { Overrides } from '@/controls/bindings';
import type { DeviceChoice } from '@/controls/device';
import { cameraModes, type CameraMode } from './cameraRig';
import { crafts } from '@/crafts';
import { launches } from '@/launches';
import { resolveOptions, type OptionValues } from '@/core/options';
import { randomSeed } from '@/core/random';
import { storage } from '@/core/storage';
import { detectLanguage, languages } from '@/i18n';
import { horizonLandscapes, nearLandscapes } from '@/landscapes';
import { NORWAY, places, sitesFor, START, suits } from '@/maps';
import { DAYS_IN } from '@/weather/almanac';
import type { WeatherPlan } from '@/weather/forecast';
import type { LiveWeather } from '@/weather/live';
import { weatherKinds } from '@/weather/types';
import { clamp } from '@/core/math';

export type QualityLevel = 'low' | 'medium' | 'high';

/** Preferences that apply to every flight. */
export interface Preferences {
  language: string;
  quality: QualityLevel;
  assist: boolean;
  sound: number;
  units: 'metric' | 'aviation';
  /** Airflow arrows in the landscape. */
  airflow: boolean;
  /** Names of points of interest on the real maps. */
  labels: boolean;
  /** Panel with what each frame takes, for finding faults. */
  telemetry: boolean;
  /** Points of interest on the overview map. */
  poi: boolean;
  /** Fetch the real country from the map services while flying. */
  stream: boolean;
  /** Camera used last. */
  camera: CameraMode;
  /** What to steer with, and the player's own choice of inputs. */
  device: DeviceChoice;
  bindings: Overrides;
}

/** What the player picked in the menu for the next flight. */
export interface FlightSetup {
  craft: string;
  craftOptions: OptionValues;
  launch: string;
  launchOptions: OptionValues;
  /** Landscape ids or 'random'. */
  near: string;
  /** Take-off, when `near` is a real place. */
  site: string;
  horizon: string;
  /** Begin in the air instead: height above the ground, m, and the point on the map (east and north), or null for right over the take-off. */
  aloft: { agl: number; at: { e: number; n: number; name: string } | null } | null;
  /** Date and local time, h; they set the season and the light. */
  month: number;
  day: number;
  hour: number;
  weather: WeatherPlan['kind'];
  /** What was last heard from the forecasters, for live weather. */
  live?: LiveWeather | null;
  /** Let the weather turn during the flight. */
  changing: boolean;
  /** For weather put together by hand: share of low cloud, its base above the start in m, and rain in mm/h. */
  cover: number;
  base: number;
  rain: number;
  wind: number;
  /** Compass bearing the wind blows from, or -1 for the way that suits the take-off. */
  windFrom: number;
  thermals: number;
  turbulence: number;
  seed: number;
}

/** The points of the compass a wind can come from, 45 degrees apart. */
export const COMPASS = ['n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw'] as const;

export interface Records { flights: number; longest: number; farthest: number; closest: number | null }

const defaultPreferences = (): Preferences => ({
  language: detectLanguage(), quality: 'medium', assist: true, sound: 0.7, units: 'metric', airflow: false, labels: false, telemetry: false, poi: false, stream: true, camera: 'chase', device: 'auto', bindings: {},
});

const defaultSetup = (): FlightSetup => ({
  craft: 'paraglider', craftOptions: {}, launch: 'hillFoot', launchOptions: {}, near: 'random', site: '', horizon: 'random',
  month: 7, day: 12, hour: 14, weather: 'cumulus', changing: true, cover: 0, base: 1300, rain: 0, wind: 3.5, windFrom: -1, aloft: null, thermals: 0.6, turbulence: 0.25, seed: randomSeed(),
});

/** Lowest and highest start in the air, m above the ground. */
export const ALOFT = [100, 4000] as const;

/** Repairs saved data after an update removed or renamed something. */
export function normaliseSetup(raw: Partial<FlightSetup>): FlightSetup {
  const s = { ...defaultSetup(), ...raw };
  if (!crafts.has(s.craft)) s.craft = crafts.list[0]!.id;
  const craft = crafts.get(s.craft);
  if (!craft.launches.includes(s.launch) || !launches.has(s.launch)) s.launch = craft.launches[0]!;
  s.craftOptions = resolveOptions(craft.options, s.craftOptions);
  if (places.has(s.near)) {
    // Only what can really be flown from there.
    if (s.near === NORWAY) { s.site = ''; s.aloft ??= { agl: craft.cruise.agl, at: null }; s.aloft.at ??= START; }
    else if (s.aloft) { const { sites } = places.get(s.near).survey; if (!sites.some((o) => o.id === s.site)) s.site = sites[0]!.id; }
    else if (!suits(s.near, craft.launches)) { const { sites } = places.get(s.near).survey; s.aloft = { agl: craft.cruise.agl, at: null }; if (!sites.some((o) => o.id === s.site)) s.site = sites[0]!.id; }
    else {
      if (!sitesFor(s.near, s.launch).length) s.launch = craft.launches.find((l) => sitesFor(s.near, l).length)!;
      const open = sitesFor(s.near, s.launch);
      if (!open.some((o) => o.id === s.site)) s.site = open[0]!.id;
    }
  } else s.site = '';
  s.launchOptions = resolveOptions(launches.get(s.launch).options, s.launchOptions);
  if (!nearLandscapes.has(s.near) && !places.has(s.near)) s.near = 'random';
  if (!horizonLandscapes.has(s.horizon)) s.horizon = 'random';
  if (s.weather !== 'random' && s.weather !== 'custom' && s.weather !== 'live' && !weatherKinds.includes(s.weather)) s.weather = 'cumulus';
  if (!(s.windFrom >= 0 && s.windFrom < 360)) s.windFrom = -1;
  if (s.aloft) s.aloft = { agl: clamp(Number(s.aloft.agl) || 500, ...ALOFT), at: s.aloft.at ?? null };
  s.month = clamp(Math.round(s.month), 1, 12);
  s.day = clamp(Math.round(s.day), 1, DAYS_IN[s.month - 1]!);
  return s;
}

/** What the setup means to the weather. */
export const planOf = (s: FlightSetup): WeatherPlan => ({
  month: s.month, day: s.day, hour: s.hour, kind: s.weather, live: s.live, changing: s.changing, seed: s.seed, windFrom: s.weather === 'live' ? s.live?.hours[0]?.from ?? s.windFrom : s.windFrom,
  custom: { wind: s.wind, gusts: s.turbulence, thermals: s.thermals, cover: s.cover, depth: 330 + 180 * Math.min(s.rain, 6), rain: s.rain, base: s.base },
});

export async function loadPreferences(): Promise<Preferences> {
  const p = { ...defaultPreferences(), ...(await storage.load<Partial<Preferences>>('preferences', {})) };
  if (!cameraModes.includes(p.camera) || p.camera === 'flyby') p.camera = 'chase';
  if (!languages.some((l) => l.id === p.language)) p.language = detectLanguage();
  return p;
}
export const savePreferences = (p: Preferences): Promise<void> => storage.save('preferences', p);
/** Flights begin in Norway. Made-up country is only for when the maps cannot be read, as when the game is opened straight from a disk. */
export const loadSetup = async (): Promise<FlightSetup> => {
  const s = await storage.load<Partial<FlightSetup>>('setup', {});
  if (location.protocol !== 'file:' && !(s.near && places.has(s.near))) { s.near = 'voss'; s.site = ''; s.aloft = null; }
  return normaliseSetup(s);
};
export const saveSetup = (s: FlightSetup): Promise<void> => storage.save('setup', s);
export const loadRecords = (): Promise<Record<string, Records>> => storage.load<Record<string, Records>>('records', {});
export const saveRecords = (r: Record<string, Records>): Promise<void> => storage.save('records', r);

/** Counts a finished flight. Returns whether it beat an earlier one. */
export function addRecord(all: Record<string, Records>, kind: string, r: { outcome: string; time: number; distance: number; targetDistance: number }): boolean {
  const old = all[kind] ?? { flights: 0, longest: 0, farthest: 0, closest: null }, ok = r.outcome !== 'crash';
  all[kind] = {
    flights: old.flights + 1,
    longest: ok ? Math.max(old.longest, r.time) : old.longest,
    farthest: ok ? Math.max(old.farthest, r.distance) : old.farthest,
    closest: ok ? Math.min(old.closest ?? Infinity, r.targetDistance) : old.closest,
  };
  return ok && old.flights > 0 && (r.time > old.longest || r.distance > old.farthest);
}
