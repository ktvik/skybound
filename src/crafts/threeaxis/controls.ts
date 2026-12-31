import type { ControlDef } from '@/controls/types';
import { ENGINE, RUDDER, flaps, stick, trim } from '../common/aircraft/stickControls';

/** Engine, flaps and stick; trim and rudder for whoever wants them. */
export function controls(free: boolean): ControlDef[] {
  return [
    ...ENGINE,
    flaps(0, 2),
    ...(free ? [trim('KeyR')] : []),
    stick(),
    ...(free ? [RUDDER] : []),
  ];
}
