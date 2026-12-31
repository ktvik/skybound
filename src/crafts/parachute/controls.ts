import type { ControlDef } from '@/controls/types';

/** Steering with the body alone; arms and legs by themselves for whoever wants that. */
export function controls(free: boolean): ControlDef[] {
  return [
    { id: 'body', widget: 'stick', label: 'control.body', slot: 'right', axis: ['axis.track', 'axis.back'],
      keys: { left: ['KeyA', 'ArrowLeft'], right: ['KeyD', 'ArrowRight'], up: ['KeyW', 'ArrowUp'], downKey: ['KeyS', 'ArrowDown'] } },
    ...(free ? [
      { id: 'arms', widget: 'vslider', label: 'control.arms', slot: 'left', neutral: 0.6, keys: { inc: ['KeyE'], dec: ['KeyQ'] } },
      { id: 'legs', widget: 'vslider', label: 'control.legs', slot: 'left', neutral: 0.6, keys: { inc: ['KeyC'], dec: ['KeyZ'] } },
    ] satisfies ControlDef[] : []),
  ];
}
