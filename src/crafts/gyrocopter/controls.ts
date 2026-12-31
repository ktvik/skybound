import type { ControlDef } from '@/controls/types';
import { ENGINE, RUDDER, stick, trim } from '../common/aircraft/stickControls';

/** Engine and stick; trim and pedals for whoever wants them. */
export function controls(free: boolean): ControlDef[] {
  return [
    ...ENGINE,
    stick(),
    // With help the feet follow the stick by themselves.
    ...(free ? [trim('KeyR'), RUDDER] : []),
  ];
}
