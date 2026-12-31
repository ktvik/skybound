import { h, icon, ICONS } from './dom';

/** Sideways scrolling row with chevrons that show, and lead to, whatever lies beyond either edge. */
export class Shelf {
  readonly element: HTMLElement;
  private readonly watch = new ResizeObserver(() => this.refresh());
  private readonly back: HTMLElement;
  private readonly next: HTMLElement;

  constructor(readonly row: HTMLElement) {
    this.back = this.chevron('back', ICONS.back, -1);
    this.next = this.chevron('next', ICONS.next, 1);
    this.element = h('div', { class: 'shelf' }, row, this.back, this.next);
    row.addEventListener('scroll', () => this.refresh(), { passive: true });
    this.watch.observe(row);
  }

  /** The items themselves can be reached without these, so assistive technology skips them. */
  private chevron(side: string, shape: string, way: -1 | 1): HTMLElement {
    return h('button', { class: `chevron ${side}`, type: 'button', tabindex: -1, 'aria-hidden': 'true', onclick: () => this.glide(this.row.scrollLeft + way * this.row.clientWidth * 0.65) }, icon(shape));
  }

  private glide(left: number): void {
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.row.scrollTo({ left, behavior: calm ? 'auto' : 'smooth' });
  }

  /** Bring an item to the middle, gliding there from `from` when given. */
  center(item: HTMLElement, from?: number): void {
    const { row } = this, left = item.offsetLeft - (row.clientWidth - item.offsetWidth) / 2;
    if (from === undefined) row.scrollLeft = left;
    else { row.scrollLeft = from; this.glide(left); }
    this.refresh();
  }

  private refresh(): void {
    const { scrollLeft, scrollWidth, clientWidth } = this.row;
    this.back.classList.toggle('show', scrollLeft > 6);
    this.next.classList.toggle('show', scrollLeft < scrollWidth - clientWidth - 6);
  }

  dispose(): void { this.watch.disconnect(); }
}
