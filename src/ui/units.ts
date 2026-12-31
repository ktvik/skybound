import { formatNumber } from '@/i18n';
import type { Preferences } from '@/game/settings';

type Units = Preferences['units'];
export const speed = (ms: number, u: Units): [string, string] => (u === 'metric' ? [formatNumber(ms * 3.6), 'km/h'] : [formatNumber(ms * 1.944), 'kt']);
export const height = (m: number, u: Units): [string, string] => (u === 'metric' ? [formatNumber(m), 'm'] : [formatNumber(m * 3.281), 'ft']);
export const climb = (ms: number, u: Units): [string, string] => {
  const v = u === 'metric' ? formatNumber(Math.abs(ms), 1) : formatNumber(Math.abs(ms) * 1.944, 1);
  return [`${ms < -0.05 ? '−' : '+'}${v}`, u === 'metric' ? 'm/s' : 'kt'];
};
export const distance = (m: number, u: Units): [string, string] =>
  u === 'metric' ? (m < 1000 ? [formatNumber(m), 'm'] : [formatNumber(m / 1000, 1), 'km']) : [formatNumber(m / 1852, 1), 'nm'];
export const duration = (s: number): string => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

/** 14.25 -> 14:15 */
export function clock(hours: number): string {
  const m = Math.round((((hours % 24) + 24) % 24) * 60) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}
