import { t } from '@/i18n';
import { h } from './dom';

/** Screen width of one degree, px, and how high the band is. */
const WIDE = 3.2, HIGH = 26, TURN = 360 * WIDE;
const POINTS = ['n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw'];

/** One full turn drawn once; the browser only slides it. */
function drawBand(): string {
  const scale = 3, c = document.createElement('canvas'), g = c.getContext('2d')!;
  c.width = TURN * scale;
  c.height = HIGH * scale;
  g.scale(scale, scale);
  g.textAlign = 'center';
  for (let d = 0; d < 360; d += 5) {
    const x = d * WIDE, tall = d % 30 === 0 || d % 45 === 0 ? 7 : d % 10 === 0 ? 5 : 3;
    g.fillStyle = d % 45 === 0 ? '#f4f7f8' : 'rgb(244 247 248 / .6)';
    // The mark for north is cut in two by the seam, half at either end.
    for (const at of d ? [x] : [0, TURN]) g.fillRect(at - 0.7, HIGH - tall, 1.4, tall);
    const point = d % 45 === 0 ? t(`compass.short.${POINTS[d / 45]!}`) : d % 15 === 0 ? String(d) : '';
    if (!point) continue;
    const main = d % 90 === 0;
    g.font = `${main ? 700 : d % 45 === 0 ? 600 : 500} ${main ? 14 : d % 45 === 0 ? 12.5 : 11}px "Barlow Semi Condensed", "Avenir Next Condensed", system-ui, sans-serif`;
    if (d === 0) g.fillStyle = '#ff7a26';
    for (const at of d ? [x] : [0, TURN]) g.fillText(point, at, 14);
  }
  return `url(${c.toDataURL()})`;
}

export type Mark = 'waypoint' | 'target' | 'wind';
const wrap = (d: number): number => ((((d + 180) % 360) + 360) % 360) - 180;

/** Band along the top of the screen: where you look, and which way to what matters. Angles in degrees from north. */
export class Compass {
  private readonly band = h('div', { class: 'band' });
  private readonly read = h('output', {});
  private readonly marks: Record<Mark, HTMLElement> = { wind: h('i', { class: 'mark wind' }), target: h('i', { class: 'mark target' }), waypoint: h('i', { class: 'mark waypoint' }) };
  readonly element = h('div', { class: 'compass', role: 'img', 'aria-label': t('hud.compass') }, this.band, this.marks.wind, this.marks.target, this.marks.waypoint, this.read);
  private width = 0;

  constructor() {
    this.band.style.backgroundImage = drawBand();
    this.band.style.backgroundSize = `${TURN}px ${HIGH}px`;
    new ResizeObserver(([e]) => { this.width = e!.contentRect.width; }).observe(this.element);
  }

  update(view: number, marks: Record<Mark, number | null>): void {
    const { width } = this;
    if (!width) return;
    const v = ((view % 360) + 360) % 360, shift = (((width / 2 - v * WIDE) % TURN) + TURN) % TURN;
    this.band.style.transform = `translate3d(${(shift - TURN).toFixed(1)}px,0,0)`;
    const text = `${String(Math.round(v) % 360).padStart(3, '0')}°`;
    if (this.read.textContent !== text) this.read.textContent = text;
    for (const [id, el] of Object.entries(this.marks) as [Mark, HTMLElement][]) {
      const at = marks[id];
      el.hidden = at === null;
      if (at === null) continue;
      // What lies outside the band waits at the nearer end.
      const x = wrap(at - v) * WIDE, end = width / 2 - 9, off = Math.abs(x) > end;
      el.classList.toggle('left', off && x < 0);
      el.classList.toggle('right', off && x > 0);
      el.style.transform = `translate3d(${(width / 2 + Math.max(-end, Math.min(end, x))).toFixed(1)}px,0,0)`;
    }
  }
}
