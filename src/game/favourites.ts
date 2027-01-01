import { storage } from '@/core/storage';
import { t } from '@/i18n';
import { NORWAY, places } from '@/maps';

/** A place the player wants to find again, in UTM zone 33. Those that come with the game name a map with take-offs of its own. */
export interface Favourite { name: string; e: number; n: number; place?: string }

const key = (f: Favourite): string => f.place ?? `${Math.round(f.e / 100)},${Math.round(f.n / 100)}`;

/** The player's own list of places; it begins with those that are mapped by hand. */
export class Favourites {
  private constructor(private items: Favourite[]) {}
  static async load(): Promise<Favourites> {
    const held = await storage.load<Favourite[] | null>('favourites', null);
    return new Favourites((held ?? places.list.filter((p) => p.id !== NORWAY && p.survey.sites.length).map((p) => { const s = p.survey.sites[0]!; return { name: '', e: p.survey.e + s.e, n: p.survey.n + s.n, place: p.id }; })).filter((f) => !f.place || places.has(f.place)));
  }
  get list(): readonly Favourite[] { return this.items; }
  name(f: Favourite): string { return f.place ? t(`place.${f.place}`) : f.name; }
  has(f: Favourite): boolean { return this.items.some((o) => key(o) === key(f)); }
  toggle(f: Favourite): void {
    this.items = this.has(f) ? this.items.filter((o) => key(o) !== key(f)) : [f, ...this.items];
    void storage.save('favourites', this.items);
  }
}
