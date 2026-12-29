// Zustand der App und Helfer, die alle Ansichten brauchen
import { isValidTimeZone } from './praytimes.js';
import { hijriParts } from './hijri.js';
import { loadLocal, saveLocal, sanitize, DEFAULTS } from './store.js';
import { t, AR, COMMA, LANG, LOCALE } from './i18n.js';
export { t, AR, COMMA, LANG, LOCALE };

export const $ = (s, el = document) => el.querySelector(s);
export const $$ = (s, el = document) => [...el.querySelectorAll(s)];
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
/** Nur schreiben, wenn sich etwas ändert – so bleiben Fokus und Tippen auf Knöpfe ungestört. */
export function setHTML(el, html) { if (el._html !== html) { el._html = html; el.innerHTML = html; } }
export function setText(el, text) { if (el.textContent !== text) el.textContent = text; }

// name: in der gewählten Sprache, ar: arabisch (steht als Zierde daneben), about: Erklärung
const info = (name, ar, about) => ({ name: AR ? ar : t(name), ar, about: t(about) });
export const INFO = {
  fajr: info('Fajr', 'الفجر', 'Morgengebet'), sunrise: info('Shuruq', 'الشروق', 'Sonnenaufgang'), dhuhr: info('Dhuhr', 'الظهر', 'Mittagsgebet'),
  asr: info('Asr', 'العصر', 'Nachmittagsgebet'), maghrib: info('Maghrib', 'المغرب', 'Abendgebet'), isha: info('Isha', 'العشاء', 'Nachtgebet'),
};
export const MODES = {
  athan: { icon: 'i-athan', name: t('Athan'), text: t('Mitteilung und Athan') },
  notify: { icon: 'i-notify', name: t('Nur Hinweis'), text: t('Mitteilung ohne Athan') },
  off: { icon: 'i-off', name: t('Aus'), text: t('Keine Mitteilung') },
};

export const app = {
  S: loadLocal(),       // Einstellungen
  voices: [],           // Katalog aus muezzins.json
  hasCustom: false,     // eigene Aufnahme vorhanden
  praying: false,       // Gebets-Bildschirm offen: der Athan spielt dann nicht dazwischen
  installedAt: 0,       // seit wann diese Version hier läuft
  desktop: { playing: null, autostart: false, version: '' },
};

const listeners = new Set();
/** fn(change) nach jeder Änderung der Einstellungen */
export const onCommit = (fn) => listeners.add(fn);
export function commit(change = {}) {
  app.S = sanitize({ ...app.S, ...change });
  saveLocal(app.S);
  for (const fn of listeners) fn(change);
}
export function replaceSettings(s) { app.S = sanitize(s); saveLocal(app.S); }

// ---------------- Zeit ----------------
export const tz = () => (app.S.location?.tz && isValidTimeZone(app.S.location.tz) ? app.S.location.tz : Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC');
const fmtCache = new Map();
export function fmtTime(epoch) {
  if (!isFinite(epoch)) return '—';
  const key = tz() + app.S.clock;
  let f = fmtCache.get(key);
  if (!f) { f = new Intl.DateTimeFormat(LOCALE, { timeZone: tz(), hour: '2-digit', minute: '2-digit', hourCycle: app.S.clock === '12' ? 'h12' : 'h23' }); fmtCache.set(key, f); }
  return f.format(epoch);
}
export const hijriAdj = () => app.S.hijriAdj;
export function hijri(epoch, opts, locale = LANG) {
  try { return new Intl.DateTimeFormat(`${locale === 'en' ? 'en-GB' : locale}-u-ca-islamic-umalqura-nu-latn`, { timeZone: tz(), ...opts }).format(epoch + hijriAdj() * 86400000); } catch { return ''; }
}
export const isRamadanDay = (epoch) => !!app.S.location && hijriParts(epoch, tz(), hijriAdj()).m === 9;
export const isFriday = (date) => new Date(Date.UTC(date.y, date.m - 1, date.d)).getUTCDay() === 5;
export const dayStr = (d) => `${d.y}-${String(d.m).padStart(2, '0')}-${String(d.d).padStart(2, '0')}`;
export function hms(ms) {
  const s = Math.max(0, Math.round(ms / 1000));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60;
  return `${h}:${String(m).padStart(2, '0')}:${String(x).padStart(2, '0')}`;
}

// ---------------- Stimmen ----------------
/** Katalog aus muezzins.json in der gewählten Sprache (region bleibt: danach wird gruppiert) */
export const localVoices = (list) => list.map((v) => ({ ...v, name: AR && v.ar ? v.ar : t(v.name), place: t(v.place) }));
export const BUILTIN = [{ id: 'chime', name: t('Sanfter Gong'), ar: '', place: t('Geht immer, auch ohne Internet'), region: '' }];
export const voiceById = (id) => app.voices.find((v) => v.id === id) || BUILTIN.find((v) => v.id === id) || (id === 'custom' ? { id: 'custom', name: t('Eigene Aufnahme'), place: t('Von diesem Gerät') } : null);
export function voiceFor(prayer, at = Date.now(), { ramadan = true } = {}) {
  const S = app.S;
  if (prayer !== 'fajr') return S.voice;
  // Ramadan: zum Fajr der Fajr-Athan mit Dua (Standard: Mishary Alafasy), außer „Wie sonst“ ist gewählt
  if (ramadan && S.ramadanFajr !== 'off' && voiceById(S.ramadanFajr) && isRamadanDay(at)) return S.ramadanFajr;
  if (S.fajrVoice && S.fajrVoice !== 'auto') return S.fajrVoice;
  return voiceById(S.voice)?.fajr || S.voice;
}
// Ton für Mitteilungen auf dem iPhone (Bark): eine eigene Aufnahme liegt nur auf dem Gerät → Standardstimme
export const soundFor = (prayer, opts) => { const id = voiceFor(prayer, Date.now(), opts); return id === 'custom' || id === 'chime' ? DEFAULTS.voice : id; };
/** Einstellungen für den Server: der gewohnte Fajr-Ton und der für Ramadan getrennt – er entscheidet nach dem Datum. */
export const pushSettings = () => ({
  ...app.S, pray: undefined, sound: { fajr: soundFor('fajr', { ramadan: false }), other: soundFor('dhuhr'), ramadanFajr: app.S.ramadanFajr },
});

// ---------------- Kurze Meldung ----------------
export function toast(msg, ms = 2800) {
  const t = $('#toast');
  // liegt ein Dialog offen, gehört die Meldung hinein – sonst läge sie dahinter
  ($$('dialog[open]').pop() || document.body).append(t);
  t.textContent = msg; t.hidden = false;
  clearTimeout(toast.timer); toast.timer = setTimeout(() => { t.hidden = true; document.body.append(t); }, ms);
}

// ---------------- Dialoge (Handy: von unten, Computer: mittig) ----------------
export function openSheet(dlg) {
  if (dlg.open) return;
  dlg.showModal();
  dlg.scrollTop = 0;
}
export function closeSheet(dlg) { if (dlg.open) dlg.close(); }
/** Schließen über ✕ und durch Tippen neben den Dialog */
export function bindSheet(dlg, onClose) {
  dlg.addEventListener('click', (e) => { if (e.target === dlg || e.target.closest('[data-close]')) closeSheet(dlg); });
  if (onClose) dlg.addEventListener('close', onClose);
}
