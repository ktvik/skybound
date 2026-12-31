/**
 * Turns the result of `import.meta.glob` into an ordered, indexed catalogue.
 * Dropping a new module in the right folder is all it takes to register it.
 */
export interface Registered {
  readonly id: string;
  /** Lower comes first in menus. */
  readonly order: number;
}

export interface Registry<T extends Registered> {
  readonly list: readonly T[];
  get(id: string): T;
  has(id: string): boolean;
}

export const createRegistry = <T extends Registered>(kind: string, modules: Record<string, { default: T }>): Registry<T> => registryOf(kind, Object.values(modules).map((m) => m.default));

/** The same from a plain list. */
export function registryOf<T extends Registered>(kind: string, items: readonly T[]): Registry<T> {
  const list = [...items].sort((a, b) => a.order - b.order);
  const map = new Map<string, T>();
  for (const item of list) {
    if (map.has(item.id)) throw new Error(`Duplicate ${kind} id "${item.id}"`);
    map.set(item.id, item);
  }
  return {
    list,
    has: (id) => map.has(id),
    get(id) {
      const found = map.get(id);
      if (!found) throw new Error(`Unknown ${kind} "${id}"`);
      return found;
    },
  };
}
