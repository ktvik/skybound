import { formatNumber, t } from '@/i18n';
import { sources, type Contact, type Source } from '@/maps/live';
import { h } from './dom';

/** Green, yellow or red, and the same in words. */
const LIGHT: Record<Contact, string> = { unknown: 'off', trying: 'wait', ok: 'good', lost: 'bad' };

/** Shows whether there is contact with those who send the country while one flies. Follows every change for as long as it is on the page. */
export function contactFields(): HTMLElement {
  const rows = new Map(sources.list.map((s) => [s.id, h('li')])), total = h('p', { class: 'note' }), root = h('div', { class: 'contact' }, h('ul', {}, ...rows.values()), total, h('button', { class: 'secondary', type: 'button', onclick: () => sources.check(true) }, t('contact.again')));
  const say = (s: Source): string => s.contact === 'ok' ? t('contact.ok', { s: formatNumber(s.ms / 1000, 1) }) : s.contact === 'lost' ? t(navigator.onLine === false ? 'contact.offline' : /timeout/.test(s.why) ? 'contact.slow' : /^\d+$/.test(s.why) ? 'contact.refused' : 'contact.lost', { why: s.why }) : t(`contact.${s.contact}`);
  const draw = (): void => {
    for (const s of sources.list) rows.get(s.id)!.replaceChildren(h('i', { class: `light ${LIGHT[s.contact]}`, 'aria-hidden': 'true' }), h('strong', {}, t(`source.${s.id}`)), h('span', {}, say(s)));
    total.textContent = t('contact.total', { mb: formatNumber(sources.list.reduce((a, s) => a + s.bytes, 0) / 1e6, 1) });
  };
  let waiting = false;
  const stop = sources.watch(() => {
    if (waiting) return;
    waiting = true;
    requestAnimationFrame(() => { waiting = false; if (root.isConnected) draw(); else stop(); });
  });
  draw();
  sources.check();
  return root;
}
