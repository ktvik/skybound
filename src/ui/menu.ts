import { crafts } from '@/crafts';
import type { CameraMode } from '@/game/cameraRig';
import type { OptionDef, OptionValues } from '@/core/options';
import { randomSeed } from '@/core/random';
import { formatNumber, t } from '@/i18n';
import { horizonLandscapes, nearLandscapes } from '@/landscapes';
import { launches } from '@/launches';
import { NORWAY, places, sitesFor, suits } from '@/maps';
import { ALOFT, normaliseSetup, type FlightSetup, type Records } from '@/game/settings';
import { timeFields, weatherFields } from './air';
import { h, icon, ICONS } from './dom';
import { linkOf } from '@/game/link';
import { shareButton } from './share';
import { Shelf } from './shelf';
import * as units from './units';

export interface MenuEvents {
  change(setup: FlightSetup): void;
  fly(): void;
  resume(): void;
  settings(): void;
  camera(mode: CameraMode): void;
  /** Lets the player look for a place, or take one of the favourites. */
  find(chosen: (where: Partial<FlightSetup>) => void): void;
  /** Lets the player point out a place on the map. */
  place(chosen: (where: Pick<FlightSetup, 'near' | 'site'> & { at: { e: number; n: number; name: string } }) => void): void;
}

/** Start screen: the live 3D scene above, choices in a sheet below. */
export class Menu {
  readonly element = h('div', { class: 'menu' });
  private readonly bar = h('i');
  private shelf: Shelf | null = null;

  constructor(private setup: FlightSetup, private readonly events: MenuEvents, private readonly context: { canResume: boolean; records: Record<string, Records>; camera: () => CameraMode }) {
    this.render();
    requestAnimationFrame(() => this.showChosen());
  }

  progress(v: number): void {
    this.bar.style.width = `${Math.round(v * 100)}%`;
    this.element.classList.toggle('loading', v < 1);
  }

  /** One line of bad news above the buttons. */
  warn(text: string): void {
    this.progress(1);
    this.element.querySelector('.warning')?.remove();
    this.element.querySelector('.start')?.before(h('p', { class: 'warning', role: 'alert' }, text));
  }

  /** Takes over what the game has found out meanwhile, without asking for anything to be built. */
  refresh(setup: FlightSetup): void { this.setup = setup; const top = this.element.querySelector('.scroll')?.scrollTop ?? 0; this.render(); this.showChosen(); this.element.querySelector('.scroll')!.scrollTop = top; }

  private update(patch: Partial<FlightSetup>): void {
    const old = this.setup, next = (this.setup = normaliseSetup({ ...old, ...patch }));
    // Another craft wants another height, and a point belongs to the map it was chosen on.
    if (next.aloft && next.craft !== old.craft) next.aloft = { ...next.aloft, agl: crafts.get(next.craft).cruise.agl };
    const pack = (id: string): string => (places.has(id) ? places.get(id).pack : id);
    if (next.aloft && !('aloft' in patch) && (pack(next.near) !== pack(old.near) || !places.has(next.near) && (next.seed !== old.seed || next.near === 'random' && next.craft !== old.craft))) next.aloft = { ...next.aloft, at: null };
    const along = this.shelf?.row.scrollLeft;
    const top = this.element.querySelector('.scroll')?.scrollTop ?? 0;
    this.render();
    const s = this.element.querySelector('.scroll');
    if (s) s.scrollTop = top;
    this.showChosen(along);
    this.events.change(this.setup);
  }

  /** The row of crafts is wider than a phone; keep the chosen one in view. */
  private showChosen(from?: number): void {
    const on = this.shelf?.row.querySelector<HTMLElement>('.on');
    if (on) this.shelf!.center(on, from);
  }

  private render(): void {
    const s = this.setup;
    const craft = crafts.get(s.craft);
    const record = this.context.records[s.craft];
    const place = places.has(s.near) ? s.near : null, off = place && !s.aloft ? crafts.list.filter((c) => !suits(place, c.launches)) : [];
    const tabs = h('div', { class: 'crafts', role: 'radiogroup', 'aria-label': t('menu.craft') }, ...crafts.list.map((c) =>
      h('button', { disabled: off.includes(c), class: c.id === s.craft ? 'on' : '', type: 'button', role: 'radio', 'aria-checked': String(c.id === s.craft), onclick: () => c.id !== s.craft && this.update({ craft: c.id, craftOptions: {}, launch: c.launches[0]!, launchOptions: {} }) },
        icon(c.icon, '0 0 48 32'), h('span', {}, t(`craft.${c.id}.name`)))));

    this.shelf?.dispose();
    this.shelf = new Shelf(tabs);

    const fields = h('div', { class: 'fields' });
    fields.append(segment(t('menu.view'), (['close', 'chase', 'pilot'] as const).map((id) => ({ value: id, label: t(`menu.view.${id}`) })), this.context.camera(), (id) => {
      this.events.camera(id as CameraMode);
      this.update({});
    }));
    fields.append(...this.options(craft.options, s.craftOptions, (craftOptions) => this.update({ craftOptions })));
    const ways = place ? craft.launches.filter((l) => sitesFor(place, l).length > 0) : craft.launches;
    // Where to fly: looked up, a favourite, or a point on the map.
    const where = s.near === NORWAY ? s.aloft?.at?.name || t('map.point') : place ? t(`place.${place}`) : t('menu.madeUp'), near = h('div', { class: 'field' }, h('span', {}, t('finder.title')), h('button', { class: 'where', type: 'button', onclick: () => this.events.find((patch) => this.update(patch)) }, icon(ICONS.search), h('strong', {}, where)));
    if (place && place !== NORWAY) fields.append(near, select('site', t('menu.site'), (s.aloft ? places.get(place).survey.sites : sitesFor(place, s.launch)).map((o) => ({ value: o.id, label: t(`site.${o.id}`) })), s.site, (site) => this.update({ site }))); else fields.append(near);
    if (off.length) fields.append(h('p', { class: 'about sun' }, t('menu.unsuited', { place: t(`place.${place}`), crafts: off.map((c) => t(`craft.${c.id}.name`).toLowerCase()).join(', ') })));
    fields.append(segment(t('menu.launch'), [...ways.map((id) => ({ value: id, label: t(`launch.${id}.name`) })), { value: 'aloft', label: t('menu.aloft') }], s.aloft ? 'aloft' : s.launch,
      (launch) => this.update(launch === 'aloft' ? { aloft: { agl: craft.cruise.agl, at: null } } : { launch, launchOptions: launch === s.launch ? s.launchOptions : {}, aloft: null })));
    if (s.aloft) {
      const { aloft } = s;
      fields.append(
        h('div', { class: 'field' }, h('span', {}, t('menu.aloft.at')), h('button', { class: 'plain', type: 'button', onclick: () => this.events.place(({ at, ...where }) => this.update({ ...where, aloft: { ...aloft, at } })) },
          icon(ICONS.locate), aloft.at ? aloft.at.name || t('map.point') : t('menu.aloft.over'))),
        slider('agl', t('menu.aloft.agl'), aloft.agl, ALOFT[0], ALOFT[1], 50, 'm', (agl) => this.update({ aloft: { ...aloft, agl } })));
    } else fields.append(...this.options(launches.get(s.launch).options.filter((o) => !(place && o.type === 'range' && o.ground)), s.launchOptions, (launchOptions) => this.update({ launchOptions })));

    const named = (prefix: string, ids: string[]): Choice[] => [{ value: 'random', label: t('menu.random') }, ...ids.map((id) => ({ value: id, label: t(`${prefix}.${id}`) }))];
    fields.append(
      ...(place ? [] : [h('div', { class: 'pair' }, select('near', t('menu.landscape'), named('landscape.near', nearLandscapes.list.map((l) => l.id)), s.near, (v) => this.update({ near: v })),
        select('horizon', t('menu.horizon'), named('landscape.horizon', horizonLandscapes.list.map((l) => l.id)), s.horizon, (horizon) => this.update({ horizon })))]),
      ...timeFields(s, (p) => this.update(p)),
      ...weatherFields(s, (p) => this.update(p), place ? null : h('div', { class: 'field' }, h('span', {}, t('menu.world')),
        h('button', { class: 'plain', type: 'button', onclick: () => this.update({ seed: randomSeed() }) }, icon(ICONS.dice), t('menu.newWorld')))),
    );
    if (place) fields.append(shareButton(() => linkOf(this.setup)));
    if (record) fields.append(h('p', { class: 'record' }, t('menu.record', {
      flights: record.flights, time: units.duration(record.longest), distance: units.distance(record.farthest, 'metric').join(' '),
    })));

    this.element.replaceChildren(
      h('header', {}, h('h1', {}, 'Skybound'),
        h('button', { class: 'round', type: 'button', 'aria-label': t('settings.title'), onclick: () => this.events.settings() }, icon(ICONS.gear))),
      h('div', { class: 'sheet' },
        h('div', { class: 'progress', 'aria-hidden': 'true' }, this.bar),
        this.shelf.element,
        h('div', { class: 'scroll' }, h('p', { class: 'about' }, t(`craft.${s.craft}.about`)), fields),
        h('div', { class: 'start' },
          this.context.canResume && h('button', { class: 'secondary', type: 'button', onclick: () => this.events.resume() }, t('menu.resume')),
          h('button', { class: 'primary', type: 'button', onclick: () => this.events.fly() }, t('menu.fly')))),
    );
  }

  private options(defs: readonly OptionDef[], values: OptionValues, set: (v: OptionValues) => void): HTMLElement[] {
    return defs.map((d) => d.type === 'choice'
      ? segment(t(d.label), d.choices.map((c) => ({ value: c.value, label: t(c.label) })), String(values[d.id]), (v) => set({ ...values, [d.id]: v }))
      : slider(d.id, t(d.label), Number(values[d.id]), d.min, d.max, d.step, d.unit, (v) => set({ ...values, [d.id]: v })));
  }

  get coverage(): number {
    const sheet = this.element.querySelector<HTMLElement>('.sheet');
    if (!sheet || sheet.offsetWidth < this.element.offsetWidth * 0.8) return 0;
    return sheet.offsetHeight / Math.max(1, this.element.offsetHeight);
  }
}

interface Choice { value: string; label: string }

export function segment(label: string, choices: Choice[], value: string, set: (v: string) => void): HTMLElement {
  return h('div', { class: 'field' }, h('span', {}, label),
    h('div', { class: 'segment', role: 'radiogroup', 'aria-label': label }, ...choices.map((c) =>
      h('button', { type: 'button', role: 'radio', 'aria-checked': String(c.value === value), class: c.value === value ? 'on' : '', onclick: () => c.value !== value && set(c.value) }, c.label))));
}

export function select(id: string, label: string, choices: Choice[], value: string, set: (v: string) => void, groups: { label: string; choices: Choice[] }[] = []): HTMLElement {
  const option = (c: Choice): HTMLElement => h('option', { value: c.value, selected: c.value === value }, c.label);
  const el = h('select', { id: `f-${id}`, onchange: (e: Event) => set((e.target as HTMLSelectElement).value) },
    ...choices.map(option), ...groups.filter((g) => g.choices.length).map((g) => h('optgroup', { label: g.label }, ...g.choices.map(option))));
  el.value = value;
  return h('label', { class: 'field', for: `f-${id}` }, h('span', {}, label), el);
}

export function slider(id: string, label: string, value: number, min: number, max: number, step: number, unit: string, set: (v: number) => void, text = (v: number): string => `${formatNumber(v, step < 1 ? 1 : 0)} ${unit}`): HTMLElement {
  const out = h('output', {}, text(value));
  const input = h('input', { id: `f-${id}`, type: 'range', min, max, step, value,
    oninput: (e: Event) => { out.textContent = text(Number((e.target as HTMLInputElement).value)); },
    onchange: (e: Event) => set(Number((e.target as HTMLInputElement).value)) });
  input.value = String(value);
  return h('label', { class: 'field range', for: `f-${id}` }, h('span', {}, label), input, out);
}
