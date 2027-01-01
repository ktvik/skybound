import { bytes } from '@/core/bytes';
import type { Country } from './country';

/** One line on the map in decimetres: east, north, height, and 1 on the ground, 0 on a bridge, -1 in a tunnel. */
export type PackedLine = [e: number[], n: number[], y: number[], bed: number[]];
/** East, north, width, depth (ridge runs along it), angle in mrad, ground, foundation, eaves, ridge, kind, outline, colour of walls and roof. All in dm. */
export type PackedBuilding = [number, number, number, number, number, number, number, number, number, number, (number[] | 0)?, number?, number?];
/** Something that stands on the ground: east, north, height in dm, angle from east in mrad. */
export type Spot = [e: number, n: number, y: number, angle: number];

export interface PackHeader {
  version: number;
  id: string;
  planes: { id: string; type: 'u8' | 'height' | 'level'; w: number; h: number; scale: number; bytes: number; side: number; e?: number; n?: number }[];
  buildings: PackedBuilding[];
  routes: { /** The same in every square the road passes through. */ id?: number; k: 'road' | 'track'; c: string; w: number; v: number; q: number; one: boolean; runway?: boolean; p: PackedLine }[];
  rail: { name: string; live: boolean; p: PackedLine }[];
  stations: [name: string, type: string, e: number, n: number][];
  rivers: { id?: number; w: number; p: [number[], number[], number[]] }[];
  ropes: { id: string; kind: string; name: string; p: [e: number, n: number, ground: number, height: number][] }[];
  power: [number[], number[]][];
  ferrata: { kind: 'bridge' | 'ladder' | 'path' | 'route'; name: string; p: [number, number, number][] }[];
  /** Jetties: shore point, course out to deep water in mrad on the grid, water level, 0 by a boathouse or 1 a small marina, length. */
  moor: [e: number, n: number, course: number, level: number, kind: number, length: number][];
  /** Boats in regular service: a line, and the points of it where they call. `round`: ends where it began. */
  ferries: { id?: string; /** What the stops are called. */ names?: string[]; vessel: 'fastboat' | 'ferry' | 'lakeboat'; scale: number; speed: number; round: boolean; stops: number[]; months?: number[]; p: [number[], number[]] }[];
  /** Ships at anchor or at the quay in some months; course in mrad on the grid. */
  ships: { vessel: 'cruise' | 'seiner' | 'trawler' | 'rescue' | 'cargo' | 'lakeboat'; scale?: number; e: number; n: number; /** Level of the lake it lies on. */ y?: number; course: number; months: number[] }[];
  /** Wind turbines: hub height and rotor diameter in metres. */
  turbines?: [e: number, n: number, hub: number, rotor: number][];
  /** Tanks and silos: radius, ground, height, and 0 tank, 1 silo, 2 water tower. */
  tanks?: [e: number, n: number, r: number, ground: number, height: number, kind: number][];
  /** Quay walls: runs of pieces with their top above the water, and which side the land is on (1/100). */
  quays?: [e0: number, n0: number, e1: number, n1: number, top: number, landE: number, landN: number][][];
  /** Parked cars and gravestones. */
  park?: Spot[];
  graves?: Spot[];
  /** Fences, walls, hedges and gates: what it is made of, and the line. */
  fences?: [kind: string, e: number[], n: number[]][];
  /** Playing fields: length, width, angle, ground, 1 for other games than football. */
  pitches?: [e: number, n: number, l: number, w: number, angle: number, y: number, other: number][];
  /** Street lamps; -9999 for the height of one that stands on a bridge. The angle points across the street. */
  lamps?: Spot[];
  /** Old trees that stand on their own: height in dm. */
  trees?: [e: number, n: number, height: number][];
  /** Place names for the overview map. */
  names?: [name: string, kind: string, e: number, n: number][];
  /** Points of interest: name, position, height of the label above the ground in m, kind as in `maps/common/poi.ts`. */
  pois?: [name: string, e: number, n: number, up: number, kind: string][];
  /** Bus routes along the roads, and the points of them where they call. */
  buses?: { id: string; p: [number[], number[]]; stops: [name: string, at: number][]; /** Height and half width (dm) and bed after one round of corner cutting; only where roads come in squares. */ road?: [y: number[], w: number[], bed: number[]] }[];
  /** Sidings and other tracks at the stations; the ones trains stand on have a number. */
  yard?: { p: [number[], number[]]; station?: string; track?: string }[];
  /** Platforms as the map draws them. */
  platforms?: [number[], number[]][];
  /** Mirrors that send the sun down to a town in the shade. */
  mirrors: [e: number, n: number][];
  /** Ski runs, from the top down, and cross-country tracks; a point every 9 m. */
  pistes: { kind: 'downhill' | 'nordic'; lit: boolean; p: [number[], number[]] }[];
  /** Set when ground, roads, streams and houses lie in files of their own, one per square; see tools/maps/tiles.py. */
  tiles?: { side: number; count: number; group: number };
  /** How well the ground of a square of country on the way is known: 0 made up between coarse points, 1 measured, coarse, 2 measured, fine. `short` when something could not be had and may be asked for again. */
  live?: { grade: 0 | 1 | 2; short: boolean; /** The buildings are all there are in the square. */ houses: boolean };
  piers: { kind: string; area: boolean; float: boolean; /** No small boats lie here. */ bare?: boolean; p: number[] }[];
}

/** A square raster with north up, centred on the grid centre unless moved. */
export interface Plane { side: number; n: number; e: number; north: number; data: Float32Array | Uint8Array }
export interface Pack { header: PackHeader; planes: Map<string, Plane>; patches: Plane[] }

async function inflate(b: ArrayBuffer): Promise<ArrayBuffer> {
  return new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer();
}

/** Undo the second differences; see `plane` in tools/maps/build.py. */
function heights(lo: Uint8Array, hi: Uint8Array, w: number, h: number, scale: number): Float32Array {
  const out = new Float32Array(w * h), above = new Int32Array(w);
  for (let j = 0, k = 0; j < h; j++) for (let i = 0, run = 0; i < w; i++, k++) {
    const z = lo[k]! | (hi[k]! << 8);
    run += (z >> 1) ^ -(z & 1);
    above[i]! += run;
    out[k] = above[i]! / scale;
  }
  return out;
}

/** Levels of fresh water; NaN on dry land. */
function levels(lo: Uint8Array, hi: Uint8Array, w: number, h: number, scale: number): Float32Array {
  const out = new Float32Array(w * h);
  for (let j = 0, k = 0; j < h; j++) for (let i = 0, run = 0; i < w; i++, k++) {
    run = (run + (lo[k]! | (hi[k]! << 8))) & 0xffff;
    out[k] = run ? (run - 1) / scale : NaN;
  }
  return out;
}

export async function openPack(url: string): Promise<Pack> {
  const raw = await inflate(await bytes(url)), size = new DataView(raw).getUint32(0, true);
  const header = JSON.parse(new TextDecoder().decode(new Uint8Array(raw, 4, size))) as PackHeader;
  const planes = new Map<string, Plane>(), patches: Plane[] = [];
  let at = 4 + size;
  for (const p of header.planes) {
    const half = p.bytes / 2, a = new Uint8Array(raw, at, p.type === 'u8' ? p.bytes : half), b = p.type === 'u8' ? a : new Uint8Array(raw, at + half, half);
    at += p.bytes;
    const plane: Plane = { side: p.side, n: p.w, e: p.e ?? 0, north: p.n ?? 0, data: p.type === 'u8' ? a.slice() : p.type === 'height' ? heights(a, b, p.w, p.h, p.scale) : levels(a, b, p.w, p.h, p.scale) };
    if (p.id === 'patch') patches.push(plane); else planes.set(p.id, plane);
  }
  return { header, planes, patches };
}

/** Where maps come from. Anything that can answer with a `Pack` will do, so a server with live tiles could take the place of the files. */
export interface PackSource {
  load(id: string): Promise<Pack>;
  /** One of the files a map in squares is made of. */
  piece(id: string, name: string): Promise<Pack>;
}

/** What the names of packs begin with that are grown, not read: then come the east and north of their middle. */
export const GROWN = 'norge@';

/** Packs that lie beside the game. Only the last is kept: a map takes some forty megabytes when unpacked. */
class BundledPacks implements PackSource {
  /** Grown country is the same for everybody only if one grows it: a worker gets it from the page. */
  elsewhere: PackSource | null = null;
  private last: { id: string; pack: Promise<Pack> } | null = null;
  /** The latest squares: the one with the take-off is asked for twice at the start of a flight. */
  private readonly recent = new Map<string, Promise<Pack>>();
  piece(id: string, name: string): Promise<Pack> {
    if (id.startsWith(GROWN)) return this.elsewhere?.piece(id, name) ?? this.grown(id).then((c) => c.piece(name));
    const key = `${id}/${name}`, held = this.recent.get(key);
    if (held) return held;
    const pack = openPack(`./maps/${key}.bin`);
    this.recent.set(key, pack);
    pack.catch(() => this.recent.delete(key));
    if (this.recent.size > 4) this.recent.delete(this.recent.keys().next().value!);
    return pack;
  }
  /** Country grown from the coarse map of Norway round the point its name tells. Loaded when it is first wanted. */
  private grown(id: string): Promise<Country> {
    let c = this.countries.get(id);
    if (!c) {
      const [e, n] = id.slice(GROWN.length).split('_').map(Number) as [number, number];
      this.countries.set(id, (c = import('./country').then((m) => m.Country.open(e, n))));
      c.catch(() => this.countries.delete(id));
      // The one below us, and the one we are on the way to.
      if (this.countries.size > 2) this.countries.delete(this.countries.keys().next().value!);
    }
    return c;
  }
  private readonly countries = new Map<string, Promise<Country>>();
  /** Has country grown ahead of need. */
  async prepare(id: string): Promise<void> { await (await this.grown(id)).base(); }
  load(id: string): Promise<Pack> {
    if (this.last?.id !== id) {
      const pack = id.startsWith(GROWN) ? this.elsewhere?.load(id) ?? this.grown(id).then((c) => c.base()) : openPack(`./maps/${id}.bin`);
      this.last = { id, pack };
      pack.catch(() => { if (this.last?.id === id) this.last = null; });
    }
    return this.last!.pack;
  }
}
export const packs = new BundledPacks();
