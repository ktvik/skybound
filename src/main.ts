import '@/ui/style.css';
import { setLanguage, t } from '@/i18n';
import { storage } from '@/core/storage';
import { Favourites } from '@/game/favourites';
import { Game } from '@/game/game';
import { fromLink } from '@/game/link';
import { loadPreferences, loadRecords, loadSetup } from '@/game/settings';
import { preloadPhysics } from '@/physics/space';
import type { SavedFlight } from '@/game/session';

declare global {
  interface Window { skybound?: Game }
}

async function boot(): Promise<void> {
  const screen = document.getElementById('boot')!;
  const bar = screen.querySelector<HTMLElement>('i')!, text = screen.querySelector('p')!;
  const canvas = document.createElement('canvas');
  canvas.className = 'view';
  document.body.prepend(canvas);
  const [preferences, setup, records, saved, favourites] = await Promise.all([
    loadPreferences(), loadSetup(), loadRecords(), storage.load<SavedFlight | null>('flight', null), Favourites.load(),
  ]);
  setLanguage(preferences.language);
  text.textContent = t('boot.loading');
  try {
    await preloadPhysics();
  } catch (e) {
    console.error(e);
    text.textContent = t('boot.noPhysics');
    return;
  }
  // A flight that came with the address goes before the one chosen last.
  const asked = await fromLink(location.search, setup).catch((e: unknown) => { console.warn(e); return null; });
  try {
    window.skybound = await Game.start(canvas, { preferences, setup: asked?.setup ?? setup, records, saved, favourites }, (v) => { bar.style.width = `${Math.round(v * 100)}%`; });
    if (asked?.trouble.length) window.skybound.warn(t('share.trouble', { what: asked.trouble.join(', ') }));
  } catch (e) {
    console.error(e);
    text.textContent = t('boot.error');
  }
}
void boot();
