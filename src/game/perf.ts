import type * as THREE from 'three';
import { h } from '@/ui/dom';
import { t } from '@/i18n';
import type { Trials } from './trials';

/** Frames remembered: about five minutes at 60 a second. */
const KEPT = 18000;

/** The parts that make the country round the camera; what they take together is the time spent building. */
export const BUILDING = ['terrain', 'squares', 'charts', 'trees', 'houses', 'grass'];

/**
 * Measures how the game runs, when it is turned on in the settings or the address ends in ?perf. Off, every call returns at once.
 * A frame is cut into laps: `lap('trees')` books the time since the lap before it.
 */
class Perf {
  private readonly asked = new URLSearchParams(location.search).has('perf');
  on = this.asked;

  /** The player's own switch. Turning it off puts back whatever was left out for comparison. */
  enable(on: boolean, gl: THREE.WebGLRenderer): void {
    if (this.asked || on === this.on) return;
    this.on = on;
    this.reset();
    gl.info.autoReset = !on;
    if (on) return;
    this.trials?.stop();
    this.switches.forEach((set) => set(true));
    this.panel?.remove();
    this.panel = null;
  }
  /** Time booked to each part in the frame that runs, and all told, ms. */
  readonly now = new Map<string, number>();
  readonly sum = new Map<string, number>();
  readonly worst = new Map<string, number>();
  /** Real time between frames, and time the main thread worked, ms. */
  private readonly gaps = new Float32Array(KEPT);
  private readonly work = new Float32Array(KEPT);
  private count = 0;
  private triangles = 0;
  private calls = 0;
  private drawn = 0;
  private last = 0;
  private begun = 0;
  private panel: HTMLElement | null = null;
  private shown = 0;
  /** Anything else worth a line: resolution, whether a worker runs. */
  readonly notes = new Map<string, () => string>();
  /** Things that can be switched off and on while flying, to compare. */
  readonly switches = new Map<string, (on: boolean) => void>();

  /** Times the flight with one thing left out after the other. */
  trials: Trials | null = null;

  frame(): void { if (this.on) { this.begun = this.last = performance.now(); this.now.clear(); } }

  lap(name: string): void {
    if (!this.on) return;
    const at = performance.now(), ms = at - this.last;
    this.last = at;
    this.now.set(name, (this.now.get(name) ?? 0) + ms);
  }

  /** @param gap real time since the frame before, ms; 0 when that says nothing, as in a pause */
  done(gap: number, gl: THREE.WebGLRenderer): void {
    if (!this.on) return;
    gl.info.autoReset = false;
    const { render } = gl.info;
    if (gap > 0) {
      this.trials?.frame(gap);
      const i = this.count++ % KEPT;
      this.gaps[i] = gap;
      this.work[i] = performance.now() - this.begun;
      for (const [k, v] of this.now) { this.sum.set(k, (this.sum.get(k) ?? 0) + v); this.worst.set(k, Math.max(this.worst.get(k) ?? 0, v)); }
      this.triangles += render.triangles; this.calls += render.calls; this.drawn++;
    }
    gl.info.reset();
    if (this.begun - this.shown > 500) { this.shown = this.begun; this.show(); }
  }

  reset(): void { this.count = this.triangles = this.calls = this.drawn = 0; this.sum.clear(); this.worst.clear(); }

  report(): { frames: number; gap: Spread; work: Spread; late: number; triangles: number; calls: number; parts: Record<string, [mean: number, worst: number]> } {
    const n = Math.min(this.count, KEPT), gaps = this.gaps.subarray(0, n), all = Math.max(1, this.count);
    return {
      frames: this.count, gap: spread(gaps), work: spread(this.work.subarray(0, n)), late: gaps.reduce((a, v) => a + +(v > 34), 0) / Math.max(1, n),
      triangles: this.triangles / Math.max(1, this.drawn), calls: this.calls / Math.max(1, this.drawn),
      parts: Object.fromEntries([...this.sum].map(([k, v]) => [k, [v / all, this.worst.get(k)!]])),
    };
  }

  private show(): void {
    if (!this.panel) {
      const text = h('pre', {}), copy = h('button', { type: 'button', onclick: () => void navigator.clipboard?.writeText(text.textContent ?? '').then(() => { copy.textContent = t('perf.copied'); }, () => {}) }, t('perf.copy'));
      this.panel = h('aside', { class: 'perf' }, text, h('div', {}, h('button', { type: 'button', onclick: () => this.reset() }, t('perf.again')), copy, ...[...this.switches].map(([k, set]) => {
        let on = true;
        const b = h('button', { type: 'button', onclick: () => { on = !on; set(on); b.textContent = `${k}: ${t(on ? 'perf.on' : 'perf.off')}`; this.reset(); } }, `${k}: ${t('perf.on')}`);
        return b;
      }), h('button', { type: 'button', onclick: () => { this.reset(); this.trials?.start(); } }, t('perf.trial')), h('button', { type: 'button', onclick: () => this.panel!.classList.toggle('small') }, t('perf.fold'))));
      document.body.append(this.panel);
    }
    const r = this.report(), f = (v: number): string => v.toFixed(1);
    this.panel.querySelector('pre')!.textContent = [
      `${t('perf.frame')} ${f(r.gap.mean)} ms  ${t('perf.worst')} ${f(r.gap.worst)}`,
      `${t('perf.work')} ${f(r.work.mean)} ms  ${t('perf.worst')} ${f(r.work.worst)}`,
      `${t('perf.building')} ${f(BUILDING.reduce((a, k) => a + (r.parts[k]?.[0] ?? 0), 0))} ms`,
      `${t('perf.late')} ${f(r.late * 100)} %  (${r.frames})`,
      `${t('perf.triangles')} ${Math.round(r.triangles / 1000)}k  ${t('perf.calls')} ${Math.round(r.calls)}`,
      ...Object.entries(r.parts).map(([k, [mean, worst]]) => `  ${k.padEnd(8)} ${mean.toFixed(2)}  ${t('perf.most')} ${f(worst)}`),
      ...[...this.notes].map(([k, v]) => `${k} ${v()}`),
      ...(this.trials?.text ? [t('perf.without'), this.trials.text] : []),
    ].join('\n');
  }
}

interface Spread { mean: number; worst: number }
/** Mean, and mean of the slowest hundredth. */
function spread(v: Float32Array): Spread {
  if (!v.length) return { mean: 0, worst: 0 };
  const s = v.slice().sort(), k = Math.max(1, Math.floor(s.length / 100));
  let all = 0, slow = 0;
  for (let i = 0; i < s.length; i++) { all += s[i]!; if (i >= s.length - k) slow += s[i]!; }
  return { mean: all / s.length, worst: slow / k };
}

export const perf = new Perf();
declare global { interface Window { __perf?: Perf } }
if (perf.on) window.__perf = perf;
