import { bindings } from './bindings';

const REST = 0.14;

/** Reads the first gamepad once per frame: how far everything is pressed, and what was just pressed or let go. */
class GamepadReader {
  /** 0..1 for every `Pad` and `Axis` code. */
  readonly values = new Map<string, number>();
  name = '';
  /** The page is not allowed to see gamepads. */
  blocked = false;
  onEdge: (code: string, down: boolean) => void = () => undefined;
  onChange: (connected: boolean) => void = () => undefined;
  /** Where axes stood when first seen: some triggers and levers rest at one end. */
  private rest: number[] = [];
  private axes: readonly number[] = [];

  get connected(): boolean { return this.name !== ''; }
  /** How far along its whole travel something is, 0..1; the end named in the code counts as full. */
  along(code: string): number {
    if (!code.startsWith('Axis')) return this.value(code);
    const v = (1 + (this.axes[parseInt(code.slice(4), 10)] ?? 0)) / 2;
    return code.endsWith('-') ? 1 - v : v;
  }
  value(code: string): number { return this.values.get(code) ?? 0; }

  private find(): Gamepad | null {
    if (this.blocked || !navigator.getGamepads) return null;
    try { return [...navigator.getGamepads()].find((p) => p?.connected) ?? null; } catch { this.blocked = true; return null; }
  }

  poll(): void {
    const pad = this.find(), name = pad ? pad.id || 'Gamepad' : '';
    if (name !== this.name) {
      if (this.name) for (const [code, v] of this.values) if (v > 0.5) this.onEdge(code, false);
      this.values.clear();
      this.name = name;
      this.rest = pad ? pad.axes.map((v, i) => (i > 3 && Math.abs(v) > 0.5 ? Math.sign(v) : 0)) : [];
      this.onChange(!!pad);
    }
    this.axes = pad?.axes ?? [];
    if (!pad) return;
    pad.buttons.forEach((b, i) => this.put(`Pad${i}`, Math.max(b.value, b.pressed ? 1 : 0)));
    pad.axes.forEach((raw, i) => {
      const rest = this.rest[i] ?? 0, v = rest ? (raw - rest) / 2 : raw, a = Math.max(0, (Math.abs(v) - REST) / (1 - REST));
      this.put(`Axis${i}+`, v > 0 ? Math.min(1, a) : 0);
      this.put(`Axis${i}-`, v < 0 ? Math.min(1, a) : 0);
    });
  }

  private put(code: string, v: number): void {
    const old = this.value(code), was = old > 0.5, is = v > 0.5;
    this.values.set(code, v);
    if (was === is) return;
    if (is && bindings.listener) { bindings.listener(code); return; }
    this.onEdge(code, is);
  }
}
export const gamepad = new GamepadReader();
