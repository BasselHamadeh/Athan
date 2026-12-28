// Gemeinsamer Kern für Push-Server (Node) und Cloudflare Worker – ohne Abhängigkeiten,
// nur Web-Standards (läuft in Node 18+ und in Workers).
import { upcomingEvents, isValidTimeZone, METHODS, PRAYERS } from '../web/js/praytimes.js';
import catalog from '../web/muezzins.json' with { type: 'json' };

export const INFO = {
  fajr: ['Fajr', 'الفجر'], sunrise: ['Shuruq', 'الشروق'], dhuhr: ['Dhuhr', 'الظهر'],
  asr: ['Asr', 'العصر'], maghrib: ['Maghrib', 'المغرب'], isha: ['Isha', 'العشاء'],
};

// Texte der Mitteilungen in der Sprache, die in der App gewählt ist (gleicher Wortlaut wie web/js/text-*.js)
const TEXTS = {
  de: { sunrise: (n, ar) => `Sonnenaufgang (${ar})`, time: (n, ar) => `Zeit für ${n} (${ar})`, iftar: (n, ar) => `Iftar: Zeit für ${n} (${ar})`, suhoor: (n, ar) => `Suhoor endet: Zeit für ${n} (${ar})`, pre: (n, m) => `${n} in ${m} Minuten`, at: (t) => `Um ${t}` },
  en: { sunrise: (n, ar) => `Sunrise (${ar})`, time: (n, ar) => `Time for ${n} (${ar})`, iftar: (n, ar) => `Iftar: time for ${n} (${ar})`, suhoor: (n, ar) => `Suhoor ends: time for ${n} (${ar})`, pre: (n, m) => `${n} in ${m} minutes`, at: (t) => `At ${t}` },
  ar: { sunrise: (n, ar) => ar, time: (n, ar) => `حان وقت صلاة ${ar}`, iftar: (n, ar) => `الإفطار: حان وقت صلاة ${ar}`, suhoor: (n, ar) => `انتهى السحور: حان وقت صلاة ${ar}`, pre: (n, m) => `${n} بعد ${m} ${m <= 10 ? 'دقائق' : 'دقيقة'}`, at: (t) => `الساعة ${t}` },
};
const LOCALES = { de: 'de-DE', en: 'en-GB', ar: 'ar-u-ca-gregory-nu-latn' };
const textsOf = (settings) => TEXTS[settings.lang] || TEXTS.de;
const nameIn = (settings, prayer) => (settings.lang === 'ar' ? INFO[prayer][1] : settings.lang === 'en' && prayer === 'sunrise' ? 'Sunrise' : INFO[prayer][0]);

// Nur echte Push-Dienste der Browser-Hersteller – verhindert, dass der Server beliebige Adressen anfragt.
const PUSH_HOSTS = [
  /(^|\.)push\.apple\.com$/,
  /^fcm\.googleapis\.com$/,
  /^android\.googleapis\.com$/,
  /(^|\.)notify\.windows\.com$/,
  /(^|\.)push\.services\.mozilla\.com$/,
];

function b64uLength(s) {
  if (!/^[A-Za-z0-9_-]+={0,2}$/.test(s)) return -1;
  try { return atob(s.replace(/-/g, '+').replace(/_/g, '/').replace(/=+$/, '') + '='.repeat((4 - (s.replace(/=+$/, '').length % 4)) % 4)).length; } catch { return -1; }
}

export function cleanSubscription(sub, allowAnyEndpoint = false) {
  let ep;
  try { ep = new URL(String(sub?.endpoint || '')); } catch { throw httpError(400, 'Endpoint ungültig'); }
  if (!allowAnyEndpoint) {
    if (ep.protocol !== 'https:') throw httpError(400, 'Endpoint muss https sein');
    if (!PUSH_HOSTS.some((r) => r.test(ep.hostname))) throw httpError(400, 'Unbekannter Push-Dienst');
  }
  const p256dh = String(sub.keys?.p256dh || ''), auth = String(sub.keys?.auth || '');
  if (b64uLength(p256dh) !== 65 || b64uLength(auth) < 16) throw httpError(400, 'Schlüssel ungültig');
  return { endpoint: ep.href, keys: { p256dh, auth } };
}

export function cleanSettings(s) {
  const l = s?.location;
  const lat = +l?.lat, lon = +l?.lon;
  if (!(lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180)) throw httpError(400, 'Ort fehlt');
  const tz = isValidTimeZone(String(l.tz)) ? String(l.tz) : 'UTC';
  const c = s.calc || {};
  const numIn = (v, lo, hi, d) => (Number.isFinite(+v) ? Math.min(hi, Math.max(lo, +v)) : d);
  const calc = {
    method: Object.hasOwn(METHODS, c.method) ? c.method : 'MWL',
    asr: c.asr === 'hanafi' ? 'hanafi' : 'standard',
    highLat: ['angle', 'seventh', 'middle', 'none'].includes(c.highLat) ? c.highLat : 'angle',
    adjust: Object.fromEntries(PRAYERS.map((k) => [k, Math.round(numIn(c.adjust?.[k], -60, 60, 0))])),
    custom: { fajr: numIn(c.custom?.fajr, 5, 25, 18), isha: numIn(c.custom?.isha, 5, 25, 17), ishaMin: numIn(c.custom?.ishaMin, 0, 180, 0), maghribMin: numIn(c.custom?.maghribMin, 0, 60, 0) },
  };
  const modes = Object.fromEntries(PRAYERS.map((k) => [k, ['athan', 'notify', 'off'].includes(s.modes?.[k]) ? s.modes[k] : 'off']));
  const soundId = (v) => (typeof v === 'string' && /^[a-z0-9_]{1,40}$/.test(v) ? v : 'makkah_mulla');
  const barkKey = typeof s.bark?.key === 'string' && /^[A-Za-z0-9]{8,64}$/.test(s.bark.key) ? s.bark.key : '';
  return {
    location: { name: String(l.name || '').replace(/[\u0000-\u001f<>]/g, '').slice(0, 80), lat, lon, tz },
    calc, modes, pre: [0, 5, 10, 15, 20, 30].includes(+s.pre) ? +s.pre : 0, clock: s.clock === '12' ? '12' : '24', lang: Object.hasOwn(TEXTS, s.lang) ? s.lang : 'de',
    hijriAdj: [-1, 0, 1].includes(+s.hijriAdj) ? +s.hijriAdj : 0,
    // ramadanFajr: im Ramadan zum Fajr (Standard: Fajr-Athan mit Dua von Mishary Alafasy); null = wie sonst
    sound: {
      fajr: soundId(s.sound?.fajr), other: soundId(s.sound?.other),
      ramadanFajr: s.sound?.ramadanFajr === 'off' || s.sound?.ramadanFajr === null ? null : soundId(s.sound?.ramadanFajr || 'mishary_fajr'),
    },
    volume: Math.round(numIn(s.volume, 0, 1, 0.9) * 100) / 100,
    // volume: Lautstärke des Athan-Tons, wenn er auch bei „Lautlos“ läuten soll (1–10; ältere Apps: allgemeine Lautstärke)
    // dua: nach dem Athan-Ton folgt die Dua als zweiter Ton
    bark: barkKey ? { key: barkKey, critical: s.bark.critical === true, dua: s.bark.dua === true, volume: Math.round(numIn(s.bark.volume ?? numIn(s.volume, 0, 1, 0.9) * 10, 1, 10, 8)) } : null,
  };
}

/**
 * Pro Empfänger genau ein Abo – sonst kämen Mitteilungen doppelt:
 * - pro Gerät (Kennung der App-Installation) nur das neueste Abo,
 * - pro Bark-Schlüssel (= ein iPhone) nur das neueste Abo. Ältere Abos mit demselben Schlüssel stammen
 *   von früheren Installationen (z. B. App neu zum Home-Bildschirm hinzugefügt) und würden über Bark
 *   weiter läuten, weil Bark nie „abgelaufen“ meldet.
 */
export function normalizeSubs(subs) {
  // neueste zuerst; bei gleicher Zeit gilt der spätere Eintrag als neuer
  const newest = subs.map((s, i) => [s, i]).sort((a, b) => (b[0].updated || 0) - (a[0].updated || 0) || b[1] - a[1]).map(([s]) => s);
  const devices = new Set(), barks = new Set(), keep = new Set();
  for (const s of newest) {
    const key = s.settings?.bark?.key;
    if ((s.device && devices.has(s.device)) || (key && barks.has(key))) continue;
    if (s.device) devices.add(s.device);
    if (key) barks.add(key);
    keep.add(s);
  }
  const changed = keep.size !== subs.length;
  return { subs: changed ? subs.filter((s) => keep.has(s)) : subs, changed };
}

/** Kalendertag (am Ort) als Schlüssel, z. B. 2026-11-30 */
export const dayKey = (d) => `${d.y}-${String(d.m).padStart(2, '0')}-${String(d.d).padStart(2, '0')}`;

// iPhone: Bark (kostenlose App) spielt den Athan als Mitteilungston – auch bei gesperrtem Bildschirm.
// iOS erlaubt dafür höchstens 30 s, darum die ersten Verse als .caf (siehe scripts/athan-sounds.mjs).
export const BARK_URL = 'https://api.day.app/push';
const toneOf = (settings, data) => (data.prayer === 'fajr' ? (data.ramadan && settings.sound?.ramadanFajr) || settings.sound?.fajr : settings.sound?.other);

// Dua nach dem Athan-Ton: Beide Töne zusammen wären zu lang (iOS: 30 s). Darum kommt sie als zweiter Ton, sobald der
// erste zu Ende ist – unter derselben Kennung, in der Mitteilungszentrale bleibt es also eine Mitteilung.
const TONES = new Map(catalog.voices.map((v) => [v.id, v.clip ? Math.min(29.2, v.clip[1] - v.clip[0]) : 28.5])); // Sekunden, siehe scripts/athan-sounds.mjs
const DUA = 'اللَّهُمَّ رَبَّ هَذِهِ الدَّعْوَةِ التَّامَّةِ، وَالصَّلَاةِ الْقَائِمَةِ، آتِ مُحَمَّدًا الْوَسِيلَةَ وَالْفَضِيلَةَ، وَابْعَثْهُ مَقَامًا مَحْمُودًا الَّذِي وَعَدْتَهُ';
/** ms zwischen Athan-Ton und Dua-Ton (0 = keiner) */
export const duaDelay = (settings, data) => (settings.bark?.dua && data.athan && !data.dua ? Math.round((TONES.get(toneOf(settings, data)) ?? 28.5) + 4) * 1000 : 0);
export const duaData = (data) => ({ ...data, body: `${data.body}\n${DUA}`, dua: true });

export function barkPayload(settings, data, origin) {
  const b = settings.bark;
  const athan = data.athan === true;
  const voice = data.dua ? 'dua' : toneOf(settings, data);
  const p = {
    device_key: b.key, title: data.title, body: data.body, group: 'Athan',
    // gleiche ID für dasselbe Gebet am selben Tag → eine zweite Zustellung ersetzt die erste statt sie zu verdoppeln
    icon: `${origin}/icons/${data.ramadan ? 'icon-ramadan-192' : 'icon-192'}.png`, id: String(data.tag || Date.now()).replace(/[^\w-]/g, '').slice(0, 64),
    level: athan ? (b.critical ? 'critical' : 'timeSensitive') : (data.prayer ? 'timeSensitive' : 'active'),
  };
  if (athan) {
    p.image = `${origin}/img/makkah.jpg`; // Mekka-Bild in der Mitteilung (auch auf dem Sperrbildschirm)
    p.soundUrl = `${origin}/sounds/${/^[a-z0-9_]{1,40}$/.test(voice || '') ? voice : 'makkah_mulla'}.caf`;
    p.sound = data.dua ? 'dua' : 'athan'; // in Bark unter „Custom Sounds“ importierter Ton – falls soundUrl nicht geht
    if (b.critical) p.volume = b.volume || 8;
  }
  return p;
}

export async function subId(endpoint) {
  const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(endpoint)));
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 32);
}

const fmtCache = new Map();
export function fmtTime(epoch, tz, clock, lang = 'de') {
  const k = tz + clock + lang;
  let f = fmtCache.get(k);
  if (!f) { f = new Intl.DateTimeFormat(LOCALES[lang] || LOCALES.de, { timeZone: tz, hour: '2-digit', minute: '2-digit', hourCycle: clock === '12' ? 'h12' : 'h23' }); fmtCache.set(k, f); }
  return f.format(epoch);
}
const hijriCache = new Map();
function hijriMonth(epoch, tz, adj) {
  let f = hijriCache.get(tz);
  if (f === undefined) {
    try { f = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura-nu-latn', { timeZone: tz, month: 'numeric' }); } catch { f = null; }
    hijriCache.set(tz, f);
  }
  return f ? +f.format(epoch + (adj || 0) * 86400000) : 0;
}

/** Was das iPhone-Widget braucht (nichts weiter). */
export function widgetSettings(s) {
  const { location: l, calc, clock, hijriAdj, lang } = s;
  return { name: l.name, lat: l.lat, lon: l.lon, tz: l.tz, calc, clock, hijriAdj, lang: lang || 'de' };
}

/** Mitteilung zur Gebetszeit – gleiche Form für echte Gebete und den Test. */
export function prayerData(settings, e, mode = 'athan') {
  const { location, clock } = settings;
  const T = textsOf(settings), name = nameIn(settings, e.prayer), ar = INFO[e.prayer][1]; // freitags ebenfalls „Dhuhr“
  const ramadan = hijriMonth(e.at, location.tz, settings.hijriAdj) === 9;
  const kind = e.prayer === 'sunrise' ? 'sunrise' : ramadan && e.prayer === 'maghrib' ? 'iftar' : ramadan && e.prayer === 'fajr' ? 'suhoor' : 'time';
  return {
    title: T[kind](name, ar), body: `${fmtTime(e.at, location.tz, clock, settings.lang)} · ${location.name}`, tag: `athan-${e.date ? dayKey(e.date) : e.at}-${e.prayer}`, prayer: e.prayer, at: e.at,
    athan: mode === 'athan' && e.prayer !== 'sunrise', url: './#heute', ...(ramadan ? { ramadan: true } : {}),
  };
}

/** Test: sieht aus und klingt wie das nächste echte Gebet (mit Athan). */
export function testData(settings, now = Date.now()) {
  let e = null;
  try { e = upcomingEvents(settings.location, settings.calc, now, 2).find((x) => x.prayer !== 'sunrise'); } catch { /* unten */ }
  e ||= { prayer: 'maghrib', at: now };
  const d = prayerData(settings, e, 'athan');
  return { ...d, tag: `test-${now}`, at: now, test: true };
}

/** Empfänger einer Mitteilung: ein iPhone mit Bark, ein Gerät oder (ohne Kennung) das Push-Abo selbst. */
export const destOf = (s) => (s.settings.bark ? `bark:${s.settings.bark.key}` : s.device ? `dev:${s.device}` : `push:${s.id}`);

/** Nächste fällige Mitteilung nach `after`: { at, prayer, pre } – für den Wecker des Servers und die Anzeige in der App. */
export function nextMessage(settings, after) {
  const { location, calc, modes, pre } = settings;
  let events;
  try { events = upcomingEvents(location, calc, after, 2); } catch { return null; }
  let best = null;
  const take = (at, prayer, isPre) => { if (at > after && (!best || at < best.at)) best = { at, prayer, pre: isPre }; };
  for (const e of events) {
    if (!modes[e.prayer] || modes[e.prayer] === 'off') continue;
    if (pre > 0) take(e.at - pre * 60000, e.prayer, true);
    take(e.at, e.prayer, false);
  }
  return best;
}

/** Alle Benachrichtigungen, deren Zeitpunkt in (from, to] liegt (at = wann sie fällig sind). */
export function messagesFor(settings, from, to) {
  const { location, calc, modes, pre, clock } = settings;
  let events;
  try { events = upcomingEvents(location, calc, from - 60000, 1); } catch { return []; }
  const out = [];
  for (const e of events) {
    const mode = modes[e.prayer];
    if (!mode || mode === 'off') continue;
    const day = dayKey(e.date);
    // 8 Std. gültig: ist das Handy offline (z. B. Flugmodus), kommt die Mitteilung, sobald es wieder online ist
    if (e.at > from && e.at <= to) out.push({ key: `${e.prayer}:${day}`, at: e.at, ttl: 8 * 3600, data: prayerData(settings, e, mode) });
    if (pre > 0) {
      const p = e.at - pre * 60000;
      if (p > from && p <= to) {
        const T = textsOf(settings), when = fmtTime(e.at, location.tz, clock, settings.lang);
        out.push({ key: `pre:${e.prayer}:${day}`, at: p, ttl: pre * 60, data: { title: T.pre(nameIn(settings, e.prayer), pre), body: `${T.at(when)} · ${location.name}`, tag: `pre-${day}-${e.prayer}`, url: './#heute' } });
      }
    }
  }
  return out;
}

export function httpError(status, message) {
  const e = new Error(message);
  e.status = status;
  return e;
}

export function isAudio(b) {
  if (!b || b.length < 12) return false;
  const t = (a, z) => String.fromCharCode(...b.subarray(a, z));
  return t(0, 3) === 'ID3' || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0) || t(4, 8) === 'ftyp' || t(0, 4) === 'OggS' || t(0, 4) === 'RIFF';
}
