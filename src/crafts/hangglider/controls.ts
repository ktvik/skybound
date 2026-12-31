import type { ControlDef } from '@/controls/types';

/** Bar and flare; the rest of the gear for whoever wants it. */
export function controls(free: boolean): ControlDef[] {
  return [
    { id: 'bar', widget: 'stick', label: 'control.bar', slot: 'right', axis: ['axis.pushOut', 'axis.pullIn'],
      keys: { left: ['KeyA', 'ArrowLeft'], right: ['KeyD', 'ArrowRight'], up: ['KeyS', 'ArrowDown'], downKey: ['KeyW', 'ArrowUp'] } },
    ...(free ? [
      { id: 'vg', widget: 'vslider', label: 'control.vg', slot: 'left', neutral: 0.2, keys: { inc: ['KeyE'], dec: ['KeyQ'] } },
      { id: 'legsOut', widget: 'toggle', label: 'control.legsOut', keys: { inc: ['KeyG'] } },
      { id: 'drogue', widget: 'toggle', label: 'control.drogue', keys: { inc: ['KeyB'] } },
    ] satisfies ControlDef[] : []),
    { id: 'flare', widget: 'hold', label: 'control.flare', tone: 'accent', keys: { inc: ['Space'] } },
  ];
}
