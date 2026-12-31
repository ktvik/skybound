/** Declarative settings shown in the menu. Crafts and launches both use these. */
export type OptionDef =
  | { id: string; type: 'choice'; label: string; choices: readonly { value: string; label: string }[]; default: string }
  | { id: string; type: 'range'; label: string; min: number; max: number; step: number; unit: string; default: number; /** Shapes made-up ground; means nothing at a real place. */ ground?: boolean };

export type OptionValues = Record<string, string | number>;

/** Merge saved values with defaults, dropping anything invalid. */
export function resolveOptions(defs: readonly OptionDef[], saved: OptionValues | undefined): OptionValues {
  const out: OptionValues = {};
  for (const d of defs) {
    const v = saved?.[d.id];
    if (d.type === 'choice') out[d.id] = d.choices.some((c) => c.value === v) ? v! : d.default;
    else out[d.id] = typeof v === 'number' && v >= d.min && v <= d.max ? v : d.default;
  }
  return out;
}
