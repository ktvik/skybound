import type { ControlDef } from '@/controls/types';
import { RUDDER, WHEEL_BRAKE, flaps, stick, trim } from '../common/aircraft/stickControls';

/** Airbrake and stick; flaps, trim, rudder and wheel for whoever wants them. */
export function controls(free: boolean): ControlDef[] {
  return [
    { id: 'airbrake', widget: 'vslider', label: 'control.airbrake', slot: 'left', down: true, keys: { inc: ['KeyF'], dec: ['KeyV'] } },
    ...(free ? [flaps(-1, 3), trim('KeyG')] : []),
    stick(['KeyW'], ['KeyS']),
    ...(free ? [RUDDER, { id: 'gearUp', widget: 'toggle', label: 'control.gearUp', keys: { inc: ['KeyL'] } } satisfies ControlDef] : []),
    WHEEL_BRAKE,
  ];
}
