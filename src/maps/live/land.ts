import { clamp } from '@/core/math';
import type { PackedBuilding, PackHeader, Plane } from '../common/pack';
import { dig } from './bed';
import { readHeights, readRows } from './formats';
import { nearest } from './grids';
import { CABIN, DWELLING, housesOf, PUBLIC } from './houses';
import { fetchRoads, fetchStreams, roadsOf, streamsOf, type Box, type Height } from './lines';
import { ask, type SourceId } from './net';

/** Side of a square of the map and squares along the side of a group, as in `common/country.ts`. */
export const SIDE = 3840, GROUP = 4;
/** Cells round a square that it shares with the next. */
const APRON = 3;
/** Cells more that are looked at when the beds are dug, so that a river comes out the same from both sides of a border. */
const MARGIN = 13;

/** The middle of a grid without the cells along its edge that were only there to look at. */
function middle<T extends Float32Array | Uint8Array>(a: T, n: number): T {
  const m = n - 2 * MARGIN, out = new (a.constructor as new (n: number) => T)(m * m);
  for (let y = 0; y < m; y++) out.set(a.subarray((y + MARGIN) * n + MARGIN, (y + MARGIN) * n + MARGIN + m), y * m);
  return out;
}
/** Sides of the cells, m: of whole groups of squares, out to the horizon, and of the squares one is close to. */
const ROUGH = 24, FINE = 6;
/** Kinds of land as the packs number them. */
const OPEN = 0, FARM = 1, GARDEN = 2, BOG = 3, ICE = 5, LAWN = 6, CITY = 7, PAVED = 8, WOOD = 128;

/** The coarse map of Norway, for what the service has nothing on: heights, its west and north edge, cell and cells along it. */
export interface Seed { h: Float32Array; west: number; north: number; cell: number; n: number }
/** One square. What is null could not be had. Positions in lines and houses count from the point that was given. */
export interface Square {
  planes: Record<'ground' | 'level' | 'land' | 'cover' | 'tall', Plane | null>;
  routes: PackHeader['routes'] | null; rivers: PackHeader['rivers'] | null; buildings: PackedBuilding[] | null;
}

const wcs = (kind: 'dtm' | 'dom', b: Box, px: number): string => `https://wcs.geonorge.no/skwms1/wcs.hoyde-${kind}-nhm-25833?service=WCS&version=1.0.0&request=GetCoverage&crs=EPSG:25833&format=GeoTIFF&coverage=${kind === 'dtm' ? 'nhm_dtm_topo_25833' : 'nhm_dom_25833'}&bbox=${b.join()}&width=${px}&height=${px}`;
const wms = (layer: string, b: Box, px: number): string => `https://wms.geonorge.no/skwms1/wms.topo?service=WMS&version=1.3.0&request=GetMap&crs=EPSG:25833&format=image/png&styles=&transparent=true&layers=${layer}&bbox=${b.join()}&width=${px}&height=${px}`;

/** The first bytes of each, and the end that a cut picture lacks. */
const isTiff = (b: ArrayBuffer): void => { if (b.byteLength < 64 || ![0x4949, 0x4d4d].includes(new DataView(b).getUint16(0))) throw new Error('not heights'); };
const isPng = (b: ArrayBuffer): void => { const v = new DataView(b); if (b.byteLength < 45 || v.getUint32(0) !== 0x89504e47 || v.getUint32(b.byteLength - 8) !== 0x49454e44) throw new Error('not a whole picture'); };

const heights = async (kind: 'dtm' | 'dom', b: Box, px: number): Promise<Float32Array> => {
  const { w, h, data } = readHeights(await ask('heights', wcs(kind, b, px), { keep: true, type: 'tiff', check: isTiff }));
  if (w !== px || h !== px) throw new Error('Another size than asked for');
  return data;
};

/** Colours of the 1:50 000 map. The white of glaciers also lies between the blue stripes of bogs. */
const COLOURS: readonly (readonly [number, number, number, number])[] = [[210, 230, 124, WOOD], [254, 254, 230, OPEN], [254, 247, 163, FARM], [250, 217, 188, GARDEN], [247, 190, 140, CITY], [155, 185, 60, LAWN], [215, 215, 215, PAVED], [159, 212, 243, BOG], [215, 237, 249, BOG], [254, 254, 254, ICE]];

async function landOf(b: Box, px: number): Promise<Uint8Array> {
  const out = new Uint8Array(px * px), body = await ask('map', wms('N50Arealdekkeflate', b, px), { keep: true, type: 'image', check: isPng });
  await readRows(body, (y, c) => {
    for (let x = 0, o = 0; x < px; x++, o += 4) {
      let best = OPEN, least = 400;
      if (c[o + 3]! > 127) for (const [r, g, u, kind] of COLOURS) { const d = Math.abs(r - c[o]!) + Math.abs(g - c[o + 1]!) + Math.abs(u - c[o + 2]!); if (d < least) { least = d; best = kind; if (d < 4) break; } }
      out[y * px + x] = best;
    }
  });
  // White with blue beside it is bog.
  for (let y = 0, k = 0; y < px; y++) for (let x = 0; x < px; x++, k++) if (out[k] === ICE) {
    let bog = false;
    for (let v = Math.max(0, y - 2); v <= Math.min(px - 1, y + 2) && !bog; v++) for (let u = Math.max(0, x - 2); u <= Math.min(px - 1, x + 2); u++) if (out[v * px + u] === BOG) { bog = true; break; }
    if (bog) out[k] = BOG;
  }
  return out;
}

async function waterOf(b: Box, px: number, layer = 'N50Vannflate'): Promise<Float32Array> {
  const out = new Float32Array(px * px);
  await readRows(await ask('map', wms(layer, b, px), { keep: true, type: 'image', check: isPng }), (y, c) => { for (let x = 0; x < px; x++) out[y * px + x] = c[x * 4 + 3]! / 255; });
  return out;
}

async function paintOf(b: Box, px: number): Promise<Uint8Array> {
  const out = new Uint8Array(px * px);
  await readRows(await ask('map', wms('bygning', b, px), { keep: true, type: 'image', check: isPng }), (y, c) => {
    for (let x = 0, o = 0, k = y * px; x < px; x++, o += 4, k++) if (c[o + 3]! > 127) out[k] = c[o + 2]! > 150 ? PUBLIC : c[o]! > 208 ? CABIN : DWELLING;
  });
  return out;
}

/** Fills what the service has nothing on: open sea, or another country. */
function complete(h: Float32Array, water: Float32Array, n: number, west: number, north: number, cell: number, s: Seed): void {
  for (let y = 0, k = 0; y < n; y++) for (let x = 0; x < n; x++, k++) {
    if (h[k] === h[k]) {
      // Nought to the millimetre is the sea, also where the map leaves it blank.
      if (h[k] === 0) water[k] = 1;
      continue;
    }
    const u = clamp((west + (x + 0.5) * cell - s.west) / s.cell - 0.5, 0, s.n - 1.001), v = clamp((s.north - north + (y + 0.5) * cell) / s.cell - 0.5, 0, s.n - 1.001), i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, o = j * s.n + i;
    const z = (s.h[o]! * (1 - a) + s.h[o + 1]! * a) * (1 - b) + (s.h[o + s.n]! * (1 - a) + s.h[o + s.n + 1]! * a) * b;
    h[k] = z > 2 ? z : 0;
    if (z <= 2) water[k] = 1;
  }
}

const noise = (x: number, y: number): number => { const q = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return q - Math.floor(q); };

/** A whole group of squares in one go, with a cell of 24 m: real hills, shores, woods and fields as far as one sees. Squares in rows from the south-west. */
export async function fetchGroup(west: number, south: number, e0: number, n0: number, seed: Seed): Promise<Square[]> {
  const pad = (APRON + MARGIN) * ROUGH, wide = SIDE * GROUP, all = wide / ROUGH + 2 * (APRON + MARGIN), box: Box = [west - pad, south - pad, west + wide + pad, south + wide + pad];
  const [h, wetness, kinds] = await Promise.all([heights('dtm', box, all), waterOf(box, all * 2).then((a) => half(a, all * 2)), landOf(box, all * 2).then((a) => half(a, all * 2))]);
  complete(h, wetness, all, box[0], box[3], ROUGH, seed);
  const dug = dig(h, wetness, all, ROUGH), ground = middle(dug.ground, all), level = middle(dug.level, all), water = middle(wetness, all), land = middle(kinds, all), n = all - 2 * MARGIN, out: Square[] = [], m = SIDE / ROUGH, k = m + 2 * APRON;
  for (let j = 0; j < GROUP; j++) for (let i = 0; i < GROUP; i++) {
    const g = new Float32Array(k * k), l = new Float32Array(k * k), a = new Uint8Array(k * k), c = new Uint8Array(k * k), x0 = i * m, y0 = (GROUP - 1 - j) * m;
    for (let y = 0; y < k; y++) { const o = (y0 + y) * n + x0; g.set(ground.subarray(o, o + k), y * k); l.set(level.subarray(o, o + k), y * k); for (let x = 0; x < k; x++) { const v = land[o + x]!; a[y * k + x] = v & 127; c[y * k + x] = v & WOOD && water[o + x]! < 0.5 ? 168 + Math.floor(noise(Math.round(west / ROUGH) + x0 + x, y0 + y) * 6) * 8 : 0; } }
    const e = west + (i + 0.5) * SIDE - e0, north = south + (j + 0.5) * SIDE - n0, plane = (data: Float32Array | Uint8Array): Plane => ({ side: k * ROUGH, n: k, e, north, data });
    out.push({ planes: { ground: plane(g), level: plane(l), land: plane(a), cover: plane(c), tall: null }, routes: null, rivers: null, buildings: null });
  }
  return out;
}

/** Waits no longer than this for what one can do without, once the ground itself is there, ms. It is asked for again later. */
const GRACE = 5000;
/** A grid with half as many cells each way: the map leaves out its finer layers when a cell is more than some 20 m. Shares are evened out, kinds picked. */
function half<T extends Float32Array | Uint8Array>(a: T, n: number): T {
  const m = n / 2, out = new (a.constructor as new (n: number) => T)(m * m);
  for (let y = 0, k = 0; y < m; y++) for (let x = 0; x < m; x++, k++) { const o = y * 2 * n + x * 2; out[k] = a instanceof Float32Array ? (a[o]! + a[o + 1]! + a[o + n]! + a[o + n + 1]!) / 4 : a[o]!; }
  return out;
}

/** Somebody who can do without: null instead of an error. */
const maybe = <T>(p: Promise<T>): Promise<T | null> => p.catch((e: unknown) => { console.info('Without:', String(e)); return null; });

/** A square close by, as well as it is known: ground every 6 m, each tree where the scan has seen one, houses, roads and streams as surveyed. */
export async function fetchSquare(west: number, south: number, e0: number, n0: number, seed: Seed): Promise<Square> {
  const pad = (APRON + MARGIN) * FINE, all = SIDE / FINE + 2 * (APRON + MARGIN), n = all - 2 * MARGIN, wider: Box = [west - pad, south - pad, west + SIDE + pad, south + SIDE + pad], box: Box = [west - APRON * FINE, south - APRON * FINE, west + SIDE + APRON * FINE, south + SIDE + APRON * FINE], own: Box = [west, south, west + SIDE, south + SIDE], near: Box = [west - 24, south - 24, west + SIDE + 24, south + SIDE + 24], north = box[3];
  // What is not needed for the ground itself comes meanwhile, and may be missing.
  const links = maybe(fetchRoads(near)), brooks = maybe(fetchStreams(near)), top = maybe(heights('dom', box, n)), paint = maybe(paintOf(own, SIDE));
  const [high, wetness, kinds] = await Promise.all([heights('dtm', wider, all), waterOf(wider, all), landOf(wider, all)]);
  complete(high, wetness, all, wider[0], wider[3], FINE, seed);
  const dug = dig(high, wetness, all, FINE), h = middle(high, all), ground = middle(dug.ground, all), level = middle(dug.level, all), water = middle(wetness, all), land = middle(kinds, all), spot = (e: number, q: number): number => { const i = Math.floor((e - box[0]) / FINE), j = Math.floor((north - q) / FINE); return i < 0 || j < 0 || i >= n || j >= n ? -1 : j * n + i; };
  const at: Height = (e, q) => {
    const u = clamp((e - box[0]) / FINE - 0.5, 0, n - 1.001), v = clamp((north - q) / FINE - 0.5, 0, n - 1.001), i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, o = j * n + i;
    return (h[o]! * (1 - a) + h[o + 1]! * a) * (1 - b) + (h[o + n]! * (1 - a) + h[o + n + 1]! * a) * b;
  }, wet = (e: number, q: number): boolean => { const k = spot(e, q); return k >= 0 && water[k]! >= 0.5; };
  const late = new Promise<null>((r) => setTimeout(() => r(null), GRACE)), [dom, built, roads, streams] = await Promise.all([Promise.race([top, late]), Promise.race([paint, late]), Promise.race([links, late]), Promise.race([brooks, late])]);
  const buildings = built && housesOf(built, SIDE, west, south + SIDE, e0, n0, at, dom && ((e, q) => { const k = spot(e, q); return k < 0 ? NaN : dom[k]!; }), (e, q) => AROUND.some(([a, b]) => { const k = spot(e + a, q + b); return k >= 0 && land[k] === FARM; }));
  const { cover, tall, m } = woods(h, dom, land, water, built, n), e = west + SIDE / 2 - e0, c = south + SIDE / 2 - n0, plane = (data: Float32Array | Uint8Array, count: number): Plane => ({ side: n * FINE, n: count, e, north: c, data });
  return {
    planes: { ground: plane(ground, n), level: plane(level, n), land: plane(land.map((v) => v & 127), n), cover: plane(cover, m), tall: tall && plane(tall, m) },
    routes: roads && roadsOf(roads, near, e0, n0, at), rivers: streams && streamsOf(streams, near, e0, n0, at, wet), buildings,
  };
}
/** Side and cell of the finest ground, right round the player, m. */
export const SPOT = 1280;
const FINEST = 2;
/** Ground with a cell of 2 m, and how far each cell is from water, m. */
export async function fetchSpot(west: number, south: number): Promise<{ h: Float32Array; dry: Float32Array; n: number }> {
  const n = SPOT / FINEST, box: Box = [west, south, west + SPOT, south + SPOT], [h, water] = await Promise.all([heights('dtm', box, n), waterOf(box, n, 'N50Vannflate,vann_omrade')]), { d } = nearest((k) => water[k]! > 0.04 || h[k] !== h[k] || h[k] === 0, n);
  return { h, dry: d.map((v) => v * FINEST), n };
}

const AROUND = [[35, 0], [-35, 0], [0, 35], [0, -35]] as const;

/** Where trees stand and how tall they are, from what rises above the ground and is no building. Cells of 12 m. */
function woods(h: Float32Array, dom: Float32Array | null, land: Uint8Array, water: Float32Array, built: Uint8Array | null, n: number): { cover: Uint8Array; tall: Uint8Array | null; m: number } {
  const m = n / 2, cover = new Uint8Array(m * m), tree = new Float32Array(n * n);
  if (!dom) { for (let y = 0, k = 0; y < m; y++) for (let x = 0; x < m; x++, k++) { const o = y * 2 * n + x * 2; cover[k] = land[o]! & WOOD && water[o]! < 0.5 ? 176 + Math.floor(noise(x, y) * 5) * 8 : 0; } return { cover, tall: null, m }; }
  const house = (x: number, y: number): boolean => {
    if (!built) return (land[y * n + x]! & 127) === GARDEN || (land[y * n + x]! & 127) === CITY;
    const u = (x - APRON) * FINE, v = (y - APRON) * FINE;
    for (let b = -2; b < FINE + 2; b += 2) for (let a = -2; a < FINE + 2; a += 2) if (u + a >= 0 && v + b >= 0 && u + a < SIDE && v + b < SIDE && built[(v + b) * SIDE + u + a]) return true;
    return false;
  };
  for (let y = 0, k = 0; y < n; y++) for (let x = 0; x < n; x++, k++) { const r = dom[k]! - h[k]!; if (r > 2.2 && r < 48 && water[k]! < 0.5 && !house(x, y)) tree[k] = r; }
  const tall = new Uint8Array(m * m);
  for (let y = 0, k = 0; y < m; y++) for (let x = 0; x < m; x++, k++) {
    let count = 0, all = 0, top = 0;
    for (let v = y * 2 - 1; v <= y * 2 + 2; v++) for (let u = x * 2 - 1; u <= x * 2 + 2; u++) { if (u < 0 || v < 0 || u >= n || v >= n) continue; const t = tree[v * n + u]!; all++; if (t) count++; top = Math.max(top, t); }
    // A lone hit out in the open may be a mast, a cable or a crane.
    const share = count / all, wood = (land[y * 2 * n + x * 2]! & WOOD) > 0;
    if (!count || (!wood && count < 2 && top > 14)) { if (wood && water[y * 2 * n + x * 2]! < 0.5) cover[k] = 8; continue; }
    cover[k] = Math.round(clamp(share * 1.15) * 31) * 8;
    tall[k] = Math.round(top);
  }
  return { cover, tall, m };
}

/** One small question to a source, to find out whether there is contact. */
export async function probe(source: SourceId): Promise<void> {
  const b: Box = [0, 6530000, 60, 6530060], url: Record<SourceId, [string, Record<string, string>?]> = {
    heights: [wcs('dtm', b, 4)], map: [wms('N50Vannflate', b, 8)],
    roads: [`https://nvdbapiles.atlas.vegvesen.no/vegnett/api/v4/veglenkesekvenser/segmentert?kartutsnitt=${b.join()}&srid=5973&antall=1`, { 'X-Client': 'skybound' }],
    rivers: ['https://kart.nve.no/enterprise/rest/services/Elvenett1/MapServer/2?f=json'],
    rail: [`https://wfs.geonorge.no/skwms1/wfs.banenettverk?service=WFS&version=2.0.0&request=GetFeature&typeNames=app:Stasjonsnode&count=1&srsName=urn:ogc:def:crs:EPSG::25833&bbox=${b.join()},urn:ogc:def:crs:EPSG::25833`],
    weather: ['https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=60.5&lon=6.5'], places: ['https://ws.geonorge.no/adresser/v1/sok?postnummer=4389&treffPerSide=1'],
  };
  await ask(source, url[source][0], { headers: url[source][1], tries: 1, timeout: 9000, insist: true });
}
