import * as THREE from 'three';
import type { ControlDef } from '@/controls/types';

/** Stick for pitch and roll. Aircraft without a throttle may use W and S for it too. */
export const stick = (up: string[] = [], down: string[] = []): ControlDef => ({
  id: 'stick', widget: 'stick', label: 'control.stick', slot: 'right', axis: ['axis.noseDown', 'axis.noseUp'],
  keys: { left: ['KeyA', 'ArrowLeft'], right: ['KeyD', 'ArrowRight'], up: [...up, 'ArrowUp'], downKey: [...down, 'ArrowDown'] },
});
export const RUDDER: ControlDef = { id: 'rudder', widget: 'hslider', label: 'control.rudder', slot: 'bottom', min: -1, max: 1, neutral: 0, spring: true, keys: { inc: ['KeyE'], dec: ['KeyQ'] } };
export const WHEEL_BRAKE: ControlDef = { id: 'wheelBrake', widget: 'hold', label: 'control.wheelBrake', keys: { inc: ['KeyB'] } };
/** What every small engine has. */
export const ENGINE: readonly ControlDef[] = [
  { id: 'throttle', widget: 'vslider', label: 'control.throttle', slot: 'left', tone: 'accent', keys: { inc: ['KeyW'], dec: ['KeyS'] } },
  { id: 'engineOff', widget: 'toggle', label: 'control.engineOff', keys: { inc: ['KeyG'] } },
  WHEEL_BRAKE,
];
/** Flap lever with notches. */
export const flaps = (min: number, max: number): ControlDef => ({ id: 'flaps', widget: 'vslider', label: 'control.flaps', slot: 'left', min, max, neutral: 0, step: 1, down: true, keys: { inc: ['KeyC'], dec: ['KeyX'] } });
export const trim = (noseDownKey: string): ControlDef => ({ id: 'trim', widget: 'vslider', label: 'control.trim', slot: 'left', min: -1, max: 1, neutral: 0, down: true, keys: { inc: ['KeyT'], dec: [noseDownKey] } });

/** Point of a craft that must not touch anything: position and radius, m. */
export const feeler = (x: number, y: number, z: number, r = 0.35): THREE.Vector4 => new THREE.Vector4(x, y, z, r);
