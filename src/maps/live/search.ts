import { askJson } from './net';

/** A place somebody looked for, in UTM zone 33. */
export interface Found { name: string; /** What sort of place, and where. */ about: string; e: number; n: number }

const ADDRESS = 'https://ws.geonorge.no/adresser/v1/sok?utkoordsys=25833', NAMES = 'https://ws.geonorge.no/stedsnavn/v1/navn?utkoordsys=25833';
interface Address { adressetekst: string; poststed: string; postnummer: string; kommunenavn: string; representasjonspunkt: { lat: number; lon: number } }
interface Name { 'skrivemåte': string; navneobjekttype: string; kommuner?: { kommunenavn: string }[]; fylker?: { fylkesnavn: string }[]; representasjonspunkt: { 'øst': number; nord: number } }

const proper = (s: string): string => s.toLocaleLowerCase('no').replace(/(^|[\s-])(\p{L})/gu, (_, a: string, b: string) => a + b.toLocaleUpperCase('no')).replace(/ I /g, ' i ');
const middle = (v: number[]): number => v.sort((a, b) => a - b)[v.length >> 1]!;
/** What most people mean when a name stands for several things. */
const RANK = ['By', 'Tettsted', 'Tettbebyggelse', 'Bygdelag (bygd)', 'Kommune', 'Fjell', 'Topp (fjelltopp/tind)', 'Øy i sjø', 'Grend', 'Tettsteddel', 'Bydel', 'Fjord', 'Innsjø', 'Vann', 'Dal', 'Flyplass', 'Isbre', 'Fjellområde'];
const rank = (t: string): number => { const i = RANK.indexOf(t); return i < 0 ? RANK.length : i; };

/** Looks a place up: four figures are a postcode, anything with a number an address, the rest the name of a place. The best comes first. */
export async function search(text: string): Promise<Found[]> {
  const q = text.trim();
  if (/^\d{4}$/.test(q)) {
    const { adresser: a } = await askJson<{ adresser: Address[] }>('places', `${ADDRESS}&postnummer=${q}&treffPerSide=200`, { keep: true, type: 'json', tries: 1, timeout: 8000 });
    // The middle of the addresses, which is where the people are.
    return a.length ? [{ name: `${q} ${proper(a[0]!.poststed)}`, about: proper(a[0]!.kommunenavn), e: middle(a.map((o) => o.representasjonspunkt.lon)), n: middle(a.map((o) => o.representasjonspunkt.lat)) }] : [];
  }
  if (q.length < 2 || /^\d+$/.test(q)) return [];
  const s = encodeURIComponent(q), wants = /\d/.test(q);
  const [names, addresses] = await Promise.all([
    wants ? [] : askJson<{ navn?: Name[] }>('places', `${NAMES}&sok=${s}*&treffPerSide=60`, { keep: true, type: 'json', tries: 1, timeout: 8000 }).then((d) => d.navn ?? []),
    wants ? askJson<{ adresser: Address[] }>('places', `${ADDRESS}&sok=${s}&treffPerSide=8`, { type: 'json', tries: 1, timeout: 8000 }).then((d) => d.adresser) : [],
  ]);
  const seen = new Set<string>(), low = q.toLocaleLowerCase('no');
  const found = names.filter((o) => o.representasjonspunkt).map((o) => ({ o, exact: o['skrivemåte'].toLocaleLowerCase('no') === low ? 0 : 1 })).sort((a, b) => a.exact - b.exact || rank(a.o.navneobjekttype) - rank(b.o.navneobjekttype) || a.o['skrivemåte'].length - b.o['skrivemåte'].length)
    .map(({ o }): Found => ({ name: o['skrivemåte'], about: [o.navneobjekttype.replace(/ \(.*/, ''), o.kommuner?.[0]?.kommunenavn].filter(Boolean).join(', '), e: o.representasjonspunkt['øst'], n: o.representasjonspunkt.nord }));
  return [...found, ...addresses.map((o): Found => ({ name: o.adressetekst, about: `${o.postnummer} ${proper(o.poststed)}`, e: o.representasjonspunkt.lon, n: o.representasjonspunkt.lat }))].filter((f) => { const k = `${f.name}|${f.about}`; return seen.has(k) ? false : (seen.add(k), true); }).slice(0, 12);
}
