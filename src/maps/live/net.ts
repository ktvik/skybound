/** Everything that is fetched from others while the game runs goes through here: a few at a time, tried again, kept for next time, and never in the way. */
export type SourceId = 'heights' | 'map' | 'roads' | 'rivers' | 'rail' | 'weather' | 'places';
export type Contact = 'unknown' | 'trying' | 'ok' | 'lost';
/** What happened at a source. */
export interface News { source: SourceId; state: Exclude<Contact, 'unknown'>; why?: string; bytes?: number; ms?: number }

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
const pause = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

/** Maps are kept on the device, so a place one has been to comes at once the next time, also without a network. */
const STORE = 'skybound-land-1', MOST = 260;
const shelf: Promise<Cache | null> = (async () => { try { return typeof caches === 'undefined' ? null : await caches.open(STORE); } catch { return null; } })();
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

export interface Ask { headers?: Record<string, string>; /** Keep the answer on the device. */ keep?: boolean; /** What the type of the answer must hold, for servers that send their apologies with a 200. */ type?: string; timeout?: number; tries?: number; /** Ask even if the source has been left alone. */ insist?: boolean }

/** Thrown while a source is left alone after having failed. */
export class Away extends Error {}
class Refused extends Error {}

async function once(url: string, { headers, type, timeout = 14000 }: Ask): Promise<{ body: ArrayBuffer; type: string }> {
  const stop = new AbortController(), clock = setTimeout(() => stop.abort(), timeout);
  try {
    const r = await fetch(url, { headers, signal: stop.signal, credentials: 'omit' });
    if (r.status >= 400 && r.status < 500 && r.status !== 429 && r.status !== 408) throw new Refused(`${r.status}`);
    if (!r.ok) throw new Error(`${r.status}`);
    const kind = r.headers.get('content-type') ?? '';
    if (type && !kind.includes(type)) throw new Error(`answered with ${kind || 'nothing'}`);
    return { body: await r.arrayBuffer(), type: kind };
  } finally { clearTimeout(clock); }
}

export async function ask(source: SourceId, url: string, o: Ask = {}): Promise<ArrayBuffer> {
  if (o.keep) {
    const held = await (await shelf)?.match(url).catch(() => undefined);
    if (held) return held.arrayBuffer();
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
export const askText = async (source: SourceId, url: string, o?: Ask): Promise<string> => new TextDecoder().decode(await ask(source, url, o));
export const askJson = async <T>(source: SourceId, url: string, o?: Ask): Promise<T> => JSON.parse(await askText(source, url, o)) as T;
