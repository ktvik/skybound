import type { ControlDef } from '@/controls/types';

/** Steering with the body alone; arms and legs by themselves for whoever wants that. */
export function controls(free: boolean): ControlDef[] {
  return [
    { id: 'body', widget: 'stick', label: 'control.body', slot: 'right', axis: ['axis.dive', 'axis.flare'],
      keys: { left: ['KeyA', 'ArrowLeft'], right: ['KeyD', 'ArrowRight'], up: ['KeyW', 'ArrowUp'], downKey: ['KeyS', 'ArrowDown'] } },
    ...(free ? [
      { id: 'armWing', widget: 'vslider', label: 'control.armWing', slot: 'left', neutral: 0.85, keys: { inc: ['KeyE'], dec: ['KeyQ'] } },
      { id: 'legWing', widget: 'vslider', label: 'control.legWing', slot: 'left', neutral: 0.85, keys: { inc: ['KeyC'], dec: ['KeyZ'] } },
      { id: 'hips', widget: 'hslider', label: 'control.hips', slot: 'bottom', min: -1, max: 1, neutral: 0, spring: true, keys: { inc: ['KeyX'], dec: ['KeyV'] } },
    ] satisfies ControlDef[] : []),
  ];
}
