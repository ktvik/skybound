/** Everything that is fetched from others while the game runs goes through here: a few at a time, tried again, kept for next time, and never in the way. */
export type SourceId = 'heights' | 'map' | 'roads' | 'rivers' | 'rail' | 'weather' | 'places';
export type Contact = 'unknown' | 'trying' | 'ok' | 'lost';
/** What happened at a source. */
export interface News { source: SourceId; state: Exclude<Contact, 'unknown'>; why?: string; bytes?: number; ms?: number }

const pause = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

let listener: (n: News) => void = () => undefined;
/** Has somebody told of everything that happens. */
export function onNews(f: (n: News) => void): void { listener = f; }

/** Fetches at one time from one source, tries, and failures in a row before it is left alone for a while. */
const LANES: Partial<Record<SourceId, number>> = { heights: 5, map: 6, rail: 6 }, TRIES = 3, PATIENCE = 3;
interface Line { busy: number; waiting: (() => void)[]; failed: number; until: number }
const lines = new Map<SourceId, Line>();
/** Stops leaving anybody alone: somebody else has found that there is contact again. */
export function wake(): void { for (const l of lines.values()) { l.failed = 0; l.until = 0; } }
const lineOf = (s: SourceId): Line => lines.get(s) ?? lines.set(s, { busy: 0, waiting: [], failed: 0, until: 0 }).get(s)!;

/** Maps are kept on the device, so a place one has been to comes at once the next time, also without a network. */
const STORE = 'skybound-land-1', MOST = 260;
/** What takes longer than this is done without, ms: the store of a browser can hang like any server. */
const within = <T>(ms: number, p: Promise<T>): Promise<T | null> => Promise.race([p.catch(() => null), pause(ms).then(() => null)]);
const shelf: Promise<Cache | null> = typeof caches === 'undefined' ? Promise.resolve(null) : within(3000, (async () => caches.open(STORE))());
let puts = 0;
async function keep(url: string, body: ArrayBuffer, type: string): Promise<void> {
  const c = await shelf;
  if (!c) return;
  try {
    await c.put(url, new Response(body, { headers: { 'content-type': type } }));
    if (++puts % 20) return;
    const all = await c.keys();
    for (const k of all.slice(0, Math.max(0, all.length - MOST))) await c.delete(k);
  } catch { /* no room: it is fetched again another time */ }
}

export interface Ask { headers?: Record<string, string>; /** Keep the answer on the device. */ keep?: boolean; /** What the type of the answer must hold, for servers that send their apologies with a 200. */ type?: string; /** Looks the answer over; throws if it makes no sense, so that it is neither used nor kept. */ check?: (body: ArrayBuffer) => void; /** Longest silence, ms: one that is slow but goes on coming is waited for. */ timeout?: number; tries?: number; /** Ask even if the source has been left alone. */ insist?: boolean }

/** Thrown while a source is left alone after having failed. */
export class Away extends Error {}
class Refused extends Error {}

/** Longest for one answer in all, ms. */
const LONGEST = 60000;

async function once(url: string, { headers, type, check, timeout = 12000 }: Ask): Promise<{ body: ArrayBuffer; type: string }> {
  const stop = new AbortController(), end = setTimeout(() => stop.abort(), LONGEST);
  let clock = setTimeout(() => stop.abort(), timeout);
  const heard = (): void => { clearTimeout(clock); clock = setTimeout(() => stop.abort(), timeout); };
  try {
    const r = await fetch(url, { headers, signal: stop.signal, credentials: 'omit' });
    heard();
    if (r.status >= 400 && r.status < 500 && r.status !== 429 && r.status !== 408) throw new Refused(`${r.status}`);
    if (!r.ok) throw new Error(`${r.status}`);
    const kind = r.headers.get('content-type') ?? '';
    if (type && !kind.includes(type)) throw new Error(`answered with ${kind || 'nothing'}`);
    const body = r.body ? await gather(r.body.getReader(), heard) : await r.arrayBuffer();
    check?.(body);
    return { body, type: kind };
  } finally { clearTimeout(clock); clearTimeout(end); stop.abort(); }
}
async function gather(from: ReadableStreamDefaultReader<Uint8Array>, heard: () => void): Promise<ArrayBuffer> {
  const parts: Uint8Array[] = [];
  let size = 0;
  for (;;) { const { value, done } = await from.read(); if (done) break; heard(); parts.push(value); size += value.length; }
  const all = new Uint8Array(size);
  let at = 0;
  for (const p of parts) { all.set(p, at); at += p.length; }
  return all.buffer;
}

export async function ask(source: SourceId, url: string, o: Ask = {}): Promise<ArrayBuffer> {
  if (o.keep) {
    const c = await shelf, held = c && (await within(2500, c.match(url).then((r) => r?.arrayBuffer())));
    if (held) { try { o.check?.(held); return held; } catch { void c.delete(url).catch(() => undefined); } }
  }
  const line = lineOf(source);
  if (!o.insist && performance.now() < line.until) throw new Away(source);
  if (line.busy >= (LANES[source] ?? 4)) await new Promise<void>((r) => line.waiting.push(r)); else line.busy++;
  const began = performance.now();
  try {
    for (let n = 1; ; n++) {
      if (!o.insist && performance.now() < line.until) throw new Away(source);
      listener({ source, state: 'trying' });
      try {
        const { body, type } = await once(url, o);
        line.failed = 0; line.until = 0;
        listener({ source, state: 'ok', bytes: body.byteLength, ms: performance.now() - began });
        if (o.keep) void keep(url, body.slice(0), type);
        return body;
      } catch (e) {
        line.failed++;
        // Left alone longer and longer, up to a minute; one question at a time then finds out whether it is back.
        if (line.failed >= PATIENCE) line.until = performance.now() + Math.min(60000, 8000 * 2 ** (line.failed - PATIENCE));
        const last = e instanceof Refused || n >= (o.tries ?? TRIES) || line.failed >= PATIENCE;
        listener({ source, state: last ? 'lost' : 'trying', why: e instanceof Error && e.name === 'AbortError' ? 'timeout' : String(e instanceof Error ? e.message : e) });
        if (last) throw e;
        await pause(600 * 2 ** n);
      }
    }
  } finally {
    const next = line.waiting.shift();
    if (next) next(); else line.busy--;
  }
}
const text = (b: ArrayBuffer): string => new TextDecoder().decode(b);
export const askText = async (source: SourceId, url: string, o?: Ask): Promise<string> => text(await ask(source, url, o));
/** @param fits tells whether it is the sort of answer that was asked for */
export async function askJson<T>(source: SourceId, url: string, o?: Ask, fits: (d: T) => boolean = () => true): Promise<T> {
  let d!: T;
  await ask(source, url, { ...o, check: (b) => { d = JSON.parse(text(b)) as T; if (!d || typeof d !== 'object' || !fits(d)) throw new Error('not the answer that was asked for'); } });
  return d;
}
