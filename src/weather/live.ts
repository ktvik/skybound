import { clamp } from '@/core/math';
import { askJson } from '@/maps/live/net';
import type { Air } from './types';

/** The weather at a place as the forecasters have it now and for the hours to come. Plain data, so it can be saved with a flight. */
export interface LiveWeather { /** Hours gone since the first of the hours when it came. */ since?: number; /** When it was fetched, ms, and for where. */ at: number; lat: number; lon: number; /** One for each hour from then on. */ hours: { air: Air; temperature: number; from: number }[] }

interface Step { time: string; data: { instant: { details: Record<string, number | undefined> }; next_1_hours?: { details?: Record<string, number | undefined> } } }

/** From the Norwegian Meteorological Institute. The place is given to some hundred metres, and no more often than the answer changes. */
export async function fetchWeather(lat: number, lon: number): Promise<LiveWeather> {
  const a = Math.round(lat * 100) / 100, o = Math.round(lon * 100) / 100;
  const d = await askJson<{ properties: { timeseries: Step[] } }>('weather', `https://api.met.no/weatherapi/locationforecast/2.0/complete?lat=${a}&lon=${o}`, { type: 'json', timeout: 9000 });
  const steps = d.properties.timeseries.slice(0, 7);
  if (!steps.length) throw new Error('No weather in the answer');
  return { at: Date.now(), since: clamp((Date.now() - Date.parse(steps[0]!.time)) / 3600e3, 0, 2), lat: a, lon: o, hours: steps.map(({ data: { instant: { details: v }, next_1_hours: next } }) => {
    const wind = v.wind_speed ?? 3, gust = v.wind_speed_of_gust ?? wind * 1.4, low = (v.cloud_area_fraction_low ?? v.cloud_area_fraction ?? 0) / 100, mid = (v.cloud_area_fraction_medium ?? 0) / 100, high = (v.cloud_area_fraction_high ?? 0) / 100, fog = (v.fog_area_fraction ?? 0) / 100;
    const rain = next?.details?.precipitation_amount ?? 0, thunder = (next?.details?.probability_of_thunder ?? 0) / 100, temperature = v.air_temperature ?? 8, spread = clamp(temperature - (v.dew_point_temperature ?? temperature - 6), fog > 0.5 ? 0.4 : 1.2, 20), cover = clamp(Math.max(low, mid * 0.75, rain > 0.1 ? 0.8 : 0), 0, 1);
    const air: Air = { warm: 0, spread, wind, gusts: clamp((gust - wind) / (wind + 3), 0, 1), thermals: clamp(spread / 12) * (1 - cover * 0.7), cover, depth: 260 + 500 * cover + 190 * Math.min(rain, 6), rain, storm: thunder > 0.15 ? clamp(thunder * 1.2) : 0, high, sight: fog > 0.3 ? 4 : clamp(42 - rain * 7 - cover * 8, 9, 42) };
    return { air, temperature, from: Math.round(v.wind_from_direction ?? 270) };
  }) };
}

/** Whether it still tells of the weather here and now. */
export const isFresh = (w: LiveWeather | null | undefined, lat: number, lon: number): boolean => !!w && Date.now() - w.at < 30 * 60e3 && Math.abs(w.lat - lat) < 0.12 && Math.abs(w.lon - lon) < 0.24;
/** The clock and the calendar of Norway. */
export function norwegianTime(): { month: number; day: number; hour: number } {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Oslo', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', hourCycle: 'h23' }).formatToParts(new Date()).map((q) => [q.type, Number(q.value)]));
  return { month: p.month!, day: p.day!, hour: p.hour! + p.minute! / 60 };
}
