import { clamp } from '@/core/math';
import { t } from '@/i18n';
import { h } from '@/ui/dom';
import type { Controls } from './state';
import type { ControlDef } from './types';

/**
 * Builds the bottom control panel from ControlDefs. Each widget owns its pointer,
 * so several can be moved at once on a touch screen.
 */
export class ControlPanel {
  readonly element = h('div', { class: 'controls' });
  private readonly painters: (() => void)[] = [];

  constructor(private readonly state: Controls) {}

  /** @param extra goes first among the buttons */
  build(defs: readonly ControlDef[], extra: HTMLElement | null = null): void {
    this.painters.length = 0;
    const slots = { left: h('div', { class: 'slot left' }), center: h('div', { class: 'slot center' }), right: h('div', { class: 'slot right' }) };
    const chips = h('div', { class: 'chips' }, extra);
    const bottom = h('div', { class: 'slot bottom' });
    for (const d of defs) {
      if (d.widget === 'hold' && d.slot && d.slot !== 'bottom') slots[d.slot].append(this.button(d, 'big'));
      else if (d.widget === 'toggle' || d.widget === 'press' || d.widget === 'hold') chips.append(this.button(d));
      else if (d.widget === 'stick') slots[(d.slot ?? 'right') as 'right'].append(this.stick(d));
      else if (d.widget === 'hslider') bottom.append(this.horizontal(d));
      else slots[(d.slot ?? 'left') as 'left'].append(this.vertical(d));
    }
    const main = h('div', { class: 'main' }, slots.left, slots.center, slots.right);
    this.element.replaceChildren(chips, main, bottom);
    this.paint();
  }

  /** Mirrors keyboard and automatic changes onto the widgets. */
  paint(): void { for (const p of this.painters) p(); }

  private track(el: HTMLElement, id: string, move: (e: PointerEvent, first: boolean) => void, end: () => void): void {
    let active = -1;
    el.addEventListener('pointerdown', (e) => {
      if (active !== -1) return;
      e.preventDefault();
      active = e.pointerId;
      try { el.setPointerCapture(active); } catch { /* synthetic events */ }
      this.state.touched.add(id);
      el.classList.add('active');
      move(e, true);
    });
    el.addEventListener('pointermove', (e) => { if (e.pointerId === active) move(e, false); });
    const stop = (e: PointerEvent): void => {
      if (e.pointerId !== active) return;
      active = -1;
      this.state.touched.delete(id);
      el.classList.remove('active');
      end();
    };
    el.addEventListener('pointerup', stop);
    el.addEventListener('pointercancel', stop);
  }

  private stick(d: ControlDef): HTMLElement {
    const knob = h('div', { class: 'knob' });
    const pad = h('div', { class: 'pad', role: 'group', 'aria-label': t(d.label) },
      d.axis && h('span', { class: 'axis top' }, t(d.axis[0])), d.axis && h('span', { class: 'axis end' }, t(d.axis[1])), knob);
    let ox = 0, oy = 0;
    this.track(pad, d.id, (e, first) => {
      const r = pad.getBoundingClientRect();
      if (first) { ox = e.clientX; oy = e.clientY; }
      // Relative to where the thumb lands, so the first touch never jerks the craft.
      const reach = r.width * 0.36;
      let x = clamp((e.clientX - ox) / reach, -1, 1), y = clamp((e.clientY - oy) / reach, -1, 1);
      const soft = (v: number): number => Math.sign(v) * Math.pow(Math.abs(v), 1.35);
      x = soft(x); y = soft(y);
      this.state.set(`${d.id}X`, x);
      this.state.set(`${d.id}Y`, y);
      this.paint();
    }, () => { this.state.set(`${d.id}X`, 0); this.state.set(`${d.id}Y`, 0); this.paint(); });
    this.painters.push(() => {
      knob.style.transform = `translate(${(this.state.get(`${d.id}X`) * 100).toFixed(1)}%, ${(this.state.get(`${d.id}Y`) * 100).toFixed(1)}%)`;
    });
    return h('div', { class: 'widget stick' }, pad, h('span', { class: 'name' }, t(d.label)));
  }

  private vertical(d: ControlDef): HTMLElement {
    const min = d.min ?? 0, max = d.max ?? 1, neutral = d.neutral ?? 0;
    const fill = h('i'), grip = h('b');
    const rail = h('div', { class: `rail${d.spring ? ' spring' : ''}${d.down ? ' down' : ''}` }, fill, grip);
    const el = h('div', { class: `widget vslider ${d.tone ?? ''}`, role: 'slider', tabindex: 0, 'aria-label': t(d.label), 'aria-valuemin': min, 'aria-valuemax': max }, rail, h('span', { class: 'name' }, t(d.label)));
    let startY = 0, startV = 0;
    this.track(el, d.id, (e, first) => {
      const r = rail.getBoundingClientRect();
      if (first) { startY = e.clientY; startV = this.state.get(d.id); if (d.spring) startV = neutral; }
      const travel = ((e.clientY - startY) / (r.height * 0.8)) * (max - min) * (d.down ? 1 : -1);
      let v = clamp(startV + travel, min, max);
      if (d.step) v = Math.round(v / d.step) * d.step;
      this.state.set(d.id, v);
      this.paint();
    }, () => { if (d.spring) this.state.set(d.id, neutral); this.paint(); });
    const frac = (v: number): number => (v - min) / (max - min);
    this.painters.push(() => {
      const v = this.state.get(d.id);
      const p = d.down ? frac(v) : 1 - frac(v);
      const n = d.down ? frac(neutral) : 1 - frac(min < 0 ? neutral : min);
      grip.style.top = `calc(15px + (100% - 30px) * ${p.toFixed(3)})`;
      fill.style.top = `${Math.min(p, n) * 100}%`;
      fill.style.height = `${Math.abs(p - n) * 100}%`;
      el.setAttribute('aria-valuenow', v.toFixed(2));
    });
    return el;
  }

  private horizontal(d: ControlDef): HTMLElement {
    const min = d.min ?? -1, max = d.max ?? 1, neutral = d.neutral ?? 0;
    const fill = h('i'), grip = h('b');
    const rail = h('div', { class: 'rail' }, h('span', { class: 'name' }, t(d.label)), fill, grip);
    const el = h('div', { class: 'widget hslider', role: 'slider', tabindex: 0, 'aria-label': t(d.label), 'aria-valuemin': min, 'aria-valuemax': max }, rail);
    let start = 0;
    this.track(el, d.id, (e, first) => {
      const r = rail.getBoundingClientRect();
      if (first) start = e.clientX;
      this.state.set(d.id, clamp(neutral + ((e.clientX - start) / (r.width * 0.4)) * (max - min) * 0.5, min, max));
      this.paint();
    }, () => { if (d.spring) this.state.set(d.id, neutral); this.paint(); });
    this.painters.push(() => {
      const p = (this.state.get(d.id) - min) / (max - min), n = (neutral - min) / (max - min);
      grip.style.left = `calc(19px + (100% - 38px) * ${p.toFixed(3)})`;
      fill.style.left = `${Math.min(p, n) * 100}%`;
      fill.style.width = `${Math.abs(p - n) * 100}%`;
      el.setAttribute('aria-valuenow', this.state.get(d.id).toFixed(2));
    });
    return el;
  }

  private button(d: ControlDef, shape = 'chip'): HTMLElement {
    const el = h('button', { class: `${shape} ${d.tone ?? ''}`, type: 'button' }, t(d.label));
    if (d.widget === 'hold') this.track(el, d.id, () => this.state.set(d.id, 1), () => this.state.set(d.id, 0));
    else el.addEventListener('click', () => {
      if (d.widget === 'press') this.state.press(d.id);
      else this.state.set(d.id, this.state.on(d.id) ? 0 : 1);
      this.paint();
    });
    if (d.widget !== 'press') this.painters.push(() => {
      el.classList.toggle('on', this.state.on(d.id));
      if (d.widget === 'toggle') el.setAttribute('aria-pressed', String(this.state.on(d.id)));
    });
    return el;
  }
}
