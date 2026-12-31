import type { ControlDef } from '@/controls/types';
import { offers, type Offer } from '../offers';
import { STEER } from './canopyCraft';

export const PULL: ControlDef = { id: 'pull', widget: 'press', label: 'control.pull', tone: 'accent', keys: { inc: ['Space'] } };

/** Under the canopy: one stick with help, every line without. */
export const canopyControls = (reserveUsed: boolean, free: boolean): ControlDef[] => [
  ...(free ? [
  { id: 'toggleL', widget: 'vslider', label: 'control.toggleL', slot: 'left', spring: true, down: true, keys: { inc: ['KeyA', 'KeyS'] } },
  { id: 'toggleR', widget: 'vslider', label: 'control.toggleR', slot: 'right', spring: true, down: true, keys: { inc: ['KeyD', 'KeyS'] } },
  { id: 'harness', widget: 'hslider', label: 'control.harness', slot: 'bottom', min: -1, max: 1, neutral: 0, spring: true, keys: { inc: ['ArrowRight'], dec: ['ArrowLeft'] } },
  // Two hands, one grip at a time: the two levers pull whatever is held.
  { id: 'holdFront', widget: 'toggle', label: 'control.frontRisers', keys: { inc: ['KeyW'] } },
  { id: 'holdRear', widget: 'toggle', label: 'control.rearRisers', keys: { inc: ['KeyE'] } },
  { id: 'slider', widget: 'toggle', label: 'control.slider', keys: { inc: ['KeyG'] } },
  ] satisfies ControlDef[] : [STEER]),
  ...(reserveUsed ? [] : [
    { id: 'cutaway', widget: 'press', label: 'control.cutaway', tone: 'danger', keys: { inc: ['KeyX'] } },
    { id: 'reserve', widget: 'press', label: 'control.reserve', tone: 'danger', keys: { inc: ['KeyR'] } },
  ] satisfies ControlDef[]),
];

/** Everything a jumper can use, from the exit to the ground. */
export const jumpOffers = (freefall: (free: boolean) => ControlDef[]): Offer[] => offers((free) => [...freefall(free), PULL], (free) => canopyControls(false, free));
