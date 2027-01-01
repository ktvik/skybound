/** Longest wait for a file of our own, ms. */
const LONGEST = 40000;

type Reader = (url: string) => Promise<ArrayBuffer>;
let reader: Reader = read;

/** Has somebody else do the reading: a worker cannot find files by an address relative to the page. */
export function readWith(r: Reader): void { reader = r; }

/** What has been read lately, for a worker that will want the same in a moment. Null until somebody says so. */
let lent: Map<string, Promise<ArrayBuffer>> | null = null;
export function lend(): void { lent ??= new Map(); }

export const bytes: Reader = (url) => {
  const b = reader(url);
  if (lent && !url.startsWith('data:')) {
    lent.set(url, b);
    b.catch(() => lent!.delete(url));
    if (lent.size > 12) lent.delete(lent.keys().next().value!);
  }
  return b;
};
/** The same bytes once more, to be given away. */
export const borrow: Reader = (url) => {
  const b = lent?.get(url);
  lent?.delete(url);
  return b ?? reader(url);
};

/** Reads bytes from a data: URL without fetch, which sandboxed frames may block. */
async function read(url: string): Promise<ArrayBuffer> {
  if (!url.startsWith('data:')) {
    // A server that hangs is as good as one that refuses.
    const stop = new AbortController(), clock = setTimeout(() => stop.abort(), LONGEST);
    try {
      const r = await fetch(url, { signal: stop.signal });
      if (!r.ok) throw new Error(`${url}: ${r.status}`);
      return await r.arrayBuffer();
    } finally { clearTimeout(clock); }
  }
  const raw = atob(url.slice(url.indexOf(',') + 1));
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out.buffer;
}
