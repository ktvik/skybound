import { languages, t } from '@/i18n';
import type { FlightSetup, Preferences, QualityLevel } from '@/game/settings';
import type { FlightResult } from '@/game/session';
import type { Overrides } from '@/controls/bindings';
import type { DeviceChoice } from '@/controls/device';
import { bindingFields, type BindingView } from './bindingsDialog';
import { timeFields, weatherFields } from './air';
import { contactFields } from './contact';
import { h, icon, ICONS } from './dom';
import { shareButton } from './share';
import { segment, select, slider } from './menu';
import * as units from './units';

export const shell = (title: string, close: (() => void) | null, ...body: (Node | null)[]): HTMLElement =>
  h('div', { class: 'dialog', role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
    h('div', { class: 'card' },
      h('header', {}, h('h2', {}, title), close && h('button', { class: 'round', type: 'button', 'aria-label': t('common.close'), onclick: close }, icon(ICONS.close))),
      ...body));

const button = (label: string, cls: string, fn: () => void): HTMLElement => h('button', { class: cls, type: 'button', onclick: fn }, label);

export function settingsDialog(p: Preferences, change: (p: Preferences) => void, close: () => void, binds: () => void): HTMLElement {
  const set = (patch: Partial<Preferences>): void => change({ ...p, ...patch });
  const yes = [{ value: '1', label: t('common.on') }, { value: '0', label: t('common.off') }];
  return shell(t('settings.title'), close,
    h('div', { class: 'fields' },
      select('language', t('settings.language'), languages.map((l) => ({ value: l.id, label: l.name })), p.language, (language) => set({ language })),
      segment(t('settings.quality'), (['low', 'medium', 'high'] as QualityLevel[]).map((v) => ({ value: v, label: t(`quality.${v}`) })), p.quality, (v) => set({ quality: v as QualityLevel })),
      segment(t('settings.assist'), [{ value: '1', label: t('mode.assisted') }, { value: '0', label: t('mode.free') }], p.assist ? '1' : '0', (v) => set({ assist: v === '1' })),
      h('p', { class: 'note' }, t('settings.assistNote')),
      select('device', t('settings.device'), (['auto', 'touch', 'keyboard', 'pad'] as DeviceChoice[]).map((v) => ({ value: v, label: t(`device.${v}`) })), p.device, (v) => set({ device: v as DeviceChoice })),
      h('p', { class: 'note' }, t('settings.deviceNote')),
      button(t('settings.bindings'), 'secondary', binds),
      segment(t('settings.units'), [{ value: 'metric', label: t('units.metric') }, { value: 'aviation', label: t('units.aviation') }], p.units, (v) => set({ units: v as Preferences['units'] })),
      segment(t('settings.labels'), yes, p.labels ? '1' : '0', (v) => set({ labels: v === '1' })),
      slider('sound', t('settings.sound'), Math.round(p.sound * 100), 0, 100, 5, '%', (v) => set({ sound: v / 100 })),
      h('h3', {}, t('contact.title')),
      segment(t('settings.stream'), yes, p.stream ? '1' : '0', (v) => set({ stream: v === '1' })),
      h('p', { class: 'note' }, t('settings.streamNote')),
      contactFields(),
      h('h3', {}, t('settings.faults')),
      segment(t('settings.telemetry'), yes, p.telemetry ? '1' : '0', (v) => set({ telemetry: v === '1' })),
      h('p', { class: 'note' }, t('settings.telemetryNote')),
      h('p', { class: 'note' }, t('settings.credits')),
      h('p', { class: 'note' }, t('credits.maps'))));
}

/** Which key and which button does what. */
export function bindingsDialog(view: BindingView, look: (v: BindingView) => void, change: (o: Overrides) => void, close: () => void): HTMLElement {
  return shell(t('settings.bindings'), close, h('div', { class: 'fields' }, ...bindingFields(view, look, change)));
}

export function pauseDialog(a: { resume(): void; restart(): void; settings(): void; menu(): void; air(): void; /** The address of where one is now. */ link: (() => string | null) | null }, help: string[]): HTMLElement {
  return shell(t('pause.title'), a.resume,
    h('ul', { class: 'help' }, ...help.map((l) => h('li', {}, l))),
    h('div', { class: 'stack' },
      button(t('pause.resume'), 'primary', a.resume), button(t('pause.air'), 'secondary', a.air), a.link && shareButton(a.link), button(t('pause.restart'), 'secondary', a.restart),
      button(t('settings.title'), 'secondary', a.settings), button(t('pause.menu'), 'secondary', a.menu)));
}

/** Date, time of day, wind and weather of the flight under way. `change` answers with the setup to show next. */
export function airDialog(s: FlightSetup, change: (patch: Partial<FlightSetup>) => void, close: () => void): HTMLElement {
  return shell(t('pause.air'), close, h('div', { class: 'fields' }, ...timeFields(s, change), ...weatherFields(s, change)), h('div', { class: 'stack' }, button(t('common.done'), 'primary', close)));
}

/** Shown while a far part of the map is fetched and built. `progress` takes 0..1. */
export function tripDialog(title: string): { element: HTMLElement; progress(v: number): void } {
  const bar = h('i');
  return { element: h('div', { class: 'dialog trip', role: 'status' }, h('div', { class: 'card' }, h('h2', {}, title), h('div', { class: 'stack' }, h('div', { class: 'bar' }, bar)))), progress(v) { bar.style.width = `${Math.round(v * 100)}%`; } };
}

export function resultDialog(r: FlightResult, u: Preferences['units'], best: boolean, a: { again(): void; world(): void; menu(): void }): HTMLElement {
  const row = (k: string, [v, unit]: [string, string]): HTMLElement => h('div', {}, h('dt', {}, t(k)), h('dd', {}, v, unit && h('small', {}, unit)));
  return shell(t(`result.${r.outcome}`), null,
    h('p', { class: 'about' }, t(`result.${r.outcome}.text`), best ? ` ${t('result.best')}` : ''),
    h('dl', {},
      row('result.time', [units.duration(r.time), '']), row('result.distance', units.distance(r.distance, u)),
      row('result.max', units.height(r.maxAltitude, u)), row('result.climb', units.climb(r.bestClimb, u)),
      row('result.sink', units.climb(-r.sink, u)), row('result.target', units.distance(r.targetDistance, u))),
    h('div', { class: 'stack' },
      button(t('result.again'), 'primary', a.again), button(t('result.newWorld'), 'secondary', a.world), button(t('pause.menu'), 'secondary', a.menu)));
}
