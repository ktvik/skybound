import type { ControlDef } from '@/controls/types';
import { ENGINE } from '../common/aircraft/stickControls';

/** Engine and bar; the nosewheel steers with the feet. */
export function controls(free: boolean): ControlDef[] {
  return [
    ...ENGINE,
    { id: 'bar', widget: 'stick', label: 'control.bar', slot: 'right', axis: ['axis.pushOut', 'axis.pullIn'],
      keys: { left: ['KeyA', 'ArrowLeft'], right: ['KeyD', 'ArrowRight'], up: ['ArrowDown'], downKey: ['ArrowUp'] } },
    ...(free ? [{ id: 'pedals', widget: 'hslider', label: 'control.pedals', slot: 'bottom', min: -1, max: 1, neutral: 0, spring: true, keys: { inc: ['KeyE'], dec: ['KeyQ'] } } satisfies ControlDef] : []),
  ];
}
