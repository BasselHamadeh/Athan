// Sprache der Oberfläche: Deutsch steht im Quelltext, Englisch und Arabisch in text-en.js / text-ar.js (Schlüssel = deutscher Text).
// Gewechselt wird mit einem Neuladen der Seite – so passt danach wirklich alles zusammen.
import { loadLocal } from './store.js';

export const LANGS = [['de', 'Deutsch'], ['en', 'English'], ['ar', 'العربية']];
export const LANG = loadLocal().lang;
export const AR = LANG === 'ar';
export const COMMA = AR ? '، ' : ', '; // zwischen aufgezählten Dingen
/** Für Datum, Uhrzeit und Zahlen – Ziffern in jeder Sprache 0–9 */
export const LOCALE = { de: 'de-DE', en: 'en-GB', ar: 'ar-u-ca-gregory-nu-latn' }[LANG];

let dict = {};
if (LANG !== 'de') {
  try { dict = (await (LANG === 'en' ? import('./text-en.js') : import('./text-ar.js'))).default; } catch (e) { console.warn('Sprache', e); }
}
/** Text in der gewählten Sprache; {name} wird ersetzt. Ein Eintrag kann eine Funktion sein (Mehrzahl). */
export function t(key, vars) {
  let s = dict[key] ?? key;
  if (typeof s === 'function') s = s(vars);
  return vars ? s.replace(/\{(\w+)\}/g, (m, k) => vars[k] ?? m) : s;
}

export const tidyKey = (s) => s.replace(/\s+/g, ' ').trim();
const LETTERS = /[A-Za-zÄÖÜäöüß]{2}/, ATTRS = ['aria-label', 'placeholder', 'title', 'alt'];
/** Alles übersetzen, was fest in index.html steht. data-t: der ganze Inhalt ist ein Satz (mit <b>, <a> …). */
export function translatePage(root = document) {
  document.documentElement.lang = LANG;
  document.documentElement.dir = AR ? 'rtl' : 'ltr';
  if (LANG === 'de') return;
  for (const el of root.querySelectorAll('[data-t]')) el.innerHTML = t(tidyKey(el.innerHTML));
  const walk = document.createTreeWalker(root.body, NodeFilter.SHOW_TEXT);
  while (walk.nextNode()) {
    const n = walk.currentNode, key = tidyKey(n.data), own = n.parentElement.closest('[data-t], [lang], script, style, noscript');
    if (LETTERS.test(key) && (!own || own === document.documentElement)) n.data = n.data.replace(n.data.trim(), t(key));
  }
  for (const a of ATTRS) for (const el of root.querySelectorAll(`[${a}]`)) { const v = el.getAttribute(a); if (LETTERS.test(v)) el.setAttribute(a, t(tidyKey(v))); }
}
