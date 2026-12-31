import type { ControlDef } from '@/controls/types';

/** Burner and vents, a propeller if the basket has one, and changing places with the passenger. */
export function controls(motor: boolean, guest: boolean): ControlDef[] {
  const list: ControlDef[] = [
    { id: 'vent', widget: 'hold', label: 'control.vent', slot: 'left', keys: { inc: ['KeyS', 'ArrowDown'] } },
    { id: 'burner', widget: 'hold', label: 'control.burner', slot: 'right', tone: 'accent', keys: { inc: ['Space', 'KeyW', 'ArrowUp'] } },
    { id: 'turn', widget: 'hslider', label: 'control.turnVent', slot: 'bottom', min: -1, max: 1, neutral: 0, spring: true, keys: { inc: ['KeyD', 'ArrowRight'], dec: ['KeyA', 'ArrowLeft'] } },
  ];
  if (guest) list.push({ id: 'swap', widget: 'press', label: 'control.toPassenger', keys: { inc: ['KeyT'] } });
  if (motor) list.push({ id: 'throttle', widget: 'vslider', label: 'control.throttle', slot: 'center', pad: { inc: 'Axis3-', dec: 'Axis3+' }, keys: { inc: ['KeyE'], dec: ['KeyQ'] } });
  return list;
}
