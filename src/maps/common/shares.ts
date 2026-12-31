import type { PackHeader } from './pack';
import type { PlaceMap } from './map';

/** Where things in the lists of a pack stand, in its tenths of a metre: what a list is sorted into squares by. */
const SPOT = {
  buildings: (b) => [b[0], b[1]], park: (s) => [s[0], s[1]], graves: (s) => [s[0], s[1]], lamps: (s) => [s[0], s[1]], fences: (f) => [f[1][0]!, f[2][0]!], moor: (m) => [m[0], m[1]], pitches: (p) => [p[0], p[1]], tanks: (t) => [t[0], t[1]],
  turbines: (t) => [t[0], t[1]], mirrors: (m) => [m[0], m[1]], pois: (p) => [p[1], p[2]], piers: (p) => [p.p[0]!, p.p[1]!], quays: (q) => [q[0]![0], q[0]![1]], pistes: (p) => [p.p[0][0]!, p.p[1][0]!],
  ropes: (r) => [r.p[0]![0], r.p[0]![1]], power: (p) => [p[0][0]!, p[1][0]!],
} satisfies { [K in keyof PackHeader]?: (item: NonNullable<PackHeader[K]> extends readonly (infer T)[] ? T : never) => [number, number] };

export type ListKey = keyof typeof SPOT;
export type Lists = { [K in ListKey]?: NonNullable<PackHeader[K]> };
/** What stands in a square, or in a part of one. */
export type Share = Lists & { landmarks?: PlaceMap['module']['landmarks'] };
const KEYS = Object.keys(SPOT) as ListKey[];
const spot = (k: ListKey, item: unknown): [number, number] => (SPOT[k] as (i: unknown) => [number, number])(item);

/** Power lines run right across the map, so they are cut where they leave a square. */
function cutLines(lines: PackHeader['power'], square: (e: number, n: number) => number): PackHeader['power'] {
  return lines.flatMap(([e, n]) => {
    const out: PackHeader['power'] = [];
    for (let i = 0, from = 0; i < e.length - 1; i++) {
      const last = i === e.length - 2;
      if (!last && square(e[i + 1]! / 10, n[i + 1]! / 10) === square(e[from]! / 10, n[from]! / 10)) continue;
      out.push([e.slice(from, i + 2), n.slice(from, i + 2)]);
      from = i + 1;
    }
    return out;
  });
}

/** Sorts the lists of a pack by the squares of the map. */
export function share(map: PlaceMap, lists: Lists, out = new Map<number, Lists>()): Map<number, Lists> {
  for (const k of KEYS) {
    const list = k === 'power' && lists.power ? cutLines(lists.power, (e, n) => map.square(e, n)) : lists[k];
    for (const item of list ?? []) {
      const [e, n] = spot(k, item), s = map.square(e / 10, n / 10);
      let own = out.get(s);
      if (!own) out.set(s, (own = {}));
      ((own as Record<ListKey, unknown[]>)[k] ??= []).push(item);
    }
  }
  return out;
}

/** Cuts a list into neighbourhoods of at most `most` things. */
export function neighbourhoods(k: ListKey, list: readonly unknown[], most: number): unknown[][] {
  if (list.length <= most) return [[...list]];
  const p = list.map((i) => spot(k, i)), e = p.map((q) => q[0]), n = p.map((q) => q[1]), wide = (a: number[]): number => a.reduce((x, y) => Math.max(x, y)) - a.reduce((x, y) => Math.min(x, y));
  const by = wide(e) > wide(n) ? e : n, order = list.map((_, i) => i).sort((a, b) => by[a]! - by[b]!), half = list.length >> 1;
  return [order.slice(0, half), order.slice(half)].flatMap((o) => neighbourhoods(k, o.map((i) => list[i]), most));
}

const EMPTY: Record<ListKey, []> = Object.fromEntries(KEYS.map((k) => [k, []])) as unknown as Record<ListKey, []>;

/** The same map, but with only some of what stands on it. */
export function only(map: PlaceMap, { landmarks = [], ...lists }: Share): PlaceMap {
  const { header, module } = map;
  return Object.create(map, { header: { value: { ...header, ...EMPTY, ...lists } }, module: { value: { ...module, landmarks } } }) as PlaceMap;
}
