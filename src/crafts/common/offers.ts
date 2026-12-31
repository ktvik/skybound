import type { ControlDef } from '@/controls/types';

/** A control a craft can have, and when. */
export interface Offer {
  def: ControlDef;
  /** Only there when flown without help. */
  advanced: boolean;
  /** Numbers of the layouts that have it; two controls share a moment when they share a number. */
  layouts: ReadonlySet<number>;
}

/** Everything a craft can have, each control once. Every phase is a layout, once with help and once without. */
export function offers(...phases: ((free: boolean) => readonly ControlDef[])[]): Offer[] {
  const all = new Map<string, Offer & { layouts: Set<number> }>();
  for (const free of [false, true]) phases.forEach((phase, i) => {
    for (const def of phase(free)) {
      if (!all.has(def.id)) all.set(def.id, { def, advanced: free, layouts: new Set() });
      all.get(def.id)!.layouts.add(i * 2 + (free ? 1 : 0));
    }
  });
  return [...all.values()];
}
