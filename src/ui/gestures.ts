export interface Gestures {
  /** One finger, or the mouse, has moved, px. */
  drag(dx: number, dy: number): void;
  /** Two fingers have moved together, px. */
  pan?(dx: number, dy: number): void;
  /** Two fingers or the wheel: how much larger, about which point of the element. */
  zoom(factor: number, x: number, y: number): void;
  /** A press that went nowhere. */
  tap?(x: number, y: number): void;
  /** Whether anything is held. */
  hold?(down: boolean): void;
  /** Movement that still counts as a tap, px. */
  slack?: number;
  /** Zoom for each unit the wheel turns. */
  wheel?: number;
}

/** Touch and mouse on something one drags and zooms, such as the view or the map. */
export function gestures(el: HTMLElement, on: Gestures): void {
  const fingers = new Map<number, { x: number; y: number }>(), slack = on.slack ?? 0;
  let moved = 0;
  el.addEventListener('pointerdown', (e) => {
    fingers.set(e.pointerId, { x: e.offsetX, y: e.offsetY });
    moved = fingers.size === 1 ? 0 : Infinity;
    on.hold?.(true);
    try { el.setPointerCapture(e.pointerId); } catch { /* synthetic events */ }
  });
  el.addEventListener('pointermove', (e) => {
    const f = fingers.get(e.pointerId);
    if (!f) return;
    const dx = e.offsetX - f.x, dy = e.offsetY - f.y;
    moved += Math.hypot(dx, dy);
    if (fingers.size === 2) {
      const o = [...fingers].find(([id]) => id !== e.pointerId)![1], before = Math.hypot(f.x - o.x, f.y - o.y), after = Math.hypot(e.offsetX - o.x, e.offsetY - o.y);
      on.pan?.(dx / 2, dy / 2);
      if (Math.min(before, after) > 10) on.zoom(after / before, (e.offsetX + o.x) / 2, (e.offsetY + o.y) / 2);
    } else if (moved > slack) on.drag(dx, dy);
    f.x = e.offsetX;
    f.y = e.offsetY;
  });
  const up = (e: PointerEvent, tap: boolean): void => {
    if (!fingers.delete(e.pointerId)) return;
    on.hold?.(fingers.size > 0);
    if (tap && moved <= slack) on.tap?.(e.offsetX, e.offsetY);
  };
  el.addEventListener('pointerup', (e) => up(e, true));
  el.addEventListener('pointercancel', (e) => up(e, false));
  el.addEventListener('wheel', (e) => { e.preventDefault(); on.zoom(Math.exp(-e.deltaY * (on.wheel ?? 0.001)), e.offsetX, e.offsetY); }, { passive: false });
}
