import { clamp, lerp, smoothstep } from '@/core/math';
import { hash2, mulberry32, pick } from '@/core/random';
import { dayOfYear, moonAt, normalTemperature, sunAt, type Moon, type Place } from './almanac';
import type { LiveWeather } from './live';
import { seasonOf } from './seasons';
import { weatherKinds, type Air, type WeatherDay, type WeatherKind } from './types';

/** How the player asked for it. */
export interface WeatherPlan {
  month: number;
  day: number;
  /** Local time, h. */
  hour: number;
  kind: WeatherKind | 'random' | 'custom' | 'live';
  /** What the forecasters say, when `kind` is live. Until it has come the day is an ordinary one. */
  live?: LiveWeather | null;
  /** Let the weather move on during the flight. */
  changing: boolean;
  /** Used as is when `kind` is custom. */
  custom: Pick<Air, 'wind' | 'gusts' | 'thermals' | 'cover' | 'depth' | 'rain'> & { base: number };
  seed: number;
  /** Compass bearing the wind blows from; negative for the way that suits the take-off. */
  windFrom: number;
}

/** How long a kind of weather lasts, and how long it takes to become the next, s. */
const HOLD = 150, GLIDE = 170;
/** With changeable weather hours pass like this; otherwise the clock runs true. */
const HASTE = 10;

const blend = (a: Air, b: Air, k: number): Air => {
  const out: Record<string, number> = {};
  for (const key of Object.keys(a) as (keyof Air)[]) if (typeof a[key] === 'number') out[key] = lerp(a[key], b[key], k);
  // Rain needs the cloud to be there first, and stops before it has gone.
  out.rain = lerp(a.rain, b.rain, a.rain < b.rain ? smoothstep(0.45, 1, k) : smoothstep(0, 0.6, k));
  return out as unknown as Air;
};

/** The weather through a flight: which day it starts as, and what it turns into. */
export class Forecast {
  /** Seconds flown under this sky. */
  clock = 0;
  air!: Air;
  sun!: Place;
  moon!: Moon;
  /** Near the ground, °C. */
  temperature = 10;
  /** Cloud base above the start, m. */
  base = 1350;
  private readonly days: readonly WeatherDay[];
  private readonly first: number;
  private readonly doy: number;

  constructor(readonly plan: WeatherPlan) {
    this.doy = dayOfYear(plan.month, plan.day);
    this.days = seasonOf(plan.month).days;
    const rng = mulberry32(hash2(plan.seed, 77)), kind = plan.kind === 'random' ? pick(rng, weatherKinds) : plan.kind;
    const fits = this.days.flatMap((d, i) => (d.kind === kind ? [i] : []));
    this.first = fits.length ? pick(rng, fits) : 0;
    this.advance(0);
  }

  private get moving(): boolean { return this.plan.changing && this.plan.kind !== 'custom' && this.plan.kind !== 'live'; }
  /** Local time, h; passes 24 on a late flight. */
  get hour(): number { return this.plan.hour + (this.clock * (this.moving ? HASTE : 1)) / 3600; }
  /** Seconds since midnight by a clock that runs true, whatever the weather does. */
  get time(): number { return this.plan.hour * 3600 + this.clock; }
  /** Day of the cycle now under way or being turned into. */
  get kind(): WeatherKind | 'custom' | 'live' {
    if (this.plan.kind === 'custom' || this.plan.kind === 'live') return this.plan.kind;
    const at = this.moving ? this.clock / (HOLD + GLIDE) : 0;
    return this.days[(this.first + Math.floor(at + GLIDE / (HOLD + GLIDE) / 2)) % this.days.length]!.kind;
  }

  advance(dt: number): void {
    this.clock += dt;
    const { plan, days, doy, hour } = this, now = plan.kind === 'live' && plan.live?.hours.length ? plan.live : null;
    let real: number | null = null;
    if (now) {
      const at = clamp((now.since ?? 0) + this.clock / 3600, 0, now.hours.length - 1), i = Math.min(now.hours.length - 1, Math.floor(at)), a = now.hours[i]!, b = now.hours[Math.min(now.hours.length - 1, i + 1)]!;
      this.air = blend(a.air, b.air, at - i);
      real = lerp(a.temperature, b.temperature, at - i);
    } else if (plan.kind === 'custom') {
      const c = plan.custom;
      this.air = { warm: 0, spread: c.base / 125, storm: 0, high: 0.2, sight: lerp(34, 11, clamp(c.rain / 5)), ...c };
    } else {
      const at = this.moving ? this.clock / (HOLD + GLIDE) : 0, i = Math.floor(at), k = smoothstep(HOLD / (HOLD + GLIDE), 1, at - i);
      this.air = blend(days[(this.first + i) % days.length]!, days[(this.first + i + 1) % days.length]!, k);
    }
    this.sun = sunAt(doy, hour);
    this.moon = moonAt(doy, hour);
    this.temperature = real ?? normalTemperature(doy, hour) + this.air.warm;
    // Air cools 1 °C per 100 m as it rises, its dew point far less: they meet some 125 m up per degree between them.
    this.base = 125 * this.air.spread;
  }

  /** How hard the ground is heated, 0..1; it lags the sun a little. */
  get heat(): number { return clamp(Math.sin(Math.max(0, sunAt(this.doy, this.hour - 0.8).height)) / 0.72); }
  get day(): number { return this.doy; }
}
