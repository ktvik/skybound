import { hash2 } from '@/core/random';
import type { PackHeader, PackedLine } from '../common/pack';
import { askJson, askText } from './net';

/** A height at a point, m, or NaN where it is not known. */
export type Height = (e: number, n: number) => number;
export type Box = readonly [west: number, south: number, east: number, north: number];
type P3 = [e: number, n: number, y: number, bed: number];

const dm = (v: number): number => Math.round(v * 10);
const packed = (p: readonly P3[], e0: number, n0: number): PackedLine => [p.map((q) => dm(q[0] - e0)), p.map((q) => dm(q[1] - n0)), p.map((q) => dm(q[2])), p.map((q) => q[3])];

/** The parts of a line inside a box, cut at its edge. */
export function crop<T extends readonly number[]>(p: readonly T[], box: Box): T[][] {
  const inside = (q: T): boolean => q[0]! >= box[0] && q[0]! <= box[2] && q[1]! >= box[1] && q[1]! <= box[3], out: T[][] = [];
  let run: T[] = [];
  const edge = (a: T, b: T): T => {
    // `a` inside, `b` outside.
    let t = 1;
    for (const i of [0, 1] as const) { const d = b[i]! - a[i]!; if (b[i]! < box[i]) t = Math.min(t, (box[i] - a[i]!) / d); if (b[i]! > box[i + 2]!) t = Math.min(t, (box[i + 2]! - a[i]!) / d); }
    return a.map((v, i) => (i === 3 ? v : v + (b[i]! - v) * t)) as unknown as T;
  };
  for (let i = 0; i < p.length; i++) {
    const q = p[i]!, here = inside(q);
    if (here) { if (!run.length && i) run.push(edge(q, p[i - 1]!)); run.push(q); } else if (run.length) { run.push(edge(run[run.length - 1]!, q)); out.push(run); run = []; }
  }
  if (run.length) out.push(run);
  return out.filter((r) => r.length > 1);
}

const length = (p: readonly (readonly number[])[]): number => { let s = 0; for (let i = 1; i < p.length; i++) s += Math.hypot(p[i]![0]! - p[i - 1]![0]!, p[i]![1]! - p[i - 1]![1]!); return s; };

/** Joins pieces end to end, straight on where several meet. */
export function chain(parts: readonly P3[][]): P3[][] {
  const ends = new Map<string, [number, 0 | 1][]>(), key = (q: P3): string => `${Math.round(q[0] / 1.5)},${Math.round(q[1] / 1.5)}`, tip = (i: number, end: 0 | 1): P3 => parts[i]![end ? parts[i]!.length - 1 : 0]!, out: P3[][] = [], used = new Set<number>();
  parts.forEach((_, i) => { for (const e of [0, 1] as const) { const k = key(tip(i, e)); (ends.get(k) ?? ends.set(k, []).get(k)!).push([i, e]); } });
  /** Direction out of a piece at one end. */
  const away = (i: number, end: 0 | 1): [number, number] => { const p = parts[i]!, a = tip(i, end), b = p[end ? p.length - 2 : 1]!, l = Math.hypot(a[0] - b[0], a[1] - b[1]) || 1; return [(a[0] - b[0]) / l, (a[1] - b[1]) / l]; };
  const grow = (i: number, end: 0 | 1): [number, 0 | 1][] => {
    const run: [number, 0 | 1][] = [];
    for (;;) {
      const d = away(i, end);
      let best = 0.3, to: [number, 0 | 1] | null = null;
      for (const c of ends.get(key(tip(i, end)))!) { if (used.has(c[0])) continue; const q = away(...c), s = -(d[0] * q[0] + d[1] * q[1]); if (s > best) { best = s; to = c; } }
      if (!to) return run;
      used.add(to[0]); run.push(to);
      i = to[0]; end = to[1] ? 0 : 1;
    }
  };
  for (const i of parts.map((_, k) => k).sort((a, b) => parts[b]!.length - parts[a]!.length || a - b)) {
    if (used.has(i)) continue;
    used.add(i);
    const on = grow(i, 1), back = grow(i, 0), line: P3[] = [], add = (k: number, turned: boolean): void => {
      const p = turned ? [...parts[k]!].reverse() : parts[k]!;
      // Where a bridge or tunnel meets the road the point belongs to the ground.
      if (line.length && p[0]![3] > line[line.length - 1]![3]) line[line.length - 1]![3] = p[0]![3];
      line.push(...p.slice(line.length ? 1 : 0).map((q) => [...q] as P3));
    };
    for (const [k, e] of back.reverse()) add(k, e === 0);
    add(i, false);
    for (const [k, e] of on) add(k, e === 1);
    out.push(line);
  }
  return out;
}

/** Evens out the heights along a line over about `reach` metres each way. */
function even(p: P3[], reach: number): void {
  const at = [0], y = p.map((q) => q[2]);
  for (let i = 1; i < p.length; i++) at.push(at[i - 1]! + Math.hypot(p[i]![0] - p[i - 1]![0], p[i]![1] - p[i - 1]![1]));
  for (let i = 1, a = 0; i < p.length - 1; i++) {
    while (at[i]! - at[a]! > reach * 2) a++;
    let s = 0, w = 0;
    for (let k = a; k < p.length && at[k]! - at[i]! <= reach * 2; k++) { const g = Math.exp(-(((at[k]! - at[i]!) / reach) ** 2) / 2) * ((at[Math.min(k + 1, p.length - 1)]! - at[Math.max(0, k - 1)]!) / 2 + 0.01); s += y[k]! * g; w += g; }
    p[i]![2] = s / w;
  }
}

/** Drops points that say nothing; keeps changes between ground, bridge and tunnel. */
function thin(p: P3[], tol: number, longest = 60): P3[] {
  const keep = new Set([0, p.length - 1]);
  for (let i = 1; i < p.length; i++) if (p[i]![3] !== p[i - 1]![3]) keep.add(i);
  const cuts = [...keep].sort((a, b) => a - b), stack = cuts.slice(1).map((b, i): [number, number] => [cuts[i]!, b]);
  while (stack.length) {
    const [i, j] = stack.pop()!;
    if (j - i < 2) continue;
    const a = p[i]!, b = p[j]!, d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]] as const, ll = d[0] ** 2 + d[1] ** 2 + d[2] ** 2 || 1;
    let worst = -1, at = 0;
    for (let k = i + 1; k < j; k++) { const q = p[k]!, t = Math.max(0, Math.min(1, ((q[0] - a[0]) * d[0] + (q[1] - a[1]) * d[1] + (q[2] - a[2]) * d[2]) / ll)), m = Math.hypot(q[0] - a[0] - t * d[0], q[1] - a[1] - t * d[1], (q[2] - a[2] - t * d[2]) * 0.7); if (m > worst) { worst = m; at = k; } }
    if (worst <= tol && ll <= longest * longest) continue;
    if (worst <= tol) at = (i + j) >> 1;
    keep.add(at); stack.push([i, at], [at, j]);
  }
  return [...keep].sort((a, b) => a - b).map((i) => p[i]!);
}

// ---------------------------------------------------------------- roads

export interface Link { typeVeg_sosi: string; 'detaljnivå': string; geometri: { wkt: string; medium?: string }; vegsystemreferanse?: { vegsystem?: { vegkategori?: string; fase?: string; nummer?: number } } }
interface Page { objekter: Link[]; metadata: { neste?: { start?: string } } }
const ROADS = 'https://nvdbapiles.atlas.vegvesen.no/vegnett/api/v4/veglenkesekvenser/segmentert';
/** Width of the carriageway, m, speed limit, and vehicles a day, by class. */
const CLASS: Record<string, [number, number, number]> = { E: [6.6, 80, 6500], R: [6.4, 80, 3800], F: [5.8, 70, 1100], K: [4.8, 40, 350], P: [3.2, 30, 40], S: [3, 30, 0] };

/** All links of roads for cars in a box, from the Norwegian road authority. */
export async function fetchRoads(box: Box): Promise<Link[]> {
  const links: Link[] = [];
  for (let start = '', page = 0; page < 6; page++) {
    const d = await askJson<Page>('roads', `${ROADS}?kartutsnitt=${box.join()}&srid=5973&antall=1000&detaljniva=VT,VTKB&trafikantgruppe=K${start && `&start=${encodeURIComponent(start)}`}`, { headers: { 'X-Client': 'skybound' }, keep: true, type: 'json' }), next = d.metadata.neste?.start;
    links.push(...d.objekter);
    if (d.objekter.length < 1000 || !next || next === start) break;
    start = next;
  }
  return links;
}

/** Joins them into roads, with their own measured heights. Positions count from `e0`, `n0`. */
export function roadsOf(links: readonly Link[], box: Box, e0: number, n0: number, ground: Height): PackHeader['routes'] {
  const groups = new Map<string, { c: string; one: boolean; ring: boolean; parts: P3[][] }>();
  for (const l of links) {
    const v = l.vegsystemreferanse?.vegsystem ?? {}, c = v.vegkategori && CLASS[v.vegkategori] ? v.vegkategori : 'P';
    if (!['enkelBilveg', 'kanalisertVeg', 'rundkjøring', 'rampe'].includes(l.typeVeg_sosi) || (v.fase ?? 'V') !== 'V') continue;
    const bed = { U: -1, L: 0 }[l.geometri.medium ?? ''] ?? 1, ring = l.typeVeg_sosi === 'rundkjøring', one = l.typeVeg_sosi === 'kanalisertVeg';
    const p = (/\(([^()]*)\)/.exec(l.geometri.wkt)?.[1] ?? '').split(',').map((t): P3 => { const [e, n, y] = t.trim().split(/\s+/).map(Number) as [number, number, number?]; return [e, n, y ?? NaN, bed]; }).filter((q) => q[0] === q[0] && q[1] === q[1]);
    const key = `${c}${'ERF'.includes(c) ? v.nummer ?? '' : ''}${one}${ring}`;
    for (const q of crop(p, box)) (groups.get(key) ?? groups.set(key, { c, one, ring, parts: [] }).get(key)!).parts.push(q);
  }
  const out: PackHeader['routes'] = [];
  for (const { c, one, parts } of groups.values()) for (const raw of chain(parts)) {
    if (length(raw) < (c === 'P' || c === 'S' ? 40 : 12)) continue;
    for (const q of raw) { const g = ground(q[0], q[1]); if (q[3] === 1 && g === g && !(Math.abs(q[2] - g) <= 2.5)) q[2] = g; }
    // A bridge whose height is not told goes straight from end to end.
    for (let i = 0; i < raw.length; i++) if (!(raw[i]![2] > -10)) { let a = i - 1, b = i + 1; while (b < raw.length && !(raw[b]![2] > -10)) b++; const u = raw[a]?.[2], v = raw[b]?.[2]; raw[i]![2] = u === undefined ? v ?? 1 : v === undefined ? u : u + ((v - u) * (i - a)) / (b - a); }
    even(raw, 10);
    const p = thin(raw, c === 'P' || c === 'S' ? 0.5 : 0.3), [wide, v, q] = CLASS[c]!, track = (c === 'P' || c === 'S') && length(p) > 180;
    if (p.length < 2) continue;
    const a = p[0]!, b = p[p.length - 1]!;
    out.push({ id: hash2(Math.round(a[0] * 7 + b[0]), Math.round(a[1] * 7 + b[1]), p.length), k: track ? 'track' : 'road', c, w: one ? Math.min(wide, 4.2) : wide, v, q: one ? q / 2 : q, one, p: packed(p, e0, n0) });
  }
  return out;
}

// ---------------------------------------------------------------- streams

export type Stream = { geometry: { type: string; coordinates: [number, number][] | [number, number][][] } | null; properties: { objectid: number; elveordenstrahler?: number | null } };
const STREAMS = 'https://kart.nve.no/enterprise/rest/services/Elvenett1/MapServer/2/query';
/** Half the width of a stream, m, by how many others have run into it. */
const WIDTH = [0.5, 0.5, 0.8, 1.2, 1.8, 2.6, 3.4, 4];

/** Streams in a box, from the water authority. */
export async function fetchStreams(box: Box): Promise<Stream[]> {
  const out: Stream[] = [];
  for (let from = 0; from < 6000; from += 2000) {
    const { features } = await askJson<{ features?: Stream[] }>('rivers', `${STREAMS}?where=1%3D1&geometry=${box.join()}&geometryType=esriGeometryEnvelope&inSR=25833&outSR=25833&spatialRel=esriSpatialRelIntersects&outFields=objectid,elveordenstrahler&returnGeometry=true&geometryPrecision=1&resultOffset=${from}&f=geojson`, { keep: true, type: 'json' });
    if (!features) throw new Error('No streams in the answer');
    out.push(...features);
    if (features.length < 2000) break;
  }
  return out;
}

/** Lays them along the ground, always downhill. Where one runs through a lake or a river with banks of its own it is left out. */
export function streamsOf(streams: readonly Stream[], box: Box, e0: number, n0: number, ground: Height, wet: (e: number, n: number) => boolean): PackHeader['rivers'] {
  const out: PackHeader['rivers'] = [];
  for (const { geometry: g, properties: { objectid, elveordenstrahler } } of streams) {
    if (!g) continue;
    const w = WIDTH[Math.min(7, elveordenstrahler ?? 1)]!;
    for (const line of (g.type === 'MultiLineString' ? g.coordinates : [g.coordinates]) as [number, number][][]) for (const part of crop(line, box)) for (const dry of ashore(round(part), wet)) {
      const p = dry.map(([e, n]): P3 => [e, n, ground(e, n), 1]).filter((q) => q[2] === q[2]);
      if (p.length < 2 || length(p) < 15) continue;
      if (p[0]![2] < p[p.length - 1]![2]) p.reverse();
      let y = Infinity;
      for (const q of p) q[2] = y = Math.min(y, q[2] - 0.3);
      const [e, n, h] = packed(thin(p, 0.35, 48), e0, n0);
      out.push({ id: hash2(objectid, e[0]!, n[0]!), w, p: [e, n, h] });
    }
  }
  return out;
}

/** Cuts the corners of a line that is drawn with few points. */
function round(p: readonly (readonly [number, number])[]): [number, number][] {
  const out: [number, number][] = [[...p[0]!]];
  for (let i = 0; i + 1 < p.length; i++) { const a = p[i]!, b = p[i + 1]!, at = (t: number): [number, number] => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; if (i) out.push(at(0.25)); if (i + 2 < p.length) out.push(at(0.75)); }
  out.push([...p[p.length - 1]!]);
  return out;
}

/** Parts of a line on dry land, with a point at least every 12 m. */
function ashore(line: readonly (readonly [number, number])[], wet: (e: number, n: number) => boolean): [number, number][][] {
  const out: [number, number][][] = [];
  let run: [number, number][] = [];
  const put = (e: number, n: number): void => { if (wet(e, n)) { if (run.length > 1) { run.push([e, n]); out.push(run); } run = []; } else run.push([e, n]); };
  line.forEach((b, i) => {
    const a = line[i - 1];
    if (!a) { put(...b); return; }
    const k = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 12));
    for (let q = 1; q <= k; q++) put(a[0] + ((b[0] - a[0]) * q) / k, a[1] + ((b[1] - a[1]) * q) / k);
  });
  if (run.length > 1) out.push(run);
  return out;
}

// ---------------------------------------------------------------- railways

const RAIL = 'https://wfs.geonorge.no/skwms1/wfs.banenettverk?service=WFS&version=2.0.0&request=GetFeature&srsName=urn:ogc:def:crs:EPSG::25833', POINTS = 'https://ws.geonorge.no/hoydedata/v1/punkt?koordsys=25833&geojson=false&punkter=';
/** Railways come in pieces this large, which lie the same whatever one looks at, and with so many questions for heights at most, of fifty points each. */
const PIECE = 30720, QUESTIONS = 20;

/** Railways in a box as the railway's own map has them, as high as the ground is measured there. */
export async function fetchRail(box: Box, e0: number, n0: number, known: readonly { box: Box; p: Float64Array; m: number }[]): Promise<{ rail: PackHeader['rail']; stations: PackHeader['stations']; coarse: boolean }> {
  const pieces: Box[] = [];
  for (let s = Math.floor(box[1] / PIECE) * PIECE; s < box[3]; s += PIECE) for (let w = Math.floor(box[0] / PIECE) * PIECE; w < box[2]; w += PIECE) pieces.push([w, s, w + PIECE, s + PIECE]);
  // Only where the coarse map tells that there is one.
  const all = await Promise.all(pieces.filter((p) => known.some(({ box: b }) => b[0] < p[2] && b[2] > p[0] && b[1] < p[3] && b[3] > p[1])).map((p) => fetchPiece(p, known))), rail = chain(all.flatMap((a) => a.lines).flatMap((p) => crop(p, box))).filter((p) => p.length > 3).map((p) => {
    even(p, 70);
    for (const q of p) q[2] += 0.35;
    return { name: '', live: length(p) > 2500, p: packed(p, e0, n0) };
  });
  return { rail, coarse: all.some((a) => a.coarse), stations: all.flatMap((a) => a.stations).filter(([, e, n]) => e > box[0] && n > box[1] && e < box[2] && n < box[3]).map(([name, e, n]) => [name, 'S', dm(e - e0), dm(n - n0)]) };
}

/** Held for the next country grown near by. */
const held = new Map<string, Promise<Piece>>();
interface Piece { /** From the coarse map, for want of better. */ coarse: boolean; lines: P3[][]; stations: [string, number, number][] }
function fetchPiece(box: Box, known: Parameters<typeof fetchRail>[3]): Promise<Piece> {
  const key = box.join();
  let p = held.get(key);
  if (!p) { held.set(key, (p = railIn(box, known))); p.then((q) => { if (q.coarse) held.delete(key); }, () => held.delete(key)); if (held.size > 16) held.delete(held.keys().next().value!); }
  return p;
}
async function railIn(box: Box, known: Parameters<typeof fetchRail>[3]): Promise<Piece> {
  const at = `&bbox=${box.join()},urn:ogc:def:crs:EPSG::25833`, parts: P3[][] = [];
  const [links, stops] = await Promise.all(['app:Banelenke', 'app:Stasjonsnode'].map((n) => askText('rail', `${RAIL}&typeNames=${n}${at}`, { keep: true, type: 'xml', tries: 1, timeout: 5000, check: (b) => { if (!/<\/(?:\w+:)?FeatureCollection>\s*$/.test(new TextDecoder().decode(b.slice(-400)))) throw new Error('not railways'); } }))).catch(() => [null, '']) as [string | null, string];
  if (links === null) for (const r of known) parts.push(...crop(Array.from({ length: r.p.length / 2 }, (_, i): P3 => [r.p[i * 2]!, r.p[i * 2 + 1]!, NaN, r.m === 0 ? 1 : r.m < 0 ? -1 : 0]), box));
  else for (const m of links.split('<app:Banelenke ').slice(1)) {
    const v = (/<gml:posList[^>]*>([^<]+)/.exec(m)?.[1] ?? '').trim().split(/\s+/).map(Number), medium = /<app:medium>([^<]*)/.exec(m)?.[1]?.trim() ?? '', bed = { U: -1, L: 0 }[medium] ?? 1, p: P3[] = [];
    for (let i = 0; i + 1 < v.length; i += 2) p.push([v[i]!, v[i + 1]!, NaN, bed]);
    parts.push(...crop(p, box));
  }
  const lines = chain(parts).filter((p) => length(p) > 60), all = lines.reduce((s, p) => s + length(p), 0), step = Math.max(50, all / (QUESTIONS * 48)), asked: P3[] = [];
  const spread = lines.map((p) => {
    const out: P3[] = [p[0]!];
    for (let i = 1; i < p.length; i++) { const a = p[i - 1]!, b = p[i]!, l = Math.hypot(b[0] - a[0], b[1] - a[1]), k = Math.max(1, Math.round(l / 24)); for (let q = 1; q <= k; q++) out.push([a[0] + ((b[0] - a[0]) * q) / k, a[1] + ((b[1] - a[1]) * q) / k, NaN, q === k ? b[3] : Math.min(a[3], b[3])]); }
    let since = Infinity;
    out.forEach((q, i) => { since += i ? Math.hypot(q[0] - out[i - 1]![0], q[1] - out[i - 1]![1]) : 0; if (q[3] === 1 && (since >= step || i === out.length - 1)) { asked.push(q); since = 0; } });
    return out;
  });
  const packs = Array.from({ length: Math.ceil(asked.length / 50) }, (_, i) => asked.slice(i * 50, i * 50 + 50));
  await Promise.all(packs.map(async (p) => {
    const d = await askJson<{ punkter: { z: number | null }[] }>('heights', POINTS + encodeURIComponent(JSON.stringify(p.map((q) => [Math.round(q[0] * 10) / 10, Math.round(q[1] * 10) / 10]))), { keep: true, type: 'json' });
    d.punkter.forEach((q, i) => { if (q.z !== null && p[i]) p[i]![2] = q.z; });
  }));
  const done = spread.filter((p) => p.some((q) => q[2] === q[2]));
  for (const p of done) for (let i = 0; i < p.length; i++) if (p[i]![2] !== p[i]![2]) { const a = i - 1; let b = i + 1; while (b < p.length && p[b]![2] !== p[b]![2]) b++; const u = p[a]?.[2], v = p[b]?.[2]; p[i]![2] = u === undefined ? v! : v === undefined ? u : u + ((v - u) * (i - a)) / (b - a); }
  const stations = stops.split('<app:Stasjonsnode ').slice(1).flatMap((m): Piece['stations'] => {
    const p = /<gml:pos>([-\d.]+) ([-\d.]+)/.exec(m), name = /<app:stasjonsnavn>([^<]+)/.exec(m)?.[1], e = Number(p?.[1]), n = Number(p?.[2]);
    return p && name && /<app:baneform\u00e5l>P/.test(m) && e >= box[0] && n >= box[1] && e < box[2] && n < box[3] ? [[name, e, n]] : [];
  });
  return { coarse: links === null, lines: done, stations };
}
