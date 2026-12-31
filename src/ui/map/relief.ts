import { clamp, lerp, smoothstep } from '@/core/math';
import type { MapSample, MapSource } from './source';

/** Points per tile edge, and the coarsest tile, m across. */
const N = 128, KEEP = 220;
const LAND = [236, 231, 212], WOOD = [193, 214, 170], FARM = [245, 229, 158], TOWN = [226, 214, 204], BARE = [214, 212, 208], WATER = [158, 199, 224], BLANK = [201, 211, 214], DEEP = [122, 170, 203];

interface Tile { canvas: HTMLCanvasElement; seen: number }

/** Shaded and tinted ground with contour lines, painted in square tiles as they are needed. */
export class Relief {
  private readonly tiles = new Map<string, Tile>();
  private readonly wanted: { key: string; e: number; n: number; size: number; order: number }[] = [];
  private tick = 0;
  constructor(private readonly source: MapSource) {}

  /** Draws what there is, coarse where the fine tiles are still missing. Returns whether more is on its way. */
  draw(g: CanvasRenderingContext2D, e: number, n: number, scale: number, w: number, h: number): boolean {
    this.tick++;
    this.wanted.length = 0;
    const [w0, s0, e1, n1] = this.source.box, top = 2 ** Math.ceil(Math.log2(Math.max(e1 - w0, n1 - s0))), fine = clamp(Math.round(Math.log2((top * scale) / (N * 1.6))), 0, 16);
    g.imageSmoothingEnabled = true;
    for (const level of fine > 2 ? [Math.max(0, fine - 3), fine] : [fine]) {
      const size = top / 2 ** level;
      const range = (c: number, half: number, a: number, b: number): [number, number] => [Math.floor(Math.max(c - half, a) / size), Math.floor(Math.min(c + half, b - 1) / size)];
      const [i0, i1] = range(e, w / 2 / scale, w0, e1), [j0, j1] = range(n, h / 2 / scale, s0, n1);
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const key = `${size}/${i}/${j}`, tile = this.tiles.get(key);
        if (!tile) { this.wanted.push({ key, e: i * size, n: j * size, size, order: (level === fine ? 1e3 : 0) + Math.hypot((i + 0.5) * size - e, (j + 0.5) * size - n) / size }); continue; }
        tile.seen = this.tick;
        g.drawImage(tile.canvas, 0, 0, N, N, w / 2 + (i * size - e) * scale, h / 2 - ((j + 1) * size - n) * scale, size * scale + 0.6, size * scale + 0.6);
      }
    }
    return this.wanted.length > 0;
  }

  /** Forgets what was painted of an area that is known better now, or everything. */
  refresh(area: readonly number[] | null): void {
    for (const k of [...this.tiles.keys()]) { const [size, i, j] = k.split('/').map(Number) as [number, number, number]; if (!area || (i * size < area[2]! && (i + 1) * size > area[0]! && j * size < area[3]! && (j + 1) * size > area[1]!)) this.tiles.delete(k); }
  }

  /** Paints missing tiles for up to `ms`. */
  work(ms: number): void {
    const until = performance.now() + ms;
    this.wanted.sort((a, b) => a.order - b.order);
    for (const w of this.wanted.splice(0)) {
      this.tiles.set(w.key, { canvas: this.paint(w.e, w.n, w.size), seen: this.tick });
      if (performance.now() > until) break;
    }
    if (this.tiles.size > KEEP) for (const [k] of [...this.tiles].sort((a, b) => a[1].seen - b[1].seen).slice(0, this.tiles.size - KEEP)) this.tiles.delete(k);
  }

  private paint(e0: number, n0: number, size: number): HTMLCanvasElement {
    const canvas = document.createElement('canvas'), g = canvas.getContext('2d')!, image = g.createImageData(N, N), d = image.data, step = size / N, W = N + 2;
    canvas.width = canvas.height = N;
    const s: MapSample = { height: 0, water: false, wood: 0, farm: 0, town: 0, bare: 0 }, height = new Float32Array(W * W), wet = new Uint8Array(W * W), tint = new Float32Array(N * N * 3);
    for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) {
      this.source.sample(e0 + (i - 0.5) * step, n0 + size - (j - 0.5) * step, s);
      const k = j * W + i;
      height[k] = s.height; wet[k] = s.water ? 1 : 0;
      if (i < 1 || j < 1 || i > N || j > N) continue;
      const o = ((j - 1) * N + i - 1) * 3, deep = smoothstep(-2, -25, s.height);
      for (let c = 0; c < 3; c++) {
        let v = lerp(LAND[c]!, FARM[c]!, clamp(s.farm * 1.2));
        v = lerp(v, TOWN[c]!, s.town * (1 - s.farm)); v = lerp(v, BARE[c]!, s.bare); v = lerp(v, WOOD[c]!, smoothstep(0.15, 0.6, s.wood));
        tint[o + c] = s.blank ? BLANK[c]! : s.water ? lerp(WATER[c]!, DEEP[c]!, deep) : v;
      }
    }
    // Contours: 20 m apart close by, 100 m from afar.
    const gap = step < 14 ? 20 : step < 40 ? 100 : 0;
    for (let j = 1; j <= N; j++) for (let i = 1; i <= N; i++) {
      const k = j * W + i, o = (j - 1) * N + i - 1, h = height[k]!;
      let f = 1;
      if (!wet[k]) {
        const x = (height[k - 1]! - height[k + 1]!) / (2 * step), y = (height[k + W]! - height[k - W]!) / (2 * step);
        // Light from the north-west, as maps have it.
        f = clamp(1 + (-x * 0.62 + y * -0.62) * -0.55 / Math.sqrt(1 + x * x + y * y), 0.62, 1.12);
        if (gap && !(wet[k + 1] || wet[k + W])) {
          const a = Math.floor(h / gap), r = Math.floor(height[k + 1]! / gap), b = Math.floor(height[k + W]! / gap);
          if (a !== r || a !== b) f *= Math.max(a, r, b) % 5 === 0 ? 0.76 : 0.88;
        }
      }
      for (let c = 0; c < 3; c++) d[o * 4 + c] = tint[o * 3 + c]! * f;
      d[o * 4 + 3] = 255;
    }
    g.putImageData(image, 0, 0);
    return canvas;
  }
}
