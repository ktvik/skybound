/**
 * Translations are discovered automatically from every `locales/<lang>.json`
 * in the source tree, so each craft or landscape can carry its own texts.
 * To add a language, add `src/i18n/locales/<lang>.json`; it may hold every key,
 * or modules can bring their own file. Missing keys fall back to English.
 */
type Dictionary = Record<string, string>;
const FALLBACK = 'en';

const files = import.meta.glob<Dictionary>('/src/**/locales/*.json', { eager: true, import: 'default' });
const dictionaries = new Map<string, Dictionary>();
// Module files first, the central file last, so a central file can override.
const paths = Object.keys(files).sort((a, b) => Number(a.startsWith('/src/i18n/')) - Number(b.startsWith('/src/i18n/')));
for (const path of paths) {
  const lang = path.slice(path.lastIndexOf('/') + 1, -5);
  dictionaries.set(lang, { ...dictionaries.get(lang), ...files[path] });
}

let current = FALLBACK;

/** Languages with a display name, i.e. those with a central locale file. */
export const languages = [...dictionaries]
  .filter(([, d]) => d['language.name'])
  .map(([id, d]) => ({ id, name: d['language.name']! }));

export function detectLanguage(): string {
  for (const tag of navigator.languages ?? [navigator.language]) {
    const base = tag.toLowerCase().split('-')[0]!;
    const id = base === 'nb' || base === 'nn' ? 'no' : base;
    if (languages.some((l) => l.id === id)) return id;
  }
  return FALLBACK;
}

export function setLanguage(id: string): void {
  current = dictionaries.has(id) ? id : FALLBACK;
  document.documentElement.lang = current;
}

/** Translate a key, replacing `{name}` placeholders. */
export function t(key: string, params?: Record<string, string | number>): string {
  const text = dictionaries.get(current)?.[key] ?? dictionaries.get(FALLBACK)?.[key] ?? key;
  return params ? text.replace(/\{(\w+)\}/g, (m, k: string) => String(params[k] ?? m)) : text;
}

export const formatNumber = (v: number, digits = 0): string =>
  new Intl.NumberFormat(current, { maximumFractionDigits: digits, minimumFractionDigits: digits }).format(v);
