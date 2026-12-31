import type { ControlDef } from './types';

/**
 * Which key or gamepad input works which control. A code is a `KeyboardEvent.code`, `Pad<button>`
 * or `Axis<n>+` / `Axis<n>-`. The craft suggests keys, the table below suggests gamepad inputs, and
 * what the player has chosen in the settings goes before both. Each craft has choices of its own,
 * kept under `<craft>:<control>.<part>`; what the game itself does is the same everywhere.
 */
export type Part = 'left' | 'right' | 'up' | 'downKey' | 'inc' | 'dec' | 'lever';
export type Side = 'key' | 'pad';
export type Overrides = Record<string, Partial<Record<Side, string[]>>>;
export type Action = 'action' | 'pause' | 'camera' | 'map' | 'airflow' | 'mode';

const LEFT_STICK = { left: 'Axis0-', right: 'Axis0+', up: 'Axis1-', downKey: 'Axis1+' };
type Usual = Partial<Record<Exclude<Part, 'lever'>, string>>;
const pair = (inc: string, dec?: string): Usual => (dec ? { inc, dec } : { inc });
const ACROSS = pair('Axis0+', 'Axis0-'), TWIST = pair('Axis2+', 'Axis2-'), CROSS_UP = pair('Pad12', 'Pad13'), CROSS_ACROSS = pair('Pad15', 'Pad14');

/** Suggested gamepad inputs, by the standard numbering. Controls on one craft must not share one. */
const PAD: Record<string, Usual> = {
  stick: LEFT_STICK, bar: LEFT_STICK, steer: LEFT_STICK, body: LEFT_STICK,
  throttle: pair('Pad7', 'Pad6'), airbrake: pair('Pad6', 'Pad7'), burner: pair('Pad7'), vent: pair('Pad6'), flare: pair('Pad7'),
  brakeL: pair('Pad6'), brakeR: pair('Pad7'), toggleL: pair('Pad6'), toggleR: pair('Pad7'),
  rudder: TWIST, pedals: TWIST, hips: TWIST, weight: ACROSS, harness: ACROSS, turn: ACROSS, speed: pair('Axis1-', 'Axis1+'),
  trim: CROSS_UP, trimmer: CROSS_UP, vg: CROSS_UP, armWing: CROSS_UP, arms: CROSS_UP, flaps: CROSS_ACROSS, legWing: CROSS_ACROSS, legs: CROSS_ACROSS,
  ears: pair('Pad4'), wheelBrake: pair('Pad4'), holdFront: pair('Pad4'), holdRear: pair('Pad5'), tuckL: pair('Pad14'), tuckR: pair('Pad15'),
  bStall: pair('Pad2'), slider: pair('Pad2'), gearUp: pair('Pad2'), drogue: pair('Pad2'), pull: pair('Pad2'),
  engine: pair('Pad3'), engineOff: pair('Pad3'), legsOut: pair('Pad3'), swap: pair('Pad3'), cutaway: pair('Pad1'), reserve: pair('Pad8'),
};

/** Things the game itself does. */
export const ACTIONS: Record<Action, Record<Side, string[]>> = {
  action: { key: ['Enter'], pad: ['Pad0'] },
  pause: { key: ['KeyP', 'Escape'], pad: ['Pad9'] },
  camera: { key: ['KeyM'], pad: ['Pad11'] },
  map: { key: ['KeyK'], pad: ['Pad10'] },
  airflow: { key: ['KeyN'], pad: [] },
  mode: { key: ['KeyH'], pad: [] },
};

/** The parts of a control that can be worked by themselves. */
export function partsOf(d: ControlDef): Part[] {
  if (d.widget === 'stick') return ['left', 'right', 'up', 'downKey'];
  return (d.widget === 'vslider' && !d.spring) || d.widget === 'hslider' ? ['dec', 'inc'] : ['inc'];
}

/** Whether it stays where it is put, so that a lever on a throttle quadrant can stand for it from end to end. */
export const hasLever = (d: ControlDef): boolean => d.widget === 'vslider' && !d.spring;
/** Name a player's choice is kept under. */
export const bindingId = (craft: string, d: ControlDef, part: Part): string => `${craft}:${d.id}.${part}`;

export const isPad = (code: string): boolean => code.startsWith('Pad') || code.startsWith('Axis');

class Bindings {
  overrides: Overrides = {};
  /** Takes the next input instead of the game, while the player chooses one. */
  listener: ((code: string) => void) | null = null;

  side(id: string, side: Side, usual: string[]): string[] { return this.overrides[id]?.[side] ?? usual; }
  /** Codes of one part of a control on one kind of device. */
  codes(d: ControlDef, part: Part, side: Side, craft = ''): string[] {
    const own = part === 'lever' ? undefined : d.pad?.[part] ?? PAD[d.id]?.[part];
    return this.side(bindingId(craft, d, part), side, side === 'pad' ? (own ? [own] : []) : part === 'lever' ? [] : d.keys?.[part] ?? []);
  }
  of(d: ControlDef, part: Part, craft: string): string[] { return [...this.codes(d, part, 'key', craft), ...this.codes(d, part, 'pad', craft)]; }
  action(a: Action, side: Side): string[] { return this.side(a, side, ACTIONS[a][side]); }
  /** What the game itself should do for this code. */
  find(code: string): Action | null {
    const side = isPad(code) ? 'pad' : 'key';
    return (Object.keys(ACTIONS) as Action[]).find((a) => this.action(a, side).includes(code)) ?? null;
  }
}
export const bindings = new Bindings();

const SIGNS: Record<string, string> = {
  ArrowLeft: '←', ArrowRight: '→', ArrowUp: '↑', ArrowDown: '↓', Escape: 'Esc', Backspace: '⌫', ShiftLeft: '⇧', ShiftRight: '⇧ →', ControlLeft: 'Ctrl', ControlRight: 'Ctrl →', AltLeft: 'Alt', AltRight: 'AltGr', MetaLeft: '⌘', MetaRight: '⌘ →',
  Comma: ',', Period: '.', Minus: '-', Equal: '=', Slash: '/', Backslash: '\\', Semicolon: ';', Quote: "'", BracketLeft: '[', BracketRight: ']', Backquote: '`', IntlBackslash: '<',
};
const XBOX = ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'View', 'Menu', 'L3', 'R3', '✛↑', '✛↓', '✛←', '✛→', 'Xbox'];
const SONY = ['✕', '○', '□', '△', 'L1', 'R1', 'L2', 'R2', 'Create', 'Options', 'L3', 'R3', '✛↑', '✛↓', '✛←', '✛→', 'PS'];
const STICKS = [['L ←', 'L →'], ['L ↑', 'L ↓'], ['R ←', 'R →'], ['R ↑', 'R ↓']];

/** Short name of a code, as printed on the device. */
export function codeName(code: string, pad = ''): string {
  const n = Number(/\d+/.exec(code)?.[0]);
  if (code.startsWith('Axis')) return STICKS[n]?.[code.endsWith('+') ? 1 : 0] ?? `${n + 1}${code.slice(-1)}`;
  if (code.startsWith('Pad')) return (/sony|playstation|dualsense|dualshock|054c|^wireless controller/i.test(pad) ? SONY : XBOX)[n] ?? `${n + 1}`;
  return SIGNS[code] ?? code.replace(/^(Key|Digit)/, '').replace(/^Numpad/, 'Num ');
}
