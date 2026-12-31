import type { Registered } from '@/core/registry';

/** What a player can ask for. Every season knows how to make each of them. */
export const weatherKinds = ['fair', 'cumulus', 'stratus', 'overcast', 'rain', 'showers', 'thunder'] as const;
export type WeatherKind = (typeof weatherKinds)[number];

/** State of the air. Plain numbers only, so one day can glide into the next. */
export interface Air {
  /** Departure from the normal temperature for the date and hour, °C. */
  warm: number;
  /** Temperature minus dew point near the ground, °C. Sets the height of the cloud base. */
  spread: number;
  /** m/s at 40 m. */
  wind: number;
  /** Gustiness 0..1. */
  gusts: number;
  /** Thermals in full sun, 0..1. */
  thermals: number;
  /** Share of the sky under low cloud, 0..1, and the thickness of that cloud, m. */
  cover: number;
  depth: number;
  /** Precipitation from the layer, mm/h. */
  rain: number;
  /** Tendency to thunderstorms 0..1. */
  storm: number;
  /** Thin ice cloud far above, 0..1. */
  high: number;
  /** Distance over which haze takes two thirds of the contrast, km. */
  sight: number;
}

export interface WeatherDay extends Air { kind: WeatherKind }

/**
 * Typical days of one season on the west coast of Norway. The order is a cycle that weather there
 * tends to follow (high pressure, clouding over, front, showers, clearing); changeable weather walks through it.
 */
export interface Season extends Registered { days: readonly WeatherDay[] }
