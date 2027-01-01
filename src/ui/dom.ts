type Child = Node | string | null | undefined | false;
type Props = Record<string, unknown>;

/** Tiny element builder: `h('button', { class: 'x', onclick: fn }, 'Text')`. */
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Props = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v as EventListener);
    else if (k === 'class') el.className = String(v);
    else if (k === 'value') (el as HTMLInputElement).value = String(v);
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  el.append(...children.filter((c): c is Node | string => c !== null && c !== undefined && c !== false));
  return el;
}

/** Stroke icon from an SVG path. */
export function icon(path: string, box = '0 0 24 24'): SVGSVGElement {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', box);
  svg.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  p.setAttribute('d', path);
  svg.append(p);
  return svg;
}

export const ICONS = {
  share: 'M12 15V3M7.5 7.5L12 3l4.5 4.5M5 12v8h14v-8',
  view: 'M2 12C5 7 8.3 4.8 12 4.8S19 7 22 12C19 17 15.7 19.2 12 19.2S5 17 2 12ZM12 8.8a3.2 3.2 0 1 0 .01 0Z',
  airflow: 'M3 8h10a2.6 2.6 0 1 0-2.4-3.6M3 12h15a2.6 2.6 0 1 1-2.4 3.6M3 16h7a2.4 2.4 0 1 1-2.2 3.4',
  star: 'M12 21s7-6.3 7-11.5a7 7 0 0 0-14 0C5 14.7 12 21 12 21zM12 7l.9 1.8 2 .3-1.45 1.4.35 2L12 11.55l-1.8.95.35-2L9.1 9.1l2-.3z',
  search: 'M10.5 4a6.5 6.5 0 1 0 .01 0ZM15.5 15.5L21 21',
  favourite: 'M12 3.6l2.6 5.3 5.8.8-4.2 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8L3.6 9.7l5.8-.8z',
  map: 'M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2zM9 4v14M15 6v14',
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  locate: 'M12 8a4 4 0 1 0 .01 0ZM12 2v4M12 18v4M2 12h4M18 12h4',
  pause: 'M8 5v14M16 5v14',
  gear: 'M10.1 5.3L10.3 2.3L13.7 2.3L13.9 5.3L15.5 5.9L17.7 4.0L20.0 6.3L18.1 8.5L18.7 10.1L21.7 10.3L21.7 13.7L18.7 13.9L18.1 15.5L20.0 17.7L17.7 20.0L15.5 18.1L13.9 18.7L13.7 21.7L10.3 21.7L10.1 18.7L8.5 18.1L6.3 20.0L4.0 17.7L5.9 15.5L5.3 13.9L2.3 13.7L2.3 10.3L5.3 10.1L5.9 8.5L4.0 6.3L6.3 4.0L8.5 5.9ZM12 8.8a3.2 3.2 0 1 0 .01 0Z',
  dice: 'M5 5h14v14H5zM9 9v.01M15 15v.01M15 9v.01M9 15v.01M12 12v.01',
  arrow: 'M12 3l6 17-6-4-6 4z',
  back: 'M15 5l-7 7 7 7',
  next: 'M9 5l7 7-7 7',
  close: 'M6 6l12 12M18 6L6 18',
};
