import { t } from '@/i18n';
import { h, icon, ICONS } from './dom';

/** A button that hands on the address of a flight: by the phone's own sheet, else copied, else shown so that it can be copied by hand. */
export function shareButton(link: () => string | null): HTMLElement {
  const said = h('p', { class: 'note', role: 'status', hidden: true }), box = h('input', { class: 'address', type: 'text', readonly: true, hidden: true, 'aria-label': t('share.link'), onfocus: () => box.select() });
  const say = (key: string): void => { said.hidden = false; said.textContent = t(key); };
  const send = async (): Promise<void> => {
    const url = link();
    if (!url) { say('share.none'); return; }
    box.hidden = false; box.value = url;
    if (navigator.share && matchMedia('(pointer: coarse)').matches) {
      try { await navigator.share({ title: 'Skybound', url }); return; } catch (e) { if (e instanceof DOMException && e.name === 'AbortError') return; }
    }
    try { await navigator.clipboard.writeText(url); say('share.copied'); } catch { say('share.byHand'); }
  };
  return h('div', { class: 'share' }, h('button', { class: 'secondary', type: 'button', onclick: () => void send() }, icon(ICONS.share), t('share.title')), said, box);
}
