import type { ControlDef } from '@/controls/types';
import { STEER } from '../common/canopy/canopyCraft';

/** One stick with help; every line and lever without. */
export function controls(free: boolean, motor: boolean): ControlDef[] {
  const more: ControlDef[] = motor ? [{ id: 'engine', widget: 'toggle', label: 'control.engine', tone: 'accent', keys: { inc: ['KeyI'] } }] : [];
  const reserve: ControlDef = { id: 'reserve', widget: 'press', label: 'control.reserve', tone: 'danger', keys: { inc: ['KeyR'] } };
  if (!free) return [
    ...(motor ? [{ id: 'throttle', widget: 'vslider', label: 'control.throttle', slot: 'left', tone: 'accent', pad: { inc: 'Axis3-', dec: 'Axis3+' }, keys: { inc: ['KeyE'], dec: ['KeyQ'] } } satisfies ControlDef] : []),
    STEER,
    { id: 'ears', widget: 'toggle', label: 'control.ears', keys: { inc: ['KeyB'] } },
    ...more, reserve,
  ];
  const list: ControlDef[] = [
    { id: 'brakeL', widget: 'vslider', label: 'control.brakeL', slot: 'left', spring: true, down: true, keys: { inc: ['KeyA', 'KeyS'] } },
    { id: 'speed', widget: 'vslider', label: 'control.speedbar', slot: 'center', keys: { inc: ['KeyW', 'ArrowUp'], dec: ['ArrowDown'] } },
    { id: 'trimmer', widget: 'vslider', label: 'control.trimmer', slot: 'center', min: -1, max: 1, neutral: 0, keys: { inc: ['KeyT'], dec: ['KeyG'] } },
    { id: 'brakeR', widget: 'vslider', label: 'control.brakeR', slot: 'right', spring: true, down: true, keys: { inc: ['KeyD', 'KeyS'] } },
    { id: 'weight', widget: 'hslider', label: 'control.weight', slot: 'bottom', min: -1, max: 1, neutral: 0, spring: true, keys: { inc: ['ArrowRight'], dec: ['ArrowLeft'] } },
    { id: 'ears', widget: 'toggle', label: 'control.ears', keys: { inc: ['KeyB'] } },
    // The brakes stay in the hands' loops while the C risers are pulled instead, as when a brake line is lost.
    { id: 'holdRear', widget: 'toggle', label: 'control.cRisers', keys: { inc: ['KeyF'] } },
    { id: 'tuckL', widget: 'hold', label: 'control.tuckL', keys: { inc: ['KeyZ'] } },
    { id: 'tuckR', widget: 'hold', label: 'control.tuckR', keys: { inc: ['KeyC'] } },
    { id: 'bStall', widget: 'hold', label: 'control.bStall', keys: { inc: ['KeyV'] } },
  ];
  if (motor) list.splice(2, 0, { id: 'throttle', widget: 'vslider', label: 'control.throttle', slot: 'center', tone: 'accent', pad: { inc: 'Axis3-', dec: 'Axis3+' }, keys: { inc: ['KeyE'], dec: ['KeyQ'] } });
  list.push(
    ...more,
    { id: 'cutaway', widget: 'press', label: 'control.cutaway', tone: 'danger', keys: { inc: ['KeyX'] } },
    reserve,
  );
  return list;
}
