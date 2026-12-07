// Einstellungen – lokal im Browser (und in der Windows-App zusätzlich in %APPDATA%)
import { DEFAULT_CALC } from './praytimes.js';

const KEY = 'athan.settings.v1';

export const DEFAULTS = {
  location: null,            // { name, region, country, cc, lat, lon, tz }
  calc: structuredClone(DEFAULT_CALC),
  methodAuto: true,          // Methode passend zum Land vorschlagen
  voice: 'makkah_mulla',
  fajrVoice: 'auto',         // 'auto' = passender Fajr-Athan zur Stimme
  ramadanFajr: 'mishary_fajr', // im Ramadan zum Fajr: Fajr-Athan mit Dua von Mishary Alafasy ('off' = wie sonst)
  duaAfterAthan: false,
  volume: 0.9,
  modes: { fajr: 'athan', sunrise: 'off', dhuhr: 'athan', asr: 'athan', maghrib: 'athan', isha: 'athan' },
  pre: 0,                    // Minuten vorher erinnern
  clock: '24',
  openOnAthan: true,         // nur Windows: Fenster öffnet sich zum Athan
  v: 3,                      // Stand der Einstellungen (2: Fenster zum Athan an, 3: Ramadan-Fajr mit Dua)
  hijriAdj: 0,               // Hidschri-Datum: -1, 0, +1 Tag
  athanLength: 'full',       // 'full' = ganzer Athan, 'medium' = zwei Verse, 'short' = erster Vers (Atempause vor 30 s)
  bark: { key: '', critical: false }, // iPhone: Athan-Ton bei gesperrtem Bildschirm über die App Bark
};

/** Bark-Schlüssel aus dem eingefügten Text: Schlüssel, Link oder ganzer Befehl aus Bark („Copy“) – '' = ungültig. */
export function barkKey(input) {
  const s = String(input || '').trim();
  if (/^[A-Za-z0-9]{8,64}$/.test(s)) return s;
  const m = /https:\/\/api\.day\.app\/([A-Za-z0-9]{8,64})(?=[/?#\s"'\\]|$)/.exec(s) || /"device_key"\s*:\s*"([A-Za-z0-9]{8,64})"/.exec(s);
  return m ? m[1] : '';
}

function merge(base, over) {
  if (!over || typeof over !== 'object' || Array.isArray(over)) return structuredClone(base);
  const out = structuredClone(base);
  for (const [k, v] of Object.entries(over)) {
    if (v && typeof v === 'object' && !Array.isArray(v) && base[k] && typeof base[k] === 'object') out[k] = merge(base[k], v);
    else if (v !== undefined) out[k] = v;
  }
  return out;
}

export function sanitize(s) {
  const o = merge(DEFAULTS, s);
  if (typeof o.ramadanFajr !== 'string' || !/^[a-z0-9_]{1,40}$/.test(o.ramadanFajr)) o.ramadanFajr = DEFAULTS.ramadanFajr;
  if (o.location) {
    const l = o.location;
    const lat = +l.lat, lon = +l.lon;
    if (!(lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180)) o.location = null;
    else o.location = { name: String(l.name || '').slice(0, 80), region: String(l.region || '').slice(0, 80), country: String(l.country || '').slice(0, 60), cc: String(l.cc || '').slice(0, 2).toUpperCase(), lat, lon, tz: String(l.tz || 'UTC').slice(0, 64) };
  }
  o.volume = Math.min(1, Math.max(0, +o.volume || 0));
  o.pre = [0, 5, 10, 15, 20, 30].includes(+o.pre) ? +o.pre : 0;
  o.hijriAdj = [-1, 0, 1].includes(+o.hijriAdj) ? +o.hijriAdj : 0;
  if (!(+o.v >= 2)) { o.openOnAthan = true; o.v = 2; } // ältere Einstellungen: Fenster zum Athan einschalten
  if (!(+o.v >= 3)) { if (o.ramadanFajr === 'makkah_fajr') o.ramadanFajr = 'mishary_fajr'; o.v = 3; } // 1.9: Mekka war nur Vorgabe
  o.openOnAthan = o.openOnAthan !== false;
  o.duaAfterAthan = o.duaAfterAthan === true;
  o.athanLength = ['short', 'medium'].includes(o.athanLength) ? o.athanLength : 'full';
  o.bark = { key: barkKey(o.bark?.key), critical: o.bark?.critical === true };
  for (const k of Object.keys(DEFAULTS.modes)) if (!['athan', 'notify', 'off'].includes(o.modes[k])) o.modes[k] = DEFAULTS.modes[k];
  for (const k of Object.keys(DEFAULT_CALC.adjust)) o.calc.adjust[k] = Math.max(-60, Math.min(60, Math.round(+o.calc.adjust[k] || 0)));
  return o;
}

export function loadLocal() {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || 'null');
    const s = sanitize(raw);
    if (raw && raw.v !== s.v) saveLocal(s); // nachgezogene ältere Einstellungen gleich speichern
    return s;
  } catch { return sanitize(null); }
}
export function saveLocal(s) {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* privater Modus */ }
}
