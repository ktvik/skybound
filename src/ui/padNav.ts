/** Moves through menus and dialogs with a gamepad: up and down between things, left and right to change one, A to press, B to go back. */
export function padNav(root: HTMLElement, code: string): void {
  const inside = root.querySelector<HTMLElement>('.dialog') ?? root;
  if (code === 'Pad1' || code === 'Pad9') { inside.querySelector<HTMLElement>('.card > header .round, header .round[aria-label]')?.click(); return; }
  const all = [...inside.querySelectorAll<HTMLElement>('button, select, input')].filter((e) => e.offsetParent && !(e as HTMLButtonElement).disabled);
  const now = document.activeElement as HTMLElement | null, at = now ? all.indexOf(now) : -1;
  if (code === 'Pad0') { if (at >= 0 && now instanceof HTMLButtonElement) now.click(); return; }
  const step = code === 'Pad13' || code === 'Axis1+' ? 1 : code === 'Pad12' || code === 'Axis1-' ? -1 : 0;
  const side = code === 'Pad15' || code === 'Axis0+' ? 1 : code === 'Pad14' || code === 'Axis0-' ? -1 : 0;
  if (side && now instanceof HTMLInputElement && now.type === 'range') {
    if (side > 0) now.stepUp(); else now.stepDown();
    now.dispatchEvent(new Event('input', { bubbles: true }));
    now.dispatchEvent(new Event('change', { bubbles: true }));
  } else if (side && now instanceof HTMLSelectElement) {
    const i = now.selectedIndex + side;
    if (i >= 0 && i < now.options.length) { now.selectedIndex = i; now.dispatchEvent(new Event('change', { bubbles: true })); }
  } else if (step || side) {
    const next = all[at < 0 ? 0 : Math.max(0, Math.min(all.length - 1, at + (step || side)))];
    next?.focus();
    next?.scrollIntoView({ block: 'nearest' });
  }
}
