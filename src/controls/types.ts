/** Declarative description of one on-screen control. Crafts return lists of these. */
export interface ControlDef {
  id: string;
  widget: 'stick' | 'vslider' | 'hslider' | 'toggle' | 'press' | 'hold';
  /** Translation key. */
  label: string;
  /** Where it sits in the bottom panel. Buttons share the chip row; a `hold` button with a slot becomes a big round one. */
  slot?: 'left' | 'center' | 'right' | 'bottom';
  min?: number;
  max?: number;
  /** Rest position; also the start value. */
  neutral?: number;
  /** Returns to neutral when released. */
  spring?: boolean;
  /** Sliders that increase when dragged down, like pulling a brake toggle. */
  down?: boolean;
  step?: number;
  /** KeyboardEvent.code lists. Sticks use x/y pairs. */
  keys?: { inc?: string[]; dec?: string[]; up?: string[]; downKey?: string[]; left?: string[]; right?: string[] };
  /** Gamepad inputs where the usual ones in `bindings.ts` are taken by something else. */
  pad?: { inc?: string; dec?: string; up?: string; downKey?: string; left?: string; right?: string };
  /** Small labels at a stick's ends: [up, down] translation keys. */
  axis?: [string, string];
  tone?: 'normal' | 'danger' | 'accent';
}
