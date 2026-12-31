import { DEG, TAU, clamp, lerp, smoothstep } from '@/core/math';

/** Where the sky is seen from. Made-up country lies at Voss, in the middle of the fjord country. */
let LATITUDE = 60.63 * DEG, LONGITUDE = 6.42;
/** Move the observer, degrees north and east. */
export function observe(latitude: number, longitude: number): void { LATITUDE = latitude * DEG; LONGITUDE = longitude; }
/** Mean daily high and low per month, °C: 1991-2020 normals for Voss (November is interpolated). */
const HIGH = [3, 3, 5, 9, 13, 18, 21, 20, 16, 10, 6, 3], LOW = [-1, -2, 0, 3, 7, 11, 14, 13, 10, 5, 2, -1];
export const DAYS_IN = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31] as const;

/** Height above the horizon and compass direction (clockwise from north), rad. */
export interface Place { height: number; bearing: number }

export const dayOfYear = (month: number, day: number): number => DAYS_IN.slice(0, month - 1).reduce((a, b) => a + b, 0) + day;

/** Hours ahead of UTC: summer time from the end of March to the end of October. */
const offset = (doy: number): number => (doy >= 88 && doy < 299 ? 2 : 1);

/** Days since noon on 1 January 2000. The year hardly matters for the sun; the moon follows 2027. */
const epoch = (doy: number, hour: number): number => 9861.5 + doy - 1 + (hour - offset(doy)) / 24;

/** From ecliptic to local coordinates. */
function place(d: number, lon: number, lat: number): Place {
  const tilt = 23.439 * DEG;
  const ra = Math.atan2(Math.sin(lon) * Math.cos(tilt) - Math.tan(lat) * Math.sin(tilt), Math.cos(lon));
  const dec = Math.asin(Math.sin(lat) * Math.cos(tilt) + Math.cos(lat) * Math.sin(tilt) * Math.sin(lon));
  const h = (280.16 + 360.9856235 * d + LONGITUDE) * DEG - ra;
  return {
    height: Math.asin(Math.sin(LATITUDE) * Math.sin(dec) + Math.cos(LATITUDE) * Math.cos(dec) * Math.cos(h)),
    bearing: Math.atan2(Math.sin(h), Math.cos(h) * Math.sin(LATITUDE) - Math.tan(dec) * Math.cos(LATITUDE)) + Math.PI,
  };
}

const sunLongitude = (d: number): number => {
  const m = (357.5291 + 0.98560028 * d) * DEG;
  return m + (1.9148 * Math.sin(m) + 0.02 * Math.sin(2 * m) + 102.9372 + 180) * DEG;
};
export const sunAt = (doy: number, hour: number): Place => { const d = epoch(doy, hour); return place(d, sunLongitude(d), 0); };

/** Where the moon stands, how much of it is lit, its angular radius, and how it is turned: the point of its surface that faces us. */
export interface Moon extends Place { lit: number; radius: number; east: number; north: number }

/**
 * The moon to about a tenth of a degree: its oval orbit, and the largest pushes the sun gives it. It is seen from the
 * ground, not from the middle of the Earth, which sets it up to a degree lower.
 */
export function moonAt(doy: number, hour: number): Moon {
  const d = epoch(doy, hour), D = (297.8502 + 12.19074912 * d) * DEG, S = (357.5291 + 0.98560028 * d) * DEG, M = (134.9634 + 13.06499295 * d) * DEG, F = (93.2721 + 13.22935024 * d) * DEG;
  const { sin, cos } = Math;
  const ahead = (6.2888 * sin(M) + 1.274 * sin(2 * D - M) + 0.6583 * sin(2 * D) + 0.2136 * sin(2 * M) - 0.1851 * sin(S) - 0.1143 * sin(2 * F)
    + 0.0588 * sin(2 * D - 2 * M) + 0.0571 * sin(2 * D - S - M) + 0.0533 * sin(2 * D + M) + 0.0458 * sin(2 * D - S) - 0.0409 * sin(S - M) - 0.0347 * sin(D) - 0.0304 * sin(S + M)) * DEG;
  const lon = (218.3164 + 13.17639648 * d) * DEG + ahead;
  const lat = (5.1281 * sin(F) + 0.2806 * sin(M + F) + 0.2777 * sin(M - F) + 0.1732 * sin(2 * D - F) + 0.0554 * sin(2 * D - M + F) + 0.0463 * sin(2 * D - M - F) + 0.0326 * sin(2 * D + F)) * DEG;
  const far = 385001 - 20905 * cos(M) - 3699 * cos(2 * D - M) - 2956 * cos(2 * D) - 570 * cos(2 * M);
  const at = place(d, lon, lat);
  at.height -= Math.asin((6378 / far) * cos(at.height));
  // Air lifts whatever is near the horizon by about its own width.
  const low = Math.max(at.height / DEG, -1);
  at.height += (0.0167 * DEG) / Math.tan((low + 7.31 / (low + 4.4)) * DEG);
  return { ...at, lit: (1 - cos(lon - sunLongitude(d)) * cos(lat)) / 2, radius: 1737.4 / far, east: ahead, north: -lat - 1.54 * DEG * sin(F) };
}

/** Hour angle of the spring equinox point, and our latitude: together they turn the starry sky, rad. */
export const starTime = (doy: number, hour: number): number => ((280.16 + 360.9856235 * epoch(doy, hour) + LONGITUDE) % 360) * DEG;
export { LATITUDE };

/** Local time when the sun's upper edge crosses the horizon, h. */
export function sunTimes(doy: number): { rise: number; set: number } {
  const up = (h: number): boolean => sunAt(doy, h).height > -0.833 * DEG;
  let rise = 0, set = up(12) ? 24 : 0;
  for (let h = 0; h < 24; h += 1 / 60) {
    const a = up(h), b = up(h + 1 / 60);
    if (!a && b) rise = h;
    if (a && !b) set = h;
  }
  return { rise, set };
}

/** A monthly table read smoothly: values belong to the middle of each month. */
function monthly(table: readonly number[], doy: number): number {
  const m = (((doy - 15.2) / 30.42) % 12 + 12) % 12, i = Math.floor(m);
  return lerp(table[i]!, table[(i + 1) % 12]!, smoothstep(0, 1, m - i) * 0.5 + (m - i) * 0.5);
}

/** Normal temperature in the valley: coldest near sunrise, warmest in mid-afternoon. */
export function normalTemperature(doy: number, hour: number): number {
  const wave = 0.5 - 0.5 * Math.cos((((hour - 4 + 24) % 24) / (hour >= 4 && hour < 15 ? 22 : 26)) * TAU + (hour >= 4 && hour < 15 ? 0 : TAU * 2 / 26));
  return lerp(monthly(LOW, doy), monthly(HIGH, doy), clamp(wave));
}

/** Look of the land: height above which snow lies (m above the valley), autumn colour and winter-dull grass, 0..1. */
export function land(doy: number): { snowline: number; autumn: number; dull: number } {
  const mean = (d: number): number => (monthly(LOW, d) + monthly(HIGH, d)) / 2;
  // Snow answers to the last month as well: it takes time to build up and to melt.
  const snowline = (((mean(doy) + mean(doy - 30)) / 2 - 2.6) / 6.5) * 1000;
  return { snowline, autumn: smoothstep(250, 280, doy) * smoothstep(325, 305, doy), dull: Math.max(smoothstep(290, 335, doy), smoothstep(135, 100, doy)) };
}
