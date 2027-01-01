import type { FlightSetup } from '@/game/settings';
import { COMPASS, planOf } from '@/game/settings';
import { formatNumber, t } from '@/i18n';
import { DAYS_IN, dayOfYear, sunTimes } from '@/weather/almanac';
import { Forecast } from '@/weather/forecast';
import { norwegianTime } from '@/weather/live';
import { weatherKinds } from '@/weather/types';
import { h } from './dom';
import { segment, select, slider } from './menu';
import * as units from './units';

type Update = (patch: Partial<FlightSetup>) => void;

/** Date and time of day. */
export function timeFields(s: FlightSetup, set: Update): HTMLElement[] {
  // The weather right now belongs to the time right now.
  const update: Update = (patch) => set(s.weather === 'live' ? { ...patch, weather: 'cumulus' } : patch);
  return [
    h('div', { class: 'pair' },
      select('month', t('menu.month'), DAYS_IN.map((_, i) => ({ value: String(i + 1), label: t(`month.${i + 1}`) })), String(s.month), (v) => update({ month: Number(v) })),
      select('day', t('menu.day'), Array.from({ length: DAYS_IN[s.month - 1]! }, (_, i) => ({ value: String(i + 1), label: `${i + 1}.` })), String(s.day), (v) => update({ day: Number(v) }))),
    slider('hour', t('menu.hour'), s.hour, 0, 23.75, 0.25, '', (hour) => update({ hour }), units.clock),
    h('p', { class: 'about sun' }, outlook(s)),
  ];
}

/** Kind of weather, wind, and every part of it for weather made by hand. `beside` shares a row with the kind. */
export function weatherFields(s: FlightSetup, update: Update, beside: HTMLElement | null = null): HTMLElement[] {
  const f = new Forecast(planOf(s)), { air } = f, half = (v: number): number => Math.round(v * 2) / 2, tenth = (v: number): number => Math.round(v * 10) / 10;
  // Whoever takes hold of one part goes on from the weather there is.
  const own = { weather: 'custom' as const, cover: tenth(air.cover), base: Math.round(f.base / 100) * 100, rain: half(air.rain), wind: half(air.wind), thermals: tenth(air.thermals), turbulence: tenth(air.gusts) };
  return [
    h('div', { class: beside ? 'pair' : 'single' },
      select('weather', t('menu.weather'), ['random', ...weatherKinds, 'live', 'custom'].map((id) => ({ value: id, label: t(id === 'random' ? 'menu.random' : `kind.${id}`) })), s.weather, (v) => update(v === 'custom' ? own : v === 'live' ? { weather: 'live', live: null, ...norwegianTime() } : { weather: v as FlightSetup['weather'] })),
      beside),
    ...(s.weather === 'live' ? [h('p', { class: 'note', role: 'status' }, t(s.live ? 'menu.live' : 'menu.live.coming'))] : []),
    ...(s.weather !== 'custom' && s.weather !== 'live' ? [segment(t('menu.change'), [{ value: 'no', label: t('menu.change.no') }, { value: 'yes', label: t('menu.change.yes') }], s.changing ? 'yes' : 'no', (v) => update({ changing: v === 'yes' }))] : []),
    slider('wind', t('menu.wind'), half(air.wind), 0, 15, 0.5, 'm/s', (wind) => update({ ...own, wind })),
    ...(s.weather === 'live' ? [] : [select('windFrom', t('menu.windFrom'), [{ value: '-1', label: t('menu.windFrom.launch') }, ...COMPASS.map((c, i) => ({ value: String(i * 45), label: t(`compass.${c}`) }))], String(s.windFrom), (v) => update({ windFrom: Number(v) }))]),
    ...(s.weather === 'custom' ? [
      slider('cover', t('menu.cover'), Math.round(s.cover * 100), 0, 100, 10, '%', (v) => update({ cover: v / 100 })),
      slider('base', t('menu.base'), s.base, 200, 2500, 100, 'm', (base) => update({ base })),
      slider('rain', t('menu.rain'), s.rain, 0, 10, 0.5, 'mm/t', (rain) => update({ rain, cover: rain > 0 ? Math.max(s.cover, 0.8) : s.cover })),
      slider('thermals', t('menu.thermals'), Math.round(s.thermals * 100), 0, 100, 10, '%', (v) => update({ thermals: v / 100 })),
      slider('turbulence', t('menu.turbulence'), Math.round(s.turbulence * 100), 0, 100, 10, '%', (v) => update({ turbulence: v / 100 })),
    ] : []),
  ];
}

/** One line on what to expect: temperature, wind and daylight. */
function outlook(s: FlightSetup): string {
  const f = new Forecast(planOf(s)), { rise, set } = sunTimes(dayOfYear(s.month, s.day));
  return t('menu.outlook', { temp: formatNumber(f.temperature), wind: formatNumber(f.air.wind), rise: units.clock(rise), set: units.clock(set) });
}
