import { t } from '@/i18n';
import { ACTIONS, bindingId, bindings, codeName, hasLever, isPad, partsOf, type Action, type Overrides, type Part, type Side } from '@/controls/bindings';
import { gamepad } from '@/controls/gamepad';
import type { ControlDef } from '@/controls/types';
import { crafts } from '@/crafts';
import type { Offer } from '@/crafts/common/offers';
import { h } from './dom';
import { segment, select } from './menu';

interface Row { id: string; name: string; key: string[]; pad: string[]; lever?: boolean; layouts?: ReadonlySet<number> }

/** What the table shows now. */
export interface BindingView { craft: string; all: boolean }

const partName = (d: ControlDef, p: Part): string => {
  if (d.widget === 'stick') return p === 'left' ? '←' : p === 'right' ? '→' : d.axis ? t(d.axis[p === 'up' ? 0 : 1]) : p === 'up' ? '↑' : '↓';
  if (d.widget === 'hslider') return p === 'dec' ? '←' : '→';
  return partsOf(d).length > 1 ? (p === 'inc' ? '+' : '−') : '';
};

const rowsOf = (craft: string, list: readonly Offer[]): Row[] => list.flatMap(({ def: d, layouts }) => {
  const row = (p: Part, name: string): Row => ({ id: bindingId(craft, d, p), name: `${t(d.label)} ${name}`.trim(), key: bindings.codes(d, p, 'key', craft), pad: bindings.codes(d, p, 'pad', craft), lever: p === 'lever', layouts });
  return [...partsOf(d).map((p) => row(p, partName(d, p))), ...(hasLever(d) ? [row('lever', t('bind.lever'))] : [])];
});

/** Copies the choices of one craft to every other that has the same control. */
function spread(from: string): Overrides {
  const out = { ...bindings.overrides };
  for (const { id, controls } of crafts.list) if (id !== from) for (const { def } of controls()) for (const p of [...partsOf(def), 'lever' as const]) {
    const mine = bindings.overrides[bindingId(from, def, p)];
    if (mine) out[bindingId(id, def, p)] = { ...out[bindingId(id, def, p)], ...mine };
  }
  return out;
}

/** Table of every input of one craft and of the game, with a button to choose each anew. */
export function bindingFields(view: BindingView, look: (v: BindingView) => void, change: (o: Overrides) => void): HTMLElement[] {
  const { craft } = view, list = crafts.get(craft).controls(), own = `${craft}:`;
  const actions = (Object.keys(ACTIONS) as Action[]).map((a): Row => ({ id: a, name: t(`bind.${a}`), key: bindings.action(a, 'key'), pad: bindings.action(a, 'pad') }));
  const usual = rowsOf(craft, list.filter((o) => !o.advanced)), advanced = rowsOf(craft, list.filter((o) => o.advanced));
  const rows = [...actions, ...usual, ...advanced], note = h('p', { class: 'note', role: 'status' });
  // A lever uses the whole of an axis, whichever end is full.
  const taken = (r: Row, side: Side): string[] => (r.lever ? r[side].flatMap((c) => (c.startsWith('Axis') ? [`${c.slice(0, -1)}+`, `${c.slice(0, -1)}-`] : [c])) : r[side]);
  const chosen = (r: Row, side: Side): boolean => !!bindings.overrides[r.id]?.[side];
  const together = (a: Row, b: Row): boolean => !a.layouts || !b.layouts || [...a.layouts].some((n) => b.layouts!.has(n));
  // What the game suggests may share on purpose, as both brakes do. What the player has chosen, and the game's own, may not.
  const clash = (r: Row, side: Side): boolean => rows.some((o) => o !== r && together(r, o) && (chosen(r, side) || chosen(o, side) || r.id in ACTIONS || o.id in ACTIONS) && taken(o, side).some((c) => taken(r, side).includes(c)));

  const listen = (r: Row, side: Side, b: HTMLButtonElement): void => {
    b.classList.add('on');
    b.textContent = '…';
    note.textContent = t(side === 'key' ? 'bind.pressKey' : !gamepad.connected ? 'bind.noPad' : r.lever ? 'bind.pressLever' : 'bind.pressPad');
    b.scrollIntoView({ block: 'nearest' });
    const done = (codes: string[] | null): void => {
      bindings.listener = null;
      window.removeEventListener('keydown', key, true);
      window.removeEventListener('pointerdown', away, true);
      change(codes ? { ...bindings.overrides, [r.id]: { ...bindings.overrides[r.id], [side]: codes } } : bindings.overrides);
    };
    const key = (e: KeyboardEvent): void => {
      e.preventDefault();
      e.stopPropagation();
      if (e.code === 'Escape') done(null);
      else if (e.code === 'Backspace' || e.code === 'Delete') done([]);
      else if (side === 'key' && e.code) done([e.code]);
    };
    const away = (e: Event): void => { if (e.target !== b) done(null); };
    bindings.listener = (code) => { if (side === 'pad' && isPad(code)) done([code]); };
    window.addEventListener('keydown', key, true);
    window.addEventListener('pointerdown', away, true);
  };
  const cell = (r: Row, side: Side): HTMLElement => {
    // A key has no travel.
    if (r.lever && side === 'key') return h('span', {});
    const b: HTMLButtonElement = h('button', { class: [clash(r, side) ? 'clash' : '', chosen(r, side) ? 'own' : ''].join(' ').trim(), type: 'button', 'aria-label': `${r.name}, ${t(`device.${side === 'key' ? 'keyboard' : 'pad'}`)}`, onclick: () => { if (!bindings.listener) listen(r, side, b); } }, r[side].map((c) => codeName(c, gamepad.name)).join('  ') || '–');
    return b;
  };
  const table = (title: string, list: Row[]): HTMLElement => h('div', { class: 'binds' }, h('strong', {}, title), h('span', {}, t('device.keyboard')), h('span', {}, t('device.pad')), ...list.flatMap((r) => [h('span', { class: 'what' }, r.name), cell(r, 'key'), cell(r, 'pad')]));
  return [
    select('bind-craft', t('bind.craft'), crafts.list.map((c) => ({ value: c.id, label: t(`craft.${c.id}.name`) })), craft, (v) => look({ ...view, craft: v })),
    ...(advanced.length ? [segment(t('bind.show'), [{ value: '0', label: t('bind.usual') }, { value: '1', label: t('bind.all') }], view.all ? '1' : '0', (v) => look({ ...view, all: v === '1' }))] : []),
    h('p', { class: 'note' }, gamepad.blocked ? t('bind.blocked') : gamepad.connected ? `${t('bind.found')}: ${gamepad.name.replace(/\s*\(.*\)$/, '')}` : t('bind.none')),
    h('p', { class: 'note' }, t('bind.help')), note,
    table(t(`craft.${craft}.name`), usual),
    ...(view.all && advanced.length ? [table(t('bind.advanced'), advanced), h('p', { class: 'note' }, t('bind.advancedNote'))] : []),
    table(t('bind.game'), actions),
    h('div', { class: 'stack' },
      h('button', { class: 'secondary', type: 'button', onclick: () => { change(spread(craft)); note.textContent = ''; } }, t('bind.spread')),
      h('button', { class: 'secondary', type: 'button', onclick: () => change(Object.fromEntries(Object.entries(bindings.overrides).filter(([id]) => !id.startsWith(own)))) }, t('bind.resetCraft')),
      h('button', { class: 'secondary', type: 'button', onclick: () => change({}) }, t('bind.reset'))),
  ];
}
