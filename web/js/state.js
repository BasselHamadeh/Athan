// Zustand der App und Helfer, die alle Ansichten brauchen
import { isValidTimeZone } from './praytimes.js';
import { hijriParts } from './hijri.js';
import { loadLocal, saveLocal, sanitize, DEFAULTS } from './store.js';

export const $ = (s, el = document) => el.querySelector(s);
export const $$ = (s, el = document) => [...el.querySelectorAll(s)];
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
/** Nur schreiben, wenn sich etwas ändert – so bleiben Fokus und Tippen auf Knöpfe ungestört. */
export function setHTML(el, html) { if (el._html !== html) { el._html = html; el.innerHTML = html; } }
export function setText(el, text) { if (el.textContent !== text) el.textContent = text; }

export const INFO = {
  fajr: { name: 'Fajr', ar: 'الفجر', de: 'Morgengebet' },
  sunrise: { name: 'Shuruq', ar: 'الشروق', de: 'Sonnenaufgang' },
  dhuhr: { name: 'Dhuhr', ar: 'الظهر', de: 'Mittagsgebet' },
  asr: { name: 'Asr', ar: 'العصر', de: 'Nachmittagsgebet' },
  maghrib: { name: 'Maghrib', ar: 'المغرب', de: 'Abendgebet' },
  isha: { name: 'Isha', ar: 'العشاء', de: 'Nachtgebet' },
};
export const MODES = {
  athan: { icon: 'i-athan', name: 'Athan', text: 'Mitteilung und Athan' },
  notify: { icon: 'i-notify', name: 'Nur Hinweis', text: 'Mitteilung ohne Athan' },
  off: { icon: 'i-off', name: 'Aus', text: 'Keine Mitteilung' },
};

export const app = {
  S: loadLocal(),       // Einstellungen
  voices: [],           // Katalog aus muezzins.json
  hasCustom: false,     // eigene Aufnahme vorhanden
  praying: false,       // Gebets-Bildschirm offen: der Athan spielt dann nicht dazwischen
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
  if (!f) { f = new Intl.DateTimeFormat('de-DE', { timeZone: tz(), hour: '2-digit', minute: '2-digit', hourCycle: app.S.clock === '12' ? 'h12' : 'h23' }); fmtCache.set(key, f); }
  return f.format(epoch);
}
export const hijriAdj = () => app.S.hijriAdj;
export function hijri(epoch, opts, locale = 'de') {
  try { return new Intl.DateTimeFormat(`${locale}-u-ca-islamic-umalqura-nu-latn`, { timeZone: tz(), ...opts }).format(epoch + hijriAdj() * 86400000); } catch { return ''; }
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
export const BUILTIN = [{ id: 'chime', name: 'Sanfter Gong', ar: '', place: 'Geht immer, auch ohne Internet', region: '' }];
export const voiceById = (id) => app.voices.find((v) => v.id === id) || BUILTIN.find((v) => v.id === id) || (id === 'custom' ? { id: 'custom', name: 'Eigene Aufnahme', place: 'Von diesem Gerät' } : null);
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
