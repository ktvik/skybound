import { approach, clamp } from '@/core/math';
import { bindings, hasLever, isPad, partsOf, type Part } from './bindings';
import { gamepad } from './gamepad';
import type { ControlDef } from './types';

/**
 * Current value of every control, written by touch widgets, the keyboard and a gamepad, and
 * read by crafts. Sticks store two values: `<id>X` (right +) and `<id>Y` (down/back +).
 */
export class Controls {
  private readonly values = new Map<string, number>();
  private readonly presses = new Set<string>();
  private defs: readonly ControlDef[] = [];
  private readonly held = new Set<string>();
  /** Controls currently driven by a finger; the keyboard leaves these alone. */
  readonly touched = new Set<string>();

  /** Whose bindings count. */
  private craft = '';
  /** Where each lever stood when it last had a say. */
  private readonly levers = new Map<string, number>();

  /** Swap the active set, keeping values of controls present in both. */
  setDefs(defs: readonly ControlDef[], craft: string): void {
    this.defs = defs;
    this.craft = craft;
    this.touched.clear();
    for (const d of defs) {
      if (d.widget === 'stick') {
        this.values.set(`${d.id}X`, 0);
        this.values.set(`${d.id}Y`, 0);
      } else if (!this.values.has(d.id) || d.spring) this.values.set(d.id, d.neutral ?? 0);
    }
  }

  get(id: string): number { return this.values.get(id) ?? 0; }
  /** Value of a control the present layout may not have. */
  or(id: string, fallback: number): number { return this.values.get(id) ?? fallback; }
  /** Forgets what is not in the present set, so nothing hidden stays pulled. */
  tidy(): void {
    const ids = new Set(this.defs.flatMap((d) => (d.widget === 'stick' ? [`${d.id}X`, `${d.id}Y`] : [d.id])));
    for (const id of [...this.values.keys()]) if (!ids.has(id)) this.values.delete(id);
  }
  set(id: string, v: number): void { this.values.set(id, v); }
  on(id: string): boolean { return this.get(id) > 0.5; }

  press(id: string): void { this.presses.add(id); }
  /** True once per press. */
  consume(id: string): boolean { return this.presses.delete(id); }

  reset(): void {
    this.values.clear();
    this.presses.clear();
    this.held.clear();
  }

  releaseKeys(): void { this.held.clear(); }

  /** A key or gamepad input went down or up. Returns true when it belongs to an active control. */
  key(code: string, down: boolean): boolean {
    let used = false;
    for (const d of this.defs) {
      if (partsOf(d).some((p) => bindings.of(d, p, this.craft).includes(code))) used = true;
      if (down && !this.held.has(code) && bindings.of(d, 'inc', this.craft).includes(code)) {
        if (d.widget === 'press') this.press(d.id);
        if (d.widget === 'toggle') this.set(d.id, this.on(d.id) ? 0 : 1);
      }
    }
    if (down) this.held.add(code);
    else this.held.delete(code);
    return used;
  }

  /** Whether some control listens to this input now. */
  uses(code: string): boolean { return this.defs.some((d) => partsOf(d).some((p) => bindings.of(d, p, this.craft).includes(code))); }

  /** Moves controls worked from outside the screen, smoothly as a hand would. Sticks and triggers count by how far they are pressed. */
  update(dt: number): void {
    for (const d of this.defs) {
      if (this.touched.has(d.id)) continue;
      let quick = 1;
      const on = (p: Part): number => {
        let most = 0;
        for (const c of bindings.of(d, p, this.craft)) {
          const v = isPad(c) ? gamepad.value(c) : this.held.has(c) ? 1 : 0;
          if (v > 0 && isPad(c)) quick = 4;
          most = Math.max(most, v);
        }
        return most;
      };
      if (d.widget === 'stick') {
        const x = on('right') - on('left'), y = on('downKey') - on('up');
        this.set(`${d.id}X`, approach(this.get(`${d.id}X`), x, dt * 3.2 * quick));
        this.set(`${d.id}Y`, approach(this.get(`${d.id}Y`), y, dt * 2.6 * quick));
      } else if (d.widget === 'hold') this.set(d.id, on('inc') > 0.4 ? 1 : 0);
      else if (d.widget === 'vslider' || d.widget === 'hslider') {
        const min = d.min ?? 0, max = d.max ?? 1, rest = d.neutral ?? 0;
        const dir = on('inc') - on('dec');
        const v = this.get(d.id);
        if (d.spring) this.set(d.id, approach(v, rest + dir * (dir > 0 ? max - rest : rest - min), dt * 2.6 * (max - min) * quick));
        else if (dir) this.set(d.id, clamp(v + dir * dt * 0.8 * (max - min), min, max));
        if (hasLever(d)) this.lever(d, min, max);
      }
    }
  }

  /** A lever sets the control to where it stands, but only when it is moved, so that keys and the screen work as well. */
  private lever(d: ControlDef, min: number, max: number): void {
    const code = bindings.codes(d, 'lever', 'pad', this.craft)[0];
    if (!code || !gamepad.connected) { this.levers.delete(d.id); return; }
    const at = gamepad.along(code), last = this.levers.get(d.id);
    if (last === undefined) this.levers.set(d.id, at);
    else if (Math.abs(at - last) > 0.015) {
      this.levers.set(d.id, at);
      // The ends are hard to reach exactly.
      this.set(d.id, min + clamp((at - 0.02) / 0.96) * (max - min));
    }
  }
}
