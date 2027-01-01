import type { Favourite, Favourites } from '@/game/favourites';
import { t } from '@/i18n';
import { search } from '@/maps/live/search';
import { shell } from './dialogs';
import { h, icon, ICONS } from './dom';

export interface FinderEvents { choose(f: Favourite): void; map(): void; close(): void }

/** Where to fly: a postcode or a name, the player's favourites, or a point on the map. */
export function finderDialog(favourites: Favourites, on: FinderEvents): HTMLElement {
  const input = h('input', { type: 'search', id: 'f-place', enterkeyhint: 'search', autocomplete: 'off', autocapitalize: 'words', spellcheck: 'false', placeholder: t('finder.hint'), oninput: () => { clearTimeout(timer); timer = window.setTimeout(look, 350); }, onkeydown: (e: Event) => { if ((e as KeyboardEvent).key === 'Enter') { clearTimeout(timer); void look(); } } });
  const found = h('div', { class: 'spots', 'aria-live': 'polite' }), own = h('div', { class: 'spots' });
  let timer = 0, turn = 0;
  const row = (f: Favourite, name: string, about: string): HTMLElement => {
    const star = h('button', { class: 'star', type: 'button', onclick: () => { favourites.toggle(f); mark(); list(); } }, icon(ICONS.favourite)), mark = (): void => { const held = favourites.has(f); star.setAttribute('aria-pressed', String(held)); star.setAttribute('aria-label', t(held ? 'finder.forget' : 'finder.keep', { name })); };
    mark();
    return h('div', {}, h('button', { class: 'spot', type: 'button', onclick: () => on.choose(f) }, h('strong', {}, name), about && h('small', {}, about)), star);
  };
  const note = (text: string): HTMLElement => h('p', { class: 'note' }, text);
  const list = (): void => own.replaceChildren(...(favourites.list.length ? favourites.list.map((f) => row(f, favourites.name(f), f.place ? t('finder.detailed') : '')) : [note(t('finder.none'))]));
  const look = async (): Promise<void> => {
    const q = input.value.trim(), mine = ++turn;
    if (!q) { found.replaceChildren(); return; }
    if (/^\d{1,3}$/.test(q)) { found.replaceChildren(note(t('finder.more'))); return; }
    found.replaceChildren(note(t('finder.looking')));
    let rows: HTMLElement[];
    try {
      const hits = await search(q);
      rows = hits.length ? hits.map((f) => row({ name: f.name, e: f.e, n: f.n }, f.name, f.about)) : [note(t('finder.nothing', { q }))];
    } catch { rows = [note(t('finder.lost'))]; }
    if (mine === turn) found.replaceChildren(...rows);
  };
  list();
  return shell(t('finder.title'), on.close,
    h('div', { class: 'fields' }, h('label', { class: 'field', for: 'f-place' }, h('span', {}, t('finder.search')), input), found,
      h('button', { class: 'secondary', type: 'button', onclick: on.map }, t('finder.map')),
      h('h3', {}, t('finder.favourites')), own));
}
