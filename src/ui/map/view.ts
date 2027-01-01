import { gestures } from '../gestures';
import { t } from '@/i18n';
import type { Waypoint } from '@/game/session';
import { clamp } from '@/core/math';
import { h, icon, ICONS } from '../dom';
import * as units from '../units';
import { POI } from '@/maps/common/poi';
import { Relief } from './relief';
import type { LabelKind, LineKind, MapLabel, MapSample, MapSource } from './source';

export interface MapState {
  /** The craft: position and course in the game's coordinates (course 0 along -z, clockwise). */
  craft: { x: number; z: number; y: number; course: number };
  target: { x: number; z: number };
  waypoint: Waypoint | null;
  units: 'metric' | 'aviation';
  /** Whether the layer of points of interest is on. */
  poi: boolean;
  /** Why one cannot travel now, as a text id, or null. */
  grounded: string | null;
}
export interface MapEvents {
  waypoint(w: Waypoint | null): void;
  travel(to: Waypoint): void;
  poi(on: boolean): void;
  close(): void;
  /** Keeps a point as a favourite, or lets go of it, and tells whether it is one. */
  keep?(p: { e: number; n: number; name: string }): void;
  kept?(p: { e: number; n: number; name: string }): boolean;
  /** The map is only there to point out where a flight is to begin: takes the place of the first two. */
  begin?(at: { e: number; n: number; name: string }): void;
}

/** Drawing order, colour, edge colour, least width in px, share of the true width, and scale (px/m) from which it shows. */
const STYLE: Record<LineKind, [color: string, edge: string, px: number, from: number]> = {
  river: ['#9ec7e0', '', 1, 0.03], power: ['#8f8a93', '', 0.7, 0.07], piste: ['#5b93d6', '', 1.4, 0.03], track: ['#9b7f62', '', 0.8, 0.09], road: ['#ffffff', '#a39a8c', 1.3, 0.035],
  mainline: ['#3f4246', '', 0.9, 0.0022], trunk: ['#e0893a', '', 1.1, 0],
  rail: ['#3f4246', '', 1.4, 0.006], main: ['#f0a045', '#a86a1e', 2.4, 0.006], lift: ['#7a2f8f', '', 1.5, 0.03],
};
const ORDER = Object.keys(STYLE) as LineKind[];
/** Size, colour, scale from which it shows, and rank: lower goes first when names collide. */
const NAMES: Record<LabelKind, [size: number, color: string, from: number, rank: number]> = {
  place: [13, '#a63a00', 0, 0.5], site: [13, '#8a3a00', 0.03, 1], town: [16, '#1d2226', 0, 0], poi: [11, '#2a2030', 0, 2], peak: [12, '#4c3a26', 0.045, 5], water: [12, '#1f5a86', 0.045, 6],
  land: [12, '#3c4146', 0.05, 7], hamlet: [12, '#30363b', 0.07, 8], hill: [11, '#5a4a36', 0.12, 9], farm: [11, '#4a4f53', 0.17, 10], tarn: [11, '#2d6a94', 0.2, 11],
};
/** Where one stood last, so the map opens as it was left. */
let memory: { key: string; scale: number } | null = null;
const drawings = new Map<string, Path2D>();
const symbol = (d: string): Path2D => { let p = drawings.get(d); if (!p) drawings.set(d, (p = new Path2D(d))); return p; };
let relief: { key: string; relief: Relief } | null = null;

/** Full-screen map: drag, pinch, tap a point, then set it as a goal or go there at once. */
export function mapView(source: MapSource, state: MapState, on: MapEvents): HTMLElement {
  if (relief?.key !== source.key) relief = { key: source.key, relief: new Relief(source) };
  const ground = relief.relief, canvas = h('canvas', { class: 'chart', tabindex: '0', role: 'application', 'aria-label': t('map.title') });
  const me = { e: source.e(state.craft.x, state.craft.z), n: source.n(state.craft.x, state.craft.z) };
  const arrange = (): MapLabel[] => source.labels.map((l) => ({ ...l, name: l.kind === 'site' ? t(l.name) : l.name })).sort((a, b) => NAMES[a.kind][3] - NAMES[b.kind][3] || (POI[a.poi!]?.rank ?? 9) - (POI[b.poi!]?.rank ?? 9));
  let labels = arrange();
  const within = (): void => { const b = source.box; e = clamp(e, b[0], b[2]); n = clamp(n, b[1], b[3]); };
  let e = me.e, n = me.n, scale = memory?.key === source.key ? memory.scale : 0.07;
  let pin: { e: number; n: number; name: string; poi?: string; next?: string } | null = state.waypoint && { e: source.e(state.waypoint.x, state.waypoint.z), n: source.n(state.waypoint.x, state.waypoint.z), name: state.waypoint.name };
  /** What was drawn last, and so can be tapped. */
  let shown: MapLabel[] = [];
  let dirty = true, w = 0, H = 0, least = 0.01;

  const title = h('strong'), about = h('p', { class: 'note' }), times = h('p', { class: 'times', hidden: true }), setGoal = h('button', { class: 'primary', type: 'button', onclick: () => pin && on.waypoint(toWaypoint()) }, t('map.set'));
  const travel = h('button', { class: 'secondary', type: 'button', onclick: () => pin && on.travel(toWaypoint()) }, t('map.travel'));
  const clear = h('button', { class: 'secondary', type: 'button', hidden: true, onclick: () => on.waypoint(null) }, t('map.clear'));
  const begin = h('button', { class: 'primary', type: 'button', onclick: () => pin && on.begin!({ e: pin.e, n: pin.n, name: pin.name }) }, t('map.begin'));
  const star = h('button', { class: 'star', type: 'button', hidden: true, onclick: () => { if (pin) { on.keep!(pin); describe(); } } }, icon(ICONS.favourite));
  const sheet = h('div', { class: 'place', 'aria-live': 'polite' }, h('div', { class: 'named' }, title, star), about, times, h('div', { class: 'pair' }, ...(on.begin ? [begin] : [setGoal, clear, travel])));
  const round = (label: string, path: string, fn: () => void): HTMLElement => h('button', { class: 'round', type: 'button', 'aria-label': label, onclick: fn }, icon(path));
  const root = h('div', { class: 'map', role: 'dialog', 'aria-modal': 'true', 'aria-label': t('map.title') }, canvas,
    h('header', {}, h('h2', {}, t('map.title')), round(t('common.close'), ICONS.close, on.close)),
    h('div', { class: 'zoom' }, round(t('map.in'), ICONS.plus, () => zoom(1.7)), round(t('map.out'), ICONS.minus, () => zoom(1 / 1.7)), round(t('map.me'), ICONS.locate, () => { e = me.e; n = me.n; dirty = true; })), sheet);

  const layer = round(t('map.poi'), ICONS.star, () => { state.poi = !state.poi; layer.setAttribute('aria-pressed', String(state.poi)); on.poi(state.poi); dirty = true; });
  layer.setAttribute('aria-pressed', String(state.poi));
  root.querySelector('.zoom')!.prepend(layer);

  const toWaypoint = (): Waypoint => ({ x: source.x(pin!.e, pin!.n), z: source.z(pin!.e, pin!.n), name: pin!.name });
  const probe: MapSample = { height: 0, water: false, wood: 0, farm: 0, town: 0, bare: 0 };
  const describe = (): void => {
    const same = !!pin && !!state.waypoint && Math.hypot(source.x(pin.e, pin.n) - state.waypoint.x, source.z(pin.e, pin.n) - state.waypoint.z) < 1;
    begin.hidden = !pin; setGoal.hidden = !pin || same; travel.hidden = !pin; clear.hidden = !same;
    (travel as HTMLButtonElement).disabled = !!state.grounded;
    star.hidden = !pin || !on.keep;
    if (pin && on.kept) { const held = on.kept(pin); star.setAttribute('aria-pressed', String(held)); star.setAttribute('aria-label', t(held ? 'finder.forget' : 'finder.keep', { name: pin.name || t('map.point') })); }
    if (!pin) { times.hidden = true; title.textContent = t('map.pick'); about.textContent = t(on.begin ? 'map.pickBegin' : source.real ? 'map.pickNote' : 'map.pickMade'); return; }
    source.sample(pin.e, pin.n, probe);
    title.textContent = pin.name || t('map.point');
    const far = units.distance(Math.hypot(pin.e - me.e, pin.n - me.n), state.units).join(' '), high = probe.water ? t('map.water') : t('map.ground', { h: units.height(probe.height, state.units).join(' ') });
    times.textContent = pin.next ? t('map.next', { list: pin.next }) : ''; times.hidden = !pin.next;
    about.textContent = `${pin.poi ? `${t(`poi.${pin.poi}`)} · ` : ''}${far} · ${high}${state.grounded ? `. ${t(state.grounded)}` : ''}`;
  };

  const px = (pe: number): number => w / 2 + (pe - e) * scale, py = (pn: number): number => H / 2 - (pn - n) * scale;
  function zoom(k: number, x = w / 2, y = H / 2): void {
    const next = clamp(scale * k, least, 2.6), pe = e + (x - w / 2) / scale, pn = n - (y - H / 2) / scale;
    e = pe - (x - w / 2) / next; n = pn + (y - H / 2) / next; scale = next;
    keep();
  }
  /** The smallest scale: the whole map in view. */
  const floor = (): number => Math.min(w / (source.box[2] - source.box[0]), H / (source.box[3] - source.box[1])) / 1.1;
  function keep(): void {
    within();
    memory = { key: source.key, scale }; dirty = true;
  }

  /** Frames round the areas that are mapped in detail. */
  function areas(g: CanvasRenderingContext2D): void {
    if (!source.detailed || scale > 0.03) return;
    g.strokeStyle = '#c2410c'; g.fillStyle = 'rgb(234 88 12 / .1)'; g.lineWidth = 1.5;
    for (const [x0, y0, x1, y1] of source.detailed) { g.fillRect(px(x0), py(y1), (x1 - x0) * scale, (y1 - y0) * scale); g.strokeRect(px(x0), py(y1), (x1 - x0) * scale, (y1 - y0) * scale); }
  }

  function lines(g: CanvasRenderingContext2D): void {
    const e0 = e - w / 2 / scale, e1 = e + w / 2 / scale, n0 = n - H / 2 / scale, n1 = n + H / 2 / scale;
    g.lineJoin = 'round'; g.lineCap = 'butt';
    for (const kind of ORDER) {
      const [color, edge, least_, from] = STYLE[kind];
      if (scale < from || ((kind === 'trunk' || kind === 'mainline') && scale > 0.012)) continue;
      const whole = new Path2D(), dug = new Path2D();
      let wide = least_;
      for (const l of source.lines) {
        if (l.kind !== kind || l.box[2] < e0 || l.box[0] > e1 || l.box[3] < n0 || l.box[1] > n1) continue;
        let lx = 1e9, ly = 1e9, pen: Path2D | null = null;
        for (let i = 0; i < l.p.length; i += 2) {
          const x = px(l.p[i]!), y = py(l.p[i + 1]!), path = l.tunnel?.[i / 2] ? dug : whole;
          // Points closer than a pixel or so add nothing.
          if (i && i < l.p.length - 2 && path === pen && Math.abs(x - lx) + Math.abs(y - ly) < 1.8) continue;
          if (path !== pen) { path.moveTo(pen ? lx : x, pen ? ly : y); pen = path; }
          path.lineTo(x, y); lx = x; ly = y;
        }
        if (kind !== 'river') wide = Math.max(wide, Math.min(l.w, 9) * scale); else if (l.w * scale > wide) wide = Math.min(l.w * scale, 6);
      }
      g.setLineDash(kind === 'track' ? [5, 3] : []);
      if (edge && scale > 0.05) { g.strokeStyle = edge; g.lineWidth = wide + 1.6; g.stroke(whole); }
      g.strokeStyle = color; g.lineWidth = wide; g.stroke(whole);
      g.setLineDash([4, 4]); g.globalAlpha = 0.7; g.strokeStyle = edge || color; g.lineWidth = Math.min(wide, 2); g.stroke(dug); g.globalAlpha = 1; g.setLineDash([]);
    }
    if (scale < 0.13 || !source.houses.length) return;
    const all = new Path2D();
    for (const p of source.houses) {
      const x = p[0]!, y = p[1]!;
      if (x < e0 - 60 || x > e1 + 60 || y < n0 - 60 || y > n1 + 60) continue;
      all.moveTo(px(x), py(y));
      for (let i = 2; i < p.length; i += 2) all.lineTo(px(p[i]!), py(p[i + 1]!));
      all.closePath();
    }
    g.fillStyle = '#6d625a'; g.fill(all);
  }

  function names(g: CanvasRenderingContext2D): void {
    const taken: [number, number, number, number][] = [], hits = (b: readonly number[]): boolean => taken.some((q) => b[0]! < q[2] && b[2]! > q[0] && b[1]! < q[3] && b[3]! > q[1]);
    shown = [];
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
    for (const l of labels) {
      const [size, color, from] = NAMES[l.kind];
      if (scale < (l.from ?? from) || (l.kind === 'place' && scale > 0.03)) continue;
      const x = px(l.e), y = py(l.n);
      if (x < -60 || y < -20 || x > w + 60 || y > H + 20) continue;
      if (l.kind === 'poi') { if (state.poi) badge(g, l, x, y, hits, taken); continue; }
      const dot = l.kind === 'site' || l.kind === 'peak', top = dot ? y - size * 0.95 : y;
      g.font = `${l.kind === 'town' || l.kind === 'site' || l.kind === 'place' ? 700 : l.kind === 'water' || l.kind === 'tarn' ? 'italic 500' : 600} ${size}px ${font}`;
      const half = g.measureText(l.name).width / 2 + 3, box: [number, number, number, number] = [x - half, top - size * 0.6, x + half, (dot ? y : top) + size * 0.6];
      if (hits(box)) continue;
      taken.push(box);
      shown.push(l);
      if (dot) { g.fillStyle = color; g.beginPath(); if (l.kind === 'peak' || l.kind === 'site') { g.moveTo(x, y - 4); g.lineTo(x + 4.5, y + 3.5); g.lineTo(x - 4.5, y + 3.5); } else g.arc(x, y, 3, 0, 7); g.fill(); }
      g.strokeStyle = 'rgb(255 255 255 / .85)'; g.lineWidth = 3; g.strokeText(l.name, x, top); g.fillStyle = color; g.fillText(l.name, x, top);
    }
  }

  /** Round badge with a symbol, and the name under it once there is room. */
  function badge(g: CanvasRenderingContext2D, l: MapLabel, x: number, y: number, hits: (b: readonly number[]) => boolean, taken: [number, number, number, number][]): void {
    const sort = POI[l.poi!] ?? POI.sight!, r = 12;
    if (hits([x - r, y - r, x + r, y + r])) return;
    taken.push([x - r, y - r, x + r, y + r]);
    shown.push(l);
    g.fillStyle = sort.color; g.strokeStyle = '#fff'; g.lineWidth = 2; g.beginPath(); g.arc(x, y, r - 1, 0, 7); g.fill(); g.stroke();
    g.save(); g.translate(x - 7.8, y - 7.8); g.scale(0.65, 0.65); g.lineWidth = 2.3; g.lineCap = 'round'; g.stroke(symbol(sort.icon)); g.restore();
    if (scale < 0.045) return;
    g.font = `600 11px ${font}`;
    const half = g.measureText(l.name).width / 2 + 2, box: [number, number, number, number] = [x - half, y + r + 1, x + half, y + r + 14];
    if (hits(box)) return;
    taken.push(box);
    g.strokeStyle = 'rgb(255 255 255 / .85)'; g.lineWidth = 3; g.strokeText(l.name, x, y + r + 8); g.fillStyle = sort.color; g.fillText(l.name, x, y + r + 8);
  }

  function marks(g: CanvasRenderingContext2D): void {
    const tx = px(source.e(state.target.x, state.target.z)), ty = py(source.n(state.target.x, state.target.z));
    g.strokeStyle = '#fff'; g.lineWidth = 5; g.beginPath(); g.arc(tx, ty, 8, 0, 7); g.stroke(); g.strokeStyle = '#d9480f'; g.lineWidth = 2.5; g.stroke();
    const x = px(me.e), y = py(me.n);
    if (pin) {
      const a = px(pin.e), b = py(pin.n);
      g.setLineDash([7, 5]); g.strokeStyle = '#0f1f2a'; g.lineWidth = 2; g.beginPath(); g.moveTo(x, y); g.lineTo(a, b); g.stroke(); g.setLineDash([]);
      g.fillStyle = '#0a72d8'; g.strokeStyle = '#fff'; g.lineWidth = 2.5; g.beginPath(); g.moveTo(a, b); g.bezierCurveTo(a - 5, b - 11, a - 12, b - 14, a - 12, b - 23); g.arc(a, b - 23, 12, Math.PI, 0); g.bezierCurveTo(a + 12, b - 14, a + 5, b - 11, a, b); g.fill(); g.stroke(); g.fillStyle = '#fff'; g.beginPath(); g.arc(a, b - 23, 4.5, 0, 7); g.fill();
    }
    // The way the nose points, turned from the game's axes to the map's.
    const { craft } = state, de = source.e(craft.x + Math.sin(craft.course), craft.z - Math.cos(craft.course)) - me.e, dn = source.n(craft.x + Math.sin(craft.course), craft.z - Math.cos(craft.course)) - me.n;
    g.save(); g.translate(x, y); g.rotate(Math.atan2(de, dn)); g.fillStyle = '#ff7a26'; g.strokeStyle = '#231000'; g.lineWidth = 2; g.beginPath(); g.moveTo(0, -14); g.lineTo(10, 11); g.lineTo(0, 5); g.lineTo(-10, 11); g.closePath(); g.fill(); g.stroke(); g.restore();
    // Scale bar.
    let bar = 10 ** Math.floor(Math.log10(110 / scale)); if (bar * 5 * scale < 110) bar *= 5; else if (bar * 2 * scale < 110) bar *= 2;
    const by = H - sheet.offsetHeight - 16;
    g.fillStyle = 'rgb(255 255 255 / .8)'; g.fillRect(10, by - 18, bar * scale + 12, 24); g.fillStyle = '#10202b'; g.fillRect(16, by, bar * scale, 2.5); g.font = `600 12px ${font}`; g.textAlign = 'left'; g.textBaseline = 'alphabetic'; g.fillText(bar >= 1000 ? `${bar / 1000} km` : `${bar} m`, 16, by - 5);
  }

  const font = getComputedStyle(document.body).fontFamily;
  const frame = (): void => {
    if (!root.isConnected) { if (w) return; requestAnimationFrame(frame); return; }
    const ratio = Math.min(window.devicePixelRatio || 1, 3), cw = root.clientWidth, ch = root.clientHeight;
    if (cw !== w || ch !== H) { w = cw; H = ch; canvas.width = w * ratio; canvas.height = H * ratio; least = floor(); scale = Math.max(scale, least); dirty = true; }
    if (dirty) {
      const g = canvas.getContext('2d')!;
      g.setTransform(ratio, 0, 0, ratio, 0, 0); g.fillStyle = '#c9d3d6'; g.fillRect(0, 0, w, H);
      dirty = ground.draw(g, e, n, scale, w, H);
      source.look?.([e - w / 2 / scale, n - H / 2 / scale, e + w / 2 / scale, n + H / 2 / scale], scale, (area) => { ground.refresh(area); labels = arrange(); least = floor(); dirty = true; });
      areas(g); lines(g); names(g); marks(g);
      if (dirty) ground.work(14);
    }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
  void source.more?.().then(() => { dirty = true; });

  function pan(dx: number, dy: number): void { e -= dx / scale; n += dy / scale; keep(); }
  gestures(canvas, {
    slack: 7, wheel: 0.0016, zoom, tap: choose,
    drag: pan, pan,
  });
  root.addEventListener('keydown', (ev) => {
    const step = 60 / scale;
    if (ev.code === 'Escape' || ev.code === 'KeyK') on.close();
    else if (ev.code === 'ArrowLeft') e -= step; else if (ev.code === 'ArrowRight') e += step; else if (ev.code === 'ArrowUp') n += step; else if (ev.code === 'ArrowDown') n -= step;
    else if (ev.key === '+') zoom(1.4); else if (ev.key === '-') zoom(1 / 1.4); else if (ev.code === 'Enter' && ev.target === canvas) choose(w / 2, H / 2);
    else return;
    ev.preventDefault(); ev.stopPropagation(); keep();
  });

  /** Take the point under the finger, or the named one it nearly hit. */
  function choose(x: number, y: number): void {
    let best: MapLabel | null = null, near = 24;
    for (const l of shown) {
      const d = Math.hypot(px(l.e) - x, py(l.n) - y);
      if (d < near) { near = d; best = l; }
    }
    pin = best ? { e: best.e, n: best.n, name: best.name, poi: best.poi, next: best.next } : { e: e + (x - w / 2) / scale, n: n - (y - H / 2) / scale, name: '' };
    pin.e = clamp(pin.e, source.box[0], source.box[2]); pin.n = clamp(pin.n, source.box[1], source.box[3]);
    dirty = true;
    describe();
  }
  describe();
  return root;
}
