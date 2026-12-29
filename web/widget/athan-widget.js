// Athan-Widget für Scriptable (iPhone) – Version 1.15.3
// https://github.com/BasselHamadeh/Athan · keine Werbung, kein Tracking, rechnet ohne Internet.
// Aktualisiert sich selbst und übernimmt Ort und Einstellungen aus der Athan-App.

const CONFIG = /*CONFIG*/{"name":"","lat":null,"lon":null,"tz":"","calc":{"method":"MWL","asr":"standard","highLat":"angle","adjust":{}},"clock":"24","hijriAdj":0}/*END*/;
const WIDGET_VERSION = '1.15.3';

// ---- praytimes.js ----
const M_praytimes = (() => {
// Gebetszeiten-Engine – astronomische Berechnung (nach dem PrayTimes.org-Verfahren)
// Läuft im Browser, im Service Worker und in Node (Push-Server). Keine Abhängigkeiten.

const KAABA = { lat: 21.422487, lon: 39.826206 };

// Berechnungsmethoden: Winkel in Grad, *_min = Minuten nach Maghrib/Sonnenuntergang
const METHODS = {
  MWL:       { name: 'Muslimische Weltliga', fajr: 18, isha: 17 },
  ISNA:      { name: 'ISNA (Nordamerika)', fajr: 15, isha: 15 },
  Egypt:     { name: 'Ägyptische Vermessungsbehörde', fajr: 19.5, isha: 17.5 },
  Makkah:    { name: 'Umm al-Qura (Mekka)', fajr: 18.5, isha_min: 90, ramadan_isha_min: 120 },
  Karachi:   { name: 'Universität Karachi', fajr: 18, isha: 18 },
  Turkey:    { name: 'Diyanet (Türkei)', fajr: 18, isha: 17, adjust: { sunrise: -7, dhuhr: 5, asr: 4, maghrib: 7 } },
  Dubai:     { name: 'Dubai (VAE)', fajr: 18.2, isha: 18.2, adjust: { sunrise: -3, dhuhr: 3, asr: 3, maghrib: 3 } },
  Kuwait:    { name: 'Kuwait', fajr: 18, isha: 17.5 },
  Qatar:     { name: 'Katar', fajr: 18, isha_min: 90 },
  Gulf:      { name: 'Golfregion', fajr: 19.5, isha_min: 90 },
  Singapore: { name: 'Singapur / Indonesien', fajr: 20, isha: 18 },
  JAKIM:     { name: 'JAKIM (Malaysia)', fajr: 20, isha: 18 },
  France:    { name: 'UOIF (Frankreich)', fajr: 12, isha: 12 },
  Russia:    { name: 'Russland (DUM)', fajr: 16, isha: 15 },
  Tehran:    { name: 'Teheran (Geophysik-Institut)', fajr: 17.7, isha: 14, maghrib: 4.5, midnight: 'jafari' },
  Jafari:    { name: 'Schiitisch (Ithna Ashari, Qom)', fajr: 16, isha: 14, maghrib: 4, midnight: 'jafari' },
  Custom:    { name: 'Eigene Winkel', fajr: 18, isha: 17 },
};

// Vorschlag je Land (ISO-Code), wenn der Nutzer die Methode nicht selbst gewählt hat
const COUNTRY_METHOD = {
  SA: 'Makkah', YE: 'Makkah',
  EG: 'Egypt', SY: 'Egypt', LB: 'Egypt', JO: 'Egypt', PS: 'Egypt', IQ: 'Egypt', SD: 'Egypt', LY: 'Egypt',
  TR: 'Turkey', AZ: 'Turkey',
  AE: 'Dubai', KW: 'Kuwait', QA: 'Qatar', BH: 'Gulf', OM: 'Gulf',
  PK: 'Karachi', IN: 'Karachi', BD: 'Karachi', AF: 'Karachi',
  US: 'ISNA', CA: 'ISNA',
  IR: 'Tehran', SG: 'Singapore', ID: 'Singapore', BN: 'Singapore', MY: 'JAKIM',
  FR: 'France', RU: 'Russia',
};
const HANAFI_COUNTRIES = new Set(['TR', 'PK', 'IN', 'BD', 'AF', 'AZ']);

function suggestMethod(countryCode) {
  const cc = (countryCode || '').toUpperCase();
  return { method: COUNTRY_METHOD[cc] || 'MWL', asr: HANAFI_COUNTRIES.has(cc) ? 'hanafi' : 'standard' };
}

const PRAYERS = ['fajr', 'sunrise', 'dhuhr', 'asr', 'maghrib', 'isha'];

const DEFAULT_CALC = {
  method: 'MWL',
  asr: 'standard',          // 'standard' (Schafii, Maliki, Hanbali) | 'hanafi'
  highLat: 'angle',         // 'angle' | 'seventh' | 'middle' | 'none'
  adjust: { fajr: 0, sunrise: 0, dhuhr: 0, asr: 0, maghrib: 0, isha: 0 },
  custom: { fajr: 18, isha: 17, ishaMin: 0, maghribMin: 0 },
};

// ---------- Mathematik ----------
const DEG = Math.PI / 180;
const dsin = (d) => Math.sin(d * DEG);
const dcos = (d) => Math.cos(d * DEG);
const dtan = (d) => Math.tan(d * DEG);
const darcsin = (x) => Math.asin(x) / DEG;
const darccos = (x) => Math.acos(x) / DEG;
const darctan2 = (y, x) => Math.atan2(y, x) / DEG;
const darccot = (x) => Math.atan(1 / x) / DEG;
const fix = (a, b) => { a = a - b * Math.floor(a / b); return a < 0 ? a + b : a; };
const fixAngle = (a) => fix(a, 360);
const fixHour = (a) => fix(a, 24);
const timeDiff = (t1, t2) => fixHour(t2 - t1);

function julian(y, m, d) {
  if (m <= 2) { y -= 1; m += 12; }
  const A = Math.floor(y / 100);
  const B = 2 - A + Math.floor(A / 4);
  return Math.floor(365.25 * (y + 4716)) + Math.floor(30.6001 * (m + 1)) + d + B - 1524.5;
}

function sunPosition(jd) {
  const D = jd - 2451545.0;
  const g = fixAngle(357.529 + 0.98560028 * D);
  const q = fixAngle(280.459 + 0.98564736 * D);
  const L = fixAngle(q + 1.915 * dsin(g) + 0.020 * dsin(2 * g));
  const e = 23.439 - 0.00000036 * D;
  const RA = darctan2(dcos(e) * dsin(L), dcos(L)) / 15;
  const eqt = q / 15 - fixHour(RA);
  const decl = darcsin(dsin(e) * dsin(L));
  return { decl, eqt };
}

// Tabellarischer (arithmetischer) Hidschri-Kalender – nur für die Ramadan-Regel von Umm al-Qura.
// Identisch implementiert in der Windows-App (Go), damit beide gleich rechnen.
function hijriArithmetic(y, m, d) {
  const jd = Math.floor(julian(y, m, d) + 0.5);
  const l0 = jd - 1948440 + 10632;
  const n = Math.floor((l0 - 1) / 10631);
  const l1 = l0 - 10631 * n + 354;
  const j = Math.floor((10985 - l1) / 5316) * Math.floor((50 * l1) / 17719) + Math.floor(l1 / 5670) * Math.floor((43 * l1) / 15238);
  const l2 = l1 - Math.floor((30 - j) / 15) * Math.floor((17719 * j) / 50) - Math.floor(j / 16) * Math.floor((15238 * j) / 43) + 29;
  const hm = Math.floor((24 * l2) / 709);
  const hd = l2 - Math.floor((709 * hm) / 24);
  const hy = 30 * n + j - 30;
  return { y: hy, m: hm, d: hd };
}

function resolveParams(calc, date) {
  const c = { ...DEFAULT_CALC, ...(calc || {}) };
  const m = METHODS[c.method] || METHODS.MWL;
  const p = {
    fajr: m.fajr, isha: m.isha ?? null, ishaMin: m.isha_min ?? null,
    maghrib: m.maghrib ?? null, maghribMin: null,
    midnight: m.midnight || 'standard',
    asrFactor: c.asr === 'hanafi' ? 2 : 1,
    highLat: c.highLat || 'angle',
    adjust: {},
  };
  if (c.method === 'Custom') {
    const cu = { ...DEFAULT_CALC.custom, ...(c.custom || {}) };
    p.fajr = num(cu.fajr, 18);
    if (num(cu.ishaMin, 0) > 0) { p.ishaMin = num(cu.ishaMin, 0); p.isha = null; } else { p.isha = num(cu.isha, 17); p.ishaMin = null; }
    if (num(cu.maghribMin, 0) > 0) p.maghribMin = num(cu.maghribMin, 0);
  }
  if (m.ramadan_isha_min && date && hijriArithmetic(date.y, date.m, date.d).m === 9) p.ishaMin = m.ramadan_isha_min;
  for (const k of PRAYERS) p.adjust[k] = num(m.adjust?.[k], 0) + num(c.adjust?.[k], 0);
  return p;
}
const num = (v, d) => (typeof v === 'number' && isFinite(v) ? v : (isFinite(parseFloat(v)) ? parseFloat(v) : d));

/**
 * Gebetszeiten für ein Kalenderdatum am Ort.
 * @param {{y:number,m:number,d:number}} date  lokales Datum am Ort
 * @param {{lat:number, lon:number}} coords
 * @returns Zeitpunkte als Epoch-Millisekunden (NaN, falls nicht bestimmbar)
 */
function computeDay(date, coords, calc) {
  const out = computeDayAt(date, coords.lat, coords.lon, calc);
  // Polartag/-nacht: kein Sonnenauf-/untergang → Zeiten der nächsten Breite (65°) verwenden
  if ((calc?.highLat ?? 'angle') !== 'none' && Math.abs(coords.lat) > 65 && (!isFinite(out.sunrise) || !isFinite(out.sunset))) {
    return computeDayAt(date, Math.sign(coords.lat) * 65, coords.lon, calc);
  }
  return out;
}

function computeDayAt(date, lat, lon, calc) {
  const { y, m, d } = date;
  const p = resolveParams(calc, date);
  const jDate = julian(y, m, d) - lon / (15 * 24);

  const midDay = (t) => fixHour(12 - sunPosition(jDate + t).eqt);
  const sunAngleTime = (angle, t, ccw) => {
    const decl = sunPosition(jDate + t).decl;
    const noon = midDay(t);
    const x = (-dsin(angle) - dsin(decl) * dsin(lat)) / (dcos(decl) * dcos(lat));
    if (!(x >= -1 && x <= 1)) return NaN;
    const T = darccos(x) / 15;
    return noon + (ccw ? -T : T);
  };
  const asrTime = (factor, t) => {
    const decl = sunPosition(jDate + t).decl;
    const angle = -darccot(factor + dtan(Math.abs(lat - decl)));
    return sunAngleTime(angle, t);
  };
  const riseSet = 0.833;

  const t = {
    fajr: sunAngleTime(p.fajr, 5 / 24, true),
    sunrise: sunAngleTime(riseSet, 6 / 24, true),
    dhuhr: midDay(12 / 24),
    asr: asrTime(p.asrFactor, 13 / 24),
    sunset: sunAngleTime(riseSet, 18 / 24),
    maghrib: p.maghrib != null ? sunAngleTime(p.maghrib, 18 / 24) : NaN,
    isha: p.isha != null ? sunAngleTime(p.isha, 18 / 24) : NaN,
  };
  // lokale Sonnenzeit → UTC-Stunden
  for (const k in t) t[k] += -lon / 15;
  if (p.maghrib == null) t.maghrib = t.sunset;

  // Regeln für hohe Breiten (z. B. Deutschland im Sommer)
  if (p.highLat !== 'none' && isFinite(t.sunrise) && isFinite(t.sunset)) {
    const night = timeDiff(t.sunset, t.sunrise);
    const portion = (angle) => {
      if (p.highLat === 'seventh') return night / 7;
      if (p.highLat === 'middle') return night / 2;
      return (angle / 60) * night;
    };
    const fp = portion(p.fajr);
    if (!isFinite(t.fajr) || timeDiff(t.fajr, t.sunrise) > fp) t.fajr = t.sunrise - fp;
    if (p.isha != null) {
      const ip = portion(p.isha);
      if (!isFinite(t.isha) || timeDiff(t.sunset, t.isha) > ip) t.isha = t.sunset + ip;
    }
    if (p.maghrib != null) {
      const mp = portion(p.maghrib);
      if (!isFinite(t.maghrib) || timeDiff(t.sunset, t.maghrib) > mp) t.maghrib = t.sunset + mp;
    }
  }
  if (p.maghribMin != null) t.maghrib = t.sunset + p.maghribMin / 60;
  if (p.ishaMin != null) t.isha = t.maghrib + p.ishaMin / 60;

  // Mitternacht & letztes Drittel (vor den Minutenkorrekturen, aus Sonnenuntergang)
  const nightEnd = p.midnight === 'jafari' ? t.fajr : t.sunrise;
  const nightLen = timeDiff(t.sunset, nightEnd);
  const midnight = t.sunset + nightLen / 2;
  const lastThird = t.sunset + (nightLen * 2) / 3;

  for (const k of PRAYERS) t[k] += (p.adjust[k] || 0) / 60;

  const base = Date.UTC(y, m - 1, d);
  const toEpoch = (h) => (isFinite(h) ? Math.round((base + h * 3600000) / 60000) * 60000 : NaN);
  const out = {};
  for (const k of PRAYERS) out[k] = toEpoch(t[k]);
  out.sunset = toEpoch(t.sunset);
  out.imsak = isFinite(out.fajr) ? out.fajr - 10 * 60000 : NaN;
  out.midnight = toEpoch(midnight);
  out.lastThird = toEpoch(lastThird);
  return out;
}

// ---------- Zeitzonen (über Intl, funktioniert für jeden IANA-Namen) ----------
const dtfCache = new Map();
function dtf(tz) {
  let f = dtfCache.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric',
      hour: 'numeric', minute: 'numeric', second: 'numeric', weekday: 'short',
    });
    dtfCache.set(tz, f);
  }
  return f;
}
function zonedParts(epoch, tz) {
  const parts = {};
  for (const p of dtf(tz).formatToParts(new Date(epoch))) parts[p.type] = p.value;
  return {
    y: +parts.year, m: +parts.month, d: +parts.day,
    h: +parts.hour % 24, min: +parts.minute, s: +parts.second, wd: parts.weekday,
  };
}
function isValidTimeZone(tz) {
  try { dtf(tz); return true; } catch { return false; }
}
function addDays({ y, m, d }, n) {
  const dt = new Date(Date.UTC(y, m - 1, d + n));
  return { y: dt.getUTCFullYear(), m: dt.getUTCMonth() + 1, d: dt.getUTCDate() };
}

/** Liste der kommenden Ereignisse (Gebete) ab `from` für `days` Tage am Ort. */
function upcomingEvents(location, calc, from = Date.now(), days = 2) {
  const tz = location.tz && isValidTimeZone(location.tz) ? location.tz : 'UTC';
  const today = zonedParts(from, tz);
  const ev = [];
  for (let i = -1; i <= days; i++) {
    const date = addDays(today, i);
    const t = computeDay(date, location, calc);
    for (const k of PRAYERS) if (isFinite(t[k])) ev.push({ prayer: k, at: t[k], date });
  }
  return ev.filter((e) => e.at >= from).sort((a, b) => a.at - b.at);
}

// ---------- Qibla ----------
function qiblaBearing(lat, lon) {
  const p1 = lat * DEG, p2 = KAABA.lat * DEG, dl = (KAABA.lon - lon) * DEG;
  const b = Math.atan2(Math.sin(dl) * Math.cos(p2), Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dl));
  return fixAngle(b / DEG);
}
function distanceToKaabaKm(lat, lon) {
  const R = 6371.0088;
  const p1 = lat * DEG, p2 = KAABA.lat * DEG;
  const dp = (KAABA.lat - lat) * DEG, dl = (KAABA.lon - lon) * DEG;
  const a = Math.sin(dp / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(a)));
}

// Sonnenhöhe (Grad) zu einem Zeitpunkt – für den Himmelsverlauf im UI
function sunAltitude(epoch, lat, lon) {
  const jd = epoch / 86400000 + 2440587.5;
  const { decl, eqt } = sunPosition(jd);
  const utcH = ((epoch / 3600000) % 24 + 24) % 24;
  const solarH = utcH + lon / 15 + eqt;
  const ha = (solarH - 12) * 15;
  return darcsin(dsin(lat) * dsin(decl) + dcos(lat) * dcos(decl) * dcos(ha));
}
return { KAABA, METHODS, suggestMethod, PRAYERS, DEFAULT_CALC, hijriArithmetic, computeDay, zonedParts, isValidTimeZone, addDays, upcomingEvents, qiblaBearing, distanceToKaabaKm, sunAltitude };
})();

// ---- hijri.js ----
const M_hijri = (() => {
// Islamischer Kalender (Umm al-Qura) mit Tagesanpassung ±1, Ramadan und besondere Tage.
const { hijriArithmetic } = M_praytimes;
const DAY = 86400000;
const fmtCache = new Map();
function fmt(tz) {
  let f = fmtCache.get(tz);
  if (f === undefined) {
    try { f = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura-nu-latn', { timeZone: tz, day: 'numeric', month: 'numeric', year: 'numeric' }); }
    catch { f = null; }
    fmtCache.set(tz, f);
  }
  return f;
}

/** Hidschri-Datum {d, m, y} für einen Zeitpunkt am Ort (adj = Tage Verschiebung). */
function hijriParts(epoch, tz, adj = 0) {
  const t = epoch + adj * DAY;
  const f = fmt(tz);
  if (f) {
    const p = {};
    for (const x of f.formatToParts(t)) p[x.type] = x.value;
    if (p.day && p.month && p.year) return { d: +p.day, m: +p.month, y: parseInt(p.year, 10) };
  }
  const g = new Date(t);
  return hijriArithmetic(g.getUTCFullYear(), g.getUTCMonth() + 1, g.getUTCDate());
}

const isRamadan = (epoch, tz, adj = 0) => hijriParts(epoch, tz, adj).m === 9;

/** Tage bis zum 1. Ramadan (0 = heute ist Ramadan), höchstens `max`, sonst null. */
function daysUntilRamadan(epoch, tz, adj = 0, max = 60) {
  for (let i = 0; i <= max; i++) {
    const h = hijriParts(epoch + i * DAY, tz, adj);
    if (h.m === 9) return i === 0 ? (h.d === 1 ? 0 : -h.d + 1) : i;
  }
  return null;
}

/** Besonderer Tag (oder null): { kind, text, n, ar } – kind steuert die Gestaltung, text wird übersetzt ({n} = Zahl darin). */
function specialDay(epoch, tz, adj = 0) {
  const h = hijriParts(epoch, tz, adj);
  if (h.m === 9) return { kind: 'ramadan', text: h.d >= 21 ? 'Ramadan, Tag {n}. Die letzten zehn Nächte' : 'Ramadan, Tag {n}', n: h.d, ar: 'رمضان كريم', day: h.d };
  if (h.m === 10 && h.d <= 3) return { kind: 'eid', text: 'Eid al-Fitr. Eid Mubarak', ar: 'عيد مبارك' };
  if (h.m === 12 && h.d === 9) return { kind: 'holy', text: 'Tag von Arafah', ar: 'يوم عرفة' };
  if (h.m === 12 && h.d >= 10 && h.d <= 13) return { kind: 'eid', text: 'Eid al-Adha. Eid Mubarak', ar: 'عيد مبارك' };
  if (h.m === 1 && h.d === 1) return { kind: 'holy', text: 'Neues Hidschri-Jahr {n}', n: h.y, ar: 'سنة هجرية مباركة' };
  if (h.m === 1 && h.d === 10) return { kind: 'holy', text: 'Aschura', ar: 'عاشوراء' };
  if (h.m === 8 || (h.m === 7 && h.d >= 20)) {
    const n = daysUntilRamadan(epoch, tz, adj, 45);
    if (n === 1) return { kind: 'soon', text: 'Morgen beginnt Ramadan', ar: 'رمضان', days: 1 };
    if (n && n <= 40) return { kind: 'soon', text: 'Noch {n} Tage bis Ramadan', n, ar: 'رمضان', days: n };
  }
  return null;
}

const PHASES = ['Neumond', 'Zunehmende Sichel', 'Erstes Viertel', 'Zunehmender Mond', 'Vollmond', 'Abnehmender Mond', 'Letztes Viertel', 'Abnehmende Sichel'];
function moonPhaseName(phase) {
  return PHASES[Math.round(((phase % 1) + 1) % 1 * 8) % 8];
}
return { hijriParts, isRamadan, daysUntilRamadan, specialDay, moonPhaseName };
})();

// ---- astro.js ----
const M_astro = (() => {
// Mond: Position (Azimut/Höhe) und Phase für Ort und Zeit.
// Vereinfachte Formeln aus der astronomischen Standardliteratur (Genauigkeit etwa 1°) – genug für die Anzeige.

const PI = Math.PI, rad = PI / 180, dayMs = 86400000, J1970 = 2440588, J2000 = 2451545;
const toDays = (ms) => ms / dayMs - 0.5 + J1970 - J2000;
const e = rad * 23.4397; // Schiefe der Ekliptik

const rightAscension = (l, b) => Math.atan2(Math.sin(l) * Math.cos(e) - Math.tan(b) * Math.sin(e), Math.cos(l));
const declination = (l, b) => Math.asin(Math.sin(b) * Math.cos(e) + Math.cos(b) * Math.sin(e) * Math.sin(l));
const azimuthOf = (H, phi, dec) => Math.atan2(Math.sin(H), Math.cos(H) * Math.sin(phi) - Math.tan(dec) * Math.cos(phi));
const altitudeOf = (H, phi, dec) => Math.asin(Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.cos(H));
const siderealTime = (d, lw) => rad * (280.16 + 360.9856235 * d) - lw;
const refraction = (h) => { const x = Math.max(h, 0); return 0.0002967 / Math.tan(x + 0.00312536 / (x + 0.08901179)); };

function sunCoords(d) {
  const M = rad * (357.5291 + 0.98560028 * d);
  const C = rad * (1.9148 * Math.sin(M) + 0.02 * Math.sin(2 * M) + 0.0003 * Math.sin(3 * M));
  const L = M + C + rad * 102.9372 + PI;
  return { dec: declination(L, 0), ra: rightAscension(L, 0) };
}

function moonCoords(d) {
  const L = rad * (218.316 + 13.176396 * d);  // mittlere Länge
  const M = rad * (134.963 + 13.064993 * d);  // mittlere Anomalie
  const F = rad * (93.272 + 13.22935 * d);    // mittlerer Abstand vom Knoten
  const l = L + rad * 6.289 * Math.sin(M);
  const b = rad * 5.128 * Math.sin(F);
  return { ra: rightAscension(l, b), dec: declination(l, b), dist: 385001 - 20905 * Math.cos(M) };
}

/** Azimut (Grad, 0 = Süden, positiv = Westen), Höhe (Grad) und parallaktischer Winkel (Radiant). */
function moonPosition(ms, lat, lon) {
  const lw = rad * -lon, phi = rad * lat, d = toDays(ms);
  const c = moonCoords(d);
  const H = siderealTime(d, lw) - c.ra;
  const h = altitudeOf(H, phi, c.dec);
  const pa = Math.atan2(Math.sin(H), Math.tan(phi) * Math.cos(c.dec) - Math.sin(c.dec) * Math.cos(H));
  return { azimuth: azimuthOf(H, phi, c.dec) / rad, altitude: (h + refraction(h)) / rad, parallacticAngle: pa };
}

/** Beleuchteter Anteil (0–1), Phase (0 Neumond, 0,5 Vollmond) und Richtung der hellen Seite (Radiant). */
function moonIllumination(ms) {
  const d = toDays(ms), s = sunCoords(d), m = moonCoords(d), sdist = 149598000;
  const phi = Math.acos(Math.sin(s.dec) * Math.sin(m.dec) + Math.cos(s.dec) * Math.cos(m.dec) * Math.cos(s.ra - m.ra));
  const inc = Math.atan2(sdist * Math.sin(phi), m.dist - sdist * Math.cos(phi));
  const angle = Math.atan2(Math.cos(s.dec) * Math.sin(s.ra - m.ra), Math.sin(s.dec) * Math.cos(m.dec) - Math.cos(s.dec) * Math.sin(m.dec) * Math.cos(s.ra - m.ra));
  return { fraction: (1 + Math.cos(inc)) / 2, phase: 0.5 + (0.5 * inc * (angle < 0 ? -1 : 1)) / PI, angle };
}

/** SVG-Pfad des beleuchteten Teils (Mittelpunkt 0,0) – helle Seite zeigt nach rechts, danach drehen. */
function moonLitPath(fraction, r) {
  const f = Math.min(1, Math.max(0, fraction));
  const rx = Math.abs(2 * f - 1) * r;
  return `M0 ${-r} A${r} ${r} 0 0 1 0 ${r} A${rx.toFixed(2)} ${r} 0 0 ${f > 0.5 ? 1 : 0} 0 ${-r} Z`;
}

/** Drehung (Grad, im Uhrzeigersinn) für die helle Seite, aus Sicht des Betrachters. */
function moonRotation(ms, lat, lon) {
  const z = moonIllumination(ms).angle - moonPosition(ms, lat, lon).parallacticAngle;
  return -z / rad - 90;
}
return { moonPosition, moonIllumination, moonLitPath, moonRotation };
})();

// ---- palette.js ----
const M_palette = (() => {
// Himmelsfarben nach Sonnenhöhe – gemeinsam für die App und das iPhone-Widget.
// Zwei Verläufe: Morgen (Fajr → Shuruq → Vormittag) und Abend (Asr → Maghrib → Isha).

const NIGHT = { top: '#01040C', mid: '#030916', low: '#07112A', glow: [40, 60, 140, 0], stars: 1 };
const NOON = { top: '#0C467E', mid: '#18659C', low: '#24709C', glow: [255, 245, 210, 0.10], stars: 0 };
const MORNING = [
  { a: -90, ...NIGHT },
  { a: -18, top: '#030A1E', mid: '#081633', low: '#10244C', glow: [90, 80, 160, 0.08], stars: 0.95 },
  { a: -12, top: '#0B1440', mid: '#1E225A', low: '#3A2F68', glow: [180, 120, 190, 0.22], stars: 0.6 },
  { a: -5, top: '#141C52', mid: '#3A2F6A', low: '#6A4272', glow: [236, 150, 150, 0.32], stars: 0.2 },
  { a: 2, top: '#1B2E66', mid: '#4A4A80', low: '#7A5068', glow: [250, 175, 120, 0.40], stars: 0 },
  { a: 12, top: '#143C70', mid: '#2B5A8A', low: '#3F6A8A', glow: [255, 215, 150, 0.22], stars: 0 },
  { a: 35, top: '#0E447A', mid: '#1B6296', low: '#2A6E98', glow: [255, 240, 200, 0.12], stars: 0 },
  { a: 90, ...NOON },
];
const EVENING = [
  { a: -90, ...NIGHT },
  { a: -18, top: '#030A1E', mid: '#081633', low: '#10244C', glow: [60, 60, 140, 0.05], stars: 0.95 },
  { a: -12, top: '#0D1336', mid: '#1E1D4E', low: '#2E2454', glow: [120, 70, 140, 0.14], stars: 0.6 },
  { a: -6, top: '#171844', mid: '#3E2456', low: '#5A2A4A', glow: [200, 80, 90, 0.28], stars: 0.2 },
  { a: 0, top: '#231F52', mid: '#6A3456', low: '#9A3E32', glow: [245, 110, 70, 0.42], stars: 0 },
  { a: 8, top: '#1E3462', mid: '#5A4A6A', low: '#8A5040', glow: [250, 160, 90, 0.34], stars: 0 },
  { a: 22, top: '#163E6C', mid: '#3A5C7E', low: '#7A6448', glow: [245, 200, 120, 0.24], stars: 0 },
  { a: 35, top: '#0E447A', mid: '#1B6296', low: '#2A6E98', glow: [255, 240, 200, 0.12], stars: 0 },
  { a: 90, ...NOON },
];

const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const lerp = (a, b, t) => a + (b - a) * t;
const mixRGB = (h1, h2, t) => hex(h1).map((v, i) => Math.round(lerp(v, hex(h2)[i], t)));

// Ramadan: violette Nacht, Laternen-Bernstein statt Gold
const RAMADAN = { top: [12, 6, 38], mid: [30, 16, 72], low: [66, 30, 86], glow: [255, 172, 70] };

/** Farben für eine Sonnenhöhe (Grad): top/mid/low als [r,g,b], glow als [r,g,b,a], stars 0–1. Im Ramadan getönt. */
function skyAt(alt, evening, ramadan = false) {
  const c = baseSky(alt, evening);
  if (!ramadan) return c;
  const k = 0.25 + 0.4 * c.stars; // nachts kräftiger, tagsüber nur ein Hauch
  const tint = (a, b) => a.map((v, i) => Math.round(v + (b[i] - v) * k));
  return {
    top: tint(c.top, RAMADAN.top), mid: tint(c.mid, RAMADAN.mid), low: tint(c.low, RAMADAN.low),
    glow: [...tint(c.glow.slice(0, 3), RAMADAN.glow), Math.max(c.glow[3], 0.12 * c.stars)], stars: c.stars,
  };
}

function baseSky(alt, evening) {
  const KF = evening ? EVENING : MORNING;
  let i = KF.findIndex((k) => k.a >= alt); if (i <= 0) i = 1;
  const a = KF[i - 1], b = KF[i], t = Math.min(1, Math.max(0, (alt - a.a) / (b.a - a.a)));
  return {
    top: mixRGB(a.top, b.top, t), mid: mixRGB(a.mid, b.mid, t), low: mixRGB(a.low, b.low, t),
    glow: a.glow.map((v, k) => lerp(v, b.glow[k], t)), stars: lerp(a.stars, b.stars, t),
  };
}

// ---------- Fenster (fenster.js) und Zeichnungen im Widget ----------
// alt: Sonnenhöhe, sun/moon: [x, y, Radius] im Bild 120 × 100, Horizont bei y = 70
const LOOK = {
  fajr: { alt: -7, stars: 7, moon: [86, 27, 5.5], glow: [18, 70] },
  sunrise: { alt: 1, sun: [30, 63, 8], glow: [30, 64] },
  dhuhr: { alt: 45, sun: [60, 27, 6.5], glow: [60, 27] },
  asr: { alt: 15, evening: true, sun: [86, 37, 7], glow: [86, 37] },
  maghrib: { alt: 0, evening: true, sun: [89, 64, 9], glow: [89, 65] },
  isha: { alt: -19, evening: true, stars: 11, moon: [38, 29, 7], glow: [38, 29] },
};
const STARS = [[16, 34, 0.7], [28, 22, 0.9], [50, 12, 0.7], [70, 18, 1], [98, 40, 0.8], [60, 31, 0.6], [104, 54, 0.7], [18, 52, 0.6], [76, 44, 0.6], [52, 40, 0.8], [34, 46, 0.5]];
// Stadt mit Kuppel und zwei Minaretten
const CITY = 'M-10 101V67H6v-4h9v4h5V49h-1.6v-2H20V39l3-7 3 7v8h1.6v2H26v18h7v-6h7v3h3.4C39.6 55 50 48.5 60 41.5 70 48.5 80.4 55 76.6 64H80v-3h7v6h7V49h-1.6v-2H94V39l3-7 3 7v8h1.6v2H100v18h6v-5h8v5h16v34z';
return { NIGHT, NOON, MORNING, EVENING, skyAt, LOOK, STARS, CITY };
})();

const { computeDay, upcomingEvents, zonedParts, addDays, sunAltitude } = M_praytimes;
const { hijriParts, specialDay } = M_hijri;
const { moonPosition, moonIllumination, moonRotation } = M_astro;
const { skyAt, LOOK, STARS, CITY } = M_palette;

// ---------- Widget (Scriptable) ----------
// Klein: alle Zeiten als Liste · Mittel: nächstes Gebet + Fenster mit allen Zeiten · Groß: dazu Datum, Hidschri, Mond
// Extragroß: eine ganze Seite (iPhone ab iOS 27) bzw. quer (iPad)
// Sperrbildschirm: groß das nächste Gebet, klein das danach · rund · als Zeile über der Uhr.
// Darüber der Tagesbogen; im Ramadan von selbst die Laternenkette mit Suhoor und Iftar, an Eid die Girlande.
// CarPlay (iOS 26, kleines Widget) bzw. Parameter „carplay“: nur das nächste Gebet, groß und auf einen Blick lesbar.
// Rechnet auf dem iPhone ohne Internet. Mit Internet: übernimmt Ort/Einstellungen aus der Athan-App (stündlich)
// und aktualisiert sich selbst (zweimal am Tag) – aber nie im Moment des Gebets: dann zählt nur das Umschalten.

let C = CONFIG;
// Sprache wie in der App. Schlüssel = deutscher Text; {n} wird ersetzt.
const WORDS = {
  en: { Shuruq: 'Sunrise', 'seit {n}': 'since {n}', 'Die Gebetszeit hat begonnen': 'Prayer time has begun', 'Fajr-Zeit endet': 'Fajr time ends', Fastenbrechen: 'Breaking the fast', 'Suhoor endet': 'Suhoor ends', 'Suhoor bis': 'Suhoor until', Mitternacht: 'Midnight', Mond: 'Moon', '{n}. Ramadan': '{n} Ramadan', 'Nächstes Gebet, morgen': 'Next prayer, tomorrow', 'Nächstes Gebet': 'Next prayer', 'Fajr endet': 'Fajr ends', morgen: 'tomorrow',
    'Ramadan, Tag {n}': 'Ramadan, day {n}', 'Ramadan, Tag {n}. Die letzten zehn Nächte': 'Ramadan, day {n}. The last ten nights', 'Tag von Arafah': 'Day of Arafah', 'Neues Hidschri-Jahr {n}': 'New Hijri year {n}', Aschura: 'Ashura', 'Morgen beginnt Ramadan': 'Ramadan starts tomorrow', 'Noch {n} Tage bis Ramadan': '{n} days until Ramadan' },
  ar: { Imsak: 'الإمساك', Iftar: 'الإفطار', 'Suhoor bis': 'السحور حتى', Mitternacht: 'منتصف الليل', Mond: 'القمر', '{n}. Ramadan': '{n} رمضان', 'Eid Mubarak': 'عيد مبارك', 'seit {n}': 'منذ {n}', 'Die Gebetszeit hat begonnen': 'دخل وقت الصلاة', 'Fajr-Zeit endet': 'ينتهي وقت الفجر', Fastenbrechen: 'الإفطار', 'Suhoor endet': 'ينتهي السحور', 'Nächstes Gebet, morgen': 'الصلاة القادمة، غدًا', 'Nächstes Gebet': 'الصلاة القادمة', 'Fajr endet': 'ينتهي الفجر', morgen: 'غدًا',
    'Ramadan, Tag {n}': '{n} رمضان', 'Ramadan, Tag {n}. Die letzten zehn Nächte': '{n} رمضان. العشر الأواخر', 'Eid al-Fitr. Eid Mubarak': 'عيد الفطر. عيد مبارك', 'Tag von Arafah': 'يوم عرفة', 'Eid al-Adha. Eid Mubarak': 'عيد الأضحى. عيد مبارك', 'Neues Hidschri-Jahr {n}': 'رأس السنة الهجرية {n}', Aschura: 'عاشوراء', 'Morgen beginnt Ramadan': 'يبدأ رمضان غدًا', 'Noch {n} Tage bis Ramadan': 'بقي على رمضان: {n}' },
};
const LOCALES = { de: 'de-DE', en: 'en-GB', ar: 'ar-u-ca-gregory-nu-latn' };
const say = (key, n) => (WORDS[C.lang]?.[key] || key).replace('{n}', n);
const locale = () => LOCALES[C.lang] || LOCALES.de;
const nameOf = (k) => (C.lang === 'ar' ? NAMES[k][1] : say(NAMES[k][0]));
const DAY = 86400000, MIN = 60000;
const NOW_WINDOW = 10 * MIN; // so lange steht nach Beginn noch dieses Gebet groß da („seit 16:40“), dann das nächste
const NAMES = {
  fajr: ['Fajr', 'الفجر'], sunrise: ['Shuruq', 'الشروق'], dhuhr: ['Dhuhr', 'الظهر'], asr: ['Asr', 'العصر'],
  maghrib: ['Maghrib', 'المغرب'], isha: ['Isha', 'العشاء'], qiyam: ['Qiyam', 'القيام'],
};
const SYMBOL = { fajr: 'sun.haze.fill', sunrise: 'sunrise.fill', dhuhr: 'sun.max.fill', asr: 'sun.min.fill', maghrib: 'sunset.fill', isha: 'moon.stars.fill' };
const ORDER = ['fajr', 'sunrise', 'dhuhr', 'asr', 'maghrib', 'isha', 'qiyam'];
// Parameter des Widgets (lange drücken → Widget bearbeiten → Parameter): „carplay“ = große Ansicht fürs Auto
const PARAM = String((typeof args !== 'undefined' && args && args.widgetParameter) || '').trim().toLowerCase();
const GLANCE = /carplay|auto|fahrt|gro(ss|ß)|next|nächst/.test(PARAM);

const GOLD = new Color('#D8B26E');
const INK = new Color('#F1E9D6');
const INK2 = new Color('#F1E9D6', 0.74);
const INK3 = new Color('#F1E9D6', 0.52);
const PILL = new Color('#D8B26E', 0.17);
const serif = (size, bold) => (C.lang === 'ar' ? (size < 13 ? (bold ? Font.boldSystemFont(size) : Font.mediumSystemFont(size)) : new Font(bold ? 'GeezaPro-Bold' : 'GeezaPro', size)) : new Font(bold ? 'IowanOldStyle-Bold' : 'IowanOldStyle-Roman', size));
const arabic = (size) => new Font('GeezaPro', size);
const digits = (size, weight = 'semibold') => (weight === 'bold' ? Font.boldRoundedSystemFont(size) : weight === 'medium' ? Font.mediumRoundedSystemFont(size) : Font.semiboldRoundedSystemFont(size));

// ---------- Einstellungen: eingebettet, zwischengespeichert, aus der App ----------
const hasPlace = () => Number.isFinite(C.lat) && Number.isFinite(C.lon) && typeof C.tz === 'string' && !!C.tz;
let timeFmt = null;
function useConfig(cfg) { C = cfg; timeFmt = null; }

function stateFile() { const fm = FileManager.local(); return [fm, fm.joinPath(fm.documentsDirectory(), 'athan-widget.json')]; }
function readState() {
  try { const [fm, p] = stateFile(); return fm.fileExists(p) ? JSON.parse(fm.readString(p)) || {} : {}; } catch { return {}; }
}
function writeState(s) { try { const [fm, p] = stateFile(); fm.writeString(p, JSON.stringify(s)); } catch { /* nicht schlimm */ } }

const validServer = (s) => typeof s === 'string' && /^https:\/\/[a-z0-9.-]+(:\d+)?$/i.test(s);

// Zuletzt aus der App übernommene Einstellungen, sonst die eingebetteten
const savedConfig = (state) => (state.cfg && state.cfgFor === CONFIG.id ? { ...CONFIG, ...state.cfg } : CONFIG);

// Ort und Berechnung aus der Athan-App holen (über den eigenen Server). 'neu' = geändert, 'gleich', '' = nicht gefragt
async function fetchConfig(state, now, force) {
  if (!CONFIG.id || !validServer(CONFIG.server) || (!force && now - (state.cfgAt || 0) < 60 * MIN)) return '';
  const before = JSON.stringify(state.cfg || null);
  state.cfgAt = now;
  try {
    const r = new Request(`${CONFIG.server}/api/widget?id=${encodeURIComponent(CONFIG.id)}`);
    r.timeoutInterval = 5;
    const j = await r.loadJSON();
    if (j && Number.isFinite(j.lat) && Number.isFinite(j.lon) && typeof j.tz === 'string' && j.calc && typeof j.calc === 'object') {
      state.cfg = { name: String(j.name || ''), lat: j.lat, lon: j.lon, tz: j.tz, calc: j.calc, clock: j.clock === '12' ? '12' : '24', hijriAdj: [-1, 0, 1].includes(j.hijriAdj) ? j.hijriAdj : 0, lang: LOCALES[j.lang] ? j.lang : 'de' };
      state.cfgFor = CONFIG.id;
    }
  } catch (e) { console.log('Einstellungen nicht geladen: ' + e); }
  writeState(state);
  return JSON.stringify(state.cfg || null) === before ? 'gleich' : 'neu';
}

const newer = (a, b) => { const x = a.split('.').map(Number), y = b.split('.').map(Number); for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); return false; };

// Das Skript liegt in iCloud oder – ist iCloud für Scriptable aus – auf dem iPhone. FileManager.iCloud() wirft ohne iCloud
// einen Fehler, darum beide der Reihe nach versuchen.
function saveSelf(code) {
  const file = module.filename, kinds = [() => FileManager.local(), () => FileManager.iCloud()];
  if (/Mobile Documents|iCloud/i.test(file)) kinds.reverse();
  for (const kind of kinds) {
    try { const fm = kind(); if (fm.fileExists(file)) { fm.writeString(file, code); return true; } } catch { /* der andere Ort */ }
  }
  return false;
}

// Neue Version vom eigenen Server holen und sich selbst ersetzen – die eigenen Einstellungen bleiben erhalten.
async function selfUpdate(state, now, force) {
  if (!validServer(CONFIG.server) || (!force && now - (state.codeAt || 0) < 12 * 3600000)) return false;
  state.codeAt = now;
  writeState(state);
  try {
    const r = new Request(`${CONFIG.server}/widget/athan-widget.js`);
    r.timeoutInterval = 7;
    const code = await r.loadString();
    const v = /WIDGET_VERSION = '(\d+\.\d+\.\d+)'/.exec(code)?.[1];
    if (!v || !newer(v, WIDGET_VERSION) || !code.includes('/*CONFIG*/') || !/await main\(\);\s*$/.test(code)) return false;
    const mine = code.replace(/\/\*CONFIG\*\/[\s\S]*?\/\*END\*\//, () => `/*CONFIG*/${JSON.stringify(CONFIG)}/*END*/`);
    if (!saveSelf(mine)) return false;
    console.log(`Athan-Widget aktualisiert: ${WIDGET_VERSION} → ${v}`);
    return true;
  } catch (e) { console.log('Update nicht möglich: ' + e); return false; }
}

// ---------- Daten ----------
function fmt(ms) {
  if (!Number.isFinite(ms)) return '–';
  if (!timeFmt) timeFmt = new Intl.DateTimeFormat(locale(), { timeZone: C.tz || 'UTC', hour: '2-digit', minute: '2-digit', hourCycle: C.clock === '12' ? 'h12' : 'h23' });
  return timeFmt.format(ms);
}
const sameDay = (a, b) => a.y === b.y && a.m === b.m && a.d === b.d;

function dayData(now) {
  const loc = { lat: C.lat, lon: C.lon, tz: C.tz };
  const z = zonedParts(now, C.tz);
  const today = { y: z.y, m: z.m, d: z.d };
  const events = upcomingEvents(loc, C.calc, now - 1000, 2);
  const next = events.find((e) => e.at > now) || null;
  // Die ersten Minuten nach Beginn: noch dieses Gebet (mit Kaaba) statt schon das nächste
  const current = upcomingEvents(loc, C.calc, now - NOW_WINDOW, 1).find((e) => e.prayer !== 'sunrise' && e.at <= now && e.at > now - NOW_WINDOW) || null;
  // Angezeigt wird der Tag des Gebets im Blick – nach Isha also schon morgen
  const D = current ? current.date : next ? next.date : today;
  const t = computeDay(D, loc, C.calc);
  const prev = computeDay(addDays(D, -1), loc, C.calc);
  const tt = sameDay(D, today) ? t : computeDay(today, loc, C.calc);
  // Qiyam: Beginn des letzten Nachtdrittels – vor Fajr die laufende Nacht, danach die kommende
  const times = { ...t, qiyam: now < t.fajr ? prev.lastThird : t.lastThird };
  const focus = current || next;
  const after = focus ? events.filter((e) => e.at > focus.at).slice(0, 2) : [];
  const hij = (ms) => hijriParts(ms, C.tz, C.hijriAdj || 0), h = hij(now), fasting = (e) => !!e && hij(e.at).m === 9;
  // Ramadan: am Tag selbst und schon am Abend davor, sobald das erste Suhoor ansteht
  const ram = h.m === 9 ? { day: h.d, total: hij(now + (30 - h.d) * DAY).m === 9 ? 30 : 29 } : fasting(focus) ? { day: 1, total: hij(now + 30 * DAY).m === 9 ? 30 : 29 } : null;
  const soon = (k, from = Math.max(now, focus ? focus.at : now)) => (ram && events.find((e) => e.prayer === k && e.at > from && fasting(e))) || null;
  return { now, today, D, t, tt, prev, times, next: focus, isNow: !!current, upcoming: next, after, tomorrow: !sameDay(D, today), ramadanNext: fasting(focus),
    ram, iftar: soon('maghrib'), suhoor: soon('fajr'), fast: [soon('fajr', now), soon('maghrib', now)].filter(Boolean).sort((a, b) => a.at - b.at), eid: !ram && specialDay(now, C.tz, C.hijriAdj || 0)?.kind === 'eid' };
}

// „seit 16:40“ statt „jetzt“: stimmt auch dann noch, wenn iOS das Widget erst später neu zeichnet
const focusTime = (d) => (d.isNow ? say('seit {n}', fmt(d.next.at)) : fmt(d.next.at));

// Name für eine Zeile – im Ramadan heißt Maghrib „Iftar“
const shownName = (d, e) => (d.ramadanNext && e === d.next && e.prayer === 'maghrib' ? say('Iftar') : nameOf(e.prayer));
const bare = (time) => time.replace(/[\s\u202f]*(?:[ap]\.?m\.?|[صم])$/i, ''); // „12:34 pm“ → „12:34“, wo wenig Platz ist
/** Zwei Zeilen für Sperrbildschirm und CarPlay: [Name, Uhrzeit, Zeichen]. Im Ramadan zählt, was zum Fasten gehört: Suhoor und Iftar. */
function pair(d) {
  const e = d.next, n = d.after[0];
  const one = (x) => x && [d.ram && x === d.iftar ? say('Iftar') : d.ram && x === d.suhoor ? say('Suhoor bis') : nameOf(x.prayer), fmt(x.at), x.prayer];
  const first = [d.ramadanNext && !d.isNow && e.prayer === 'fajr' ? say('Suhoor bis') : shownName(d, e), focusTime(d), e.prayer];
  const second = !d.ram ? one(n) : e.prayer === 'maghrib' ? one(n) : e.prayer === 'isha' ? one(d.suhoor || n) : one(d.iftar || n);
  return [first, second];
}

function nextLabel(d) {
  if (!d.next) return '';
  if (d.isNow) return say('Die Gebetszeit hat begonnen');
  const p = d.next.prayer;
  if (p === 'sunrise') return say('Fajr-Zeit endet');
  if (d.ramadanNext && p === 'maghrib') return say('Fastenbrechen');
  if (d.ramadanNext && p === 'fajr') return say('Suhoor endet');
  return say(d.tomorrow ? 'Nächstes Gebet, morgen' : 'Nächstes Gebet');
}
// kurzer Hinweis neben der Uhrzeit (nur wenn er etwas sagt)
function sideLabel(d) {
  if (d.isNow) return '';
  const p = d.next?.prayer;
  if (p === 'sunrise') return say('Fajr endet');
  if (d.ramadanNext && p === 'fajr') return say('Suhoor endet');
  return d.tomorrow ? say('morgen') : ''; // im Ramadan steht „Iftar“ schon als Name
}

function hijriText(now, lang) {
  const adj = (C.hijriAdj || 0) * DAY;
  try {
    return new Intl.DateTimeFormat(`${lang === 'en' ? 'en-GB' : lang}-u-ca-islamic-umalqura-nu-latn`, { timeZone: C.tz, day: 'numeric', month: 'long', year: 'numeric' })
      .format(now + adj).replace(/\s*(AH|هـ)$/u, '');
  } catch {
    const h = hijriParts(now, C.tz, C.hijriAdj || 0);
    return `${h.d}.${h.m}.${h.y}`;
  }
}
const gregText = (now, opts) => new Intl.DateTimeFormat(locale(), { timeZone: C.tz, ...opts }).format(now);

// ---------- Himmel als Hintergrundbild (Farben wie in der App, Sterne, echter Mond) ----------
// Größen aus Apples Tabelle (Human Interface Guidelines): Bildschirm → klein, Breite mittel/groß, Höhe groß.
// Andere Geräte lieber etwas zu klein geschätzt: Den Rest füllen die Abstände.
const POINTS = {
  '320x568': [141, 292, 311], '360x780': [155, 329, 345], '375x667': [148, 321, 324], '375x812': [155, 329, 345], '390x844': [158, 338, 354], '393x852': [158, 338, 354],
  '414x736': [157, 348, 357], '414x896': [169, 360, 379], '428x926': [170, 364, 382], '430x932': [170, 364, 382], '466x678': [158, 334, 354], '669x951': [158, 334, 354],
  '744x1133': [141, 305, 305], '768x1024': [141, 305, 305], '810x1080': [146, 320, 320], '820x1180': [155, 342, 342], '834x1112': [150, 327, 327], '834x1194': [155, 342, 342], '1024x1366': [170, 378, 378],
};
function screen() { try { const s = Device.screenSize(), a = [Math.round(s.width), Math.round(s.height)].sort((x, y) => x - y); return a[0] ? a : [390, 844]; } catch { return [390, 844]; } }
/** family: small, medium, large – dazu tall = ganze Seite auf dem iPhone (iOS 27), wide = extragroß auf dem iPad */
function widgetSize(family) {
  const [W, H] = screen(), [s, mw, lh] = POINTS[`${W}x${H}`] || (W >= 700 ? [162, 350, 350] : [0.397, 0.852, 0.892].map((k) => Math.round(W * k)));
  return { small: [s, s], medium: [mw, s], tall: [mw, 2 * lh - s], wide: [mw * 2 + 22, lh] }[family] || [mw, lh];
}

function rand(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const hexOf = (c) => '#' + c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');
const mixC = (a, b, f) => a.map((v, i) => v + (b[i] - v) * f);

function skyImage(family, d) {
  const q = family === 'tall' || family === 'wide' ? 2 : 1; // sehr große Bilder in doppelter statt dreifacher Schärfe: spart iOS Speicher
  const [w, h] = widgetSize(family).map((v) => v * q);
  const now = d.now;
  const alt = sunAltitude(now, C.lat, C.lon);
  const evening = Number.isFinite(d.tt.dhuhr) ? now >= d.tt.dhuhr || now < d.tt.fajr - 6 * 3600000 : zonedParts(now, C.tz).h >= 12;
  const c = skyAt(alt, evening, !!d.ram);
  const ctx = new DrawContext();
  ctx.size = new Size(w, h);
  ctx.opaque = true;
  ctx.respectScreenScale = q === 1;
  // Verlauf oben → Mitte (52 %) → unten
  const bands = Math.ceil(h / 2 / q);
  for (let i = 0; i < bands; i++) {
    const f = (i + 0.5) / bands;
    const col = f < 0.52 ? mixC(c.top, c.mid, f / 0.52) : mixC(c.mid, c.low, (f - 0.52) / 0.48);
    ctx.setFillColor(new Color(hexOf(col)));
    ctx.fillRect(new Rect(0, (i * h) / bands, w, h / bands + 1));
  }
  // Lichtschein dort, wo die Sonne steht
  const rise = d.tt.sunrise, set = d.tt.sunset;
  let fx = evening ? 0.9 : 0.1, fy = 0.34;
  if (Number.isFinite(rise) && Number.isFinite(set) && now >= rise && now <= set) {
    const f = (now - rise) / (set - rise);
    fx = 0.1 + 0.8 * f; fy = 0.32 - 0.2 * Math.sin(Math.PI * f);
  }
  const [gr, gg, gb, ga] = c.glow;
  if (ga > 0.01) {
    for (let i = 0; i < 36; i++) {
      const k = 1 - i / 36, rx = w * 0.62 * k, ry = h * 0.5 * k;
      ctx.setFillColor(new Color(hexOf([gr, gg, gb]), ga / 26));
      ctx.fillEllipse(new Rect(fx * w - rx, fy * h - ry, rx * 2, ry * 2));
    }
  }
  // Sterne – je dunkler, desto mehr; Lage bleibt bei jeder Aktualisierung gleich
  if (c.stars > 0.05) {
    const r = rand(family.length * 7919 + Math.round(C.lat * 100));
    const n = Math.round((w * h) / 950 / (q * q));
    for (let i = 0; i < n; i++) {
      const x = r() * w, y = r() * h * 0.92, big = r() < 0.08;
      const rad = (big ? 1.1 + r() * 0.5 : 0.35 + r() * 0.65) * q;
      const a = (0.25 + r() * 0.65) * c.stars;
      if (big) { ctx.setFillColor(new Color('#FFFFFF', a * 0.18)); ctx.fillEllipse(new Rect(x - rad * 3, y - rad * 3, rad * 6, rad * 6)); }
      ctx.setFillColor(new Color('#FFFFFF', a));
      ctx.fillEllipse(new Rect(x - rad, y - rad, rad * 2, rad * 2));
    }
  }
  if (!d.ram && family === 'small') drawMoon(ctx, w - 17, 17, 7, now, alt > 0);
  return ctx.getImage();
}

// Mond: Phase und Neigung der hellen Seite wie am Himmel über dem Ort; im kleinen Widget oben rechts, wenn er aufgegangen ist
function moonImage(size, d) {
  const g = canvas(size, size);
  drawMoon(g.ctx, size / 2, size / 2, size / 2 - 0.5, d.now, false, true);
  return g.image();
}
function drawMoon(ctx, cx, cy, r, now, isDay, plain = false) {
  const pos = moonPosition(now, C.lat, C.lon);
  if (!plain && pos.altitude < -1) return;
  const ill = moonIllumination(now);
  if (!plain) halo({ dot(x, y, q, c, v) { ctx.setFillColor(c); ctx.fillEllipse(new Rect(x - q, y - v, q * 2, v * 2)); } }, cx, cy, 13 + 12 * ill.fraction, '#F4ECD8', (0.4 + 0.6 * ill.fraction) * (isDay ? 0.5 : 0.9));
  if (!isDay) { ctx.setFillColor(new Color('#0E1830', 0.92)); ctx.fillEllipse(new Rect(cx - r, cy - r, r * 2, r * 2)); }
  const f = Math.min(1, Math.max(0, ill.fraction));
  if (f < 0.01) return;
  const rot = (moonRotation(now, C.lat, C.lon) * Math.PI) / 180, cs = Math.cos(rot), sn = Math.sin(rot);
  const P = (x, y) => new Point(cx + x * cs - y * sn, cy + x * sn + y * cs);
  const k = 0.5523, ex = (f > 0.5 ? -1 : 1) * Math.abs(2 * f - 1) * r;
  const path = new Path();
  path.move(P(0, -r));
  path.addCurve(P(r, 0), P(k * r, -r), P(r, -k * r));        // heller Rand: Halbkreis
  path.addCurve(P(0, r), P(r, k * r), P(k * r, r));
  path.addCurve(P(ex, 0), P(ex * k, r), P(ex, k * r));        // Schattengrenze: Halbellipse
  path.addCurve(P(0, -r), P(ex, -k * r), P(ex * k, -r));
  path.closeSubpath();
  ctx.addPath(path);
  ctx.setFillColor(new Color('#F4ECD8', isDay ? 0.6 : 1));
  ctx.fillPath();
}

// ---------- Logo (wie das App-Symbol: Achtstern mit Mondsichel; im Ramadan eine Laterne) ----------
const CRESCENT = [0.6277,0.5297,0.6248,0.544,0.6203,0.5579,0.6143,0.5712,0.6069,0.5838,0.598,0.5954,0.5879,0.606,0.5767,0.6153,0.5645,0.6234,0.5514,0.6299,0.5377,0.635,0.5235,0.6385,0.509,0.6403,0.4944,0.6405,0.4798,0.639,0.4656,0.6359,0.4517,0.6312,0.4385,0.625,0.4261,0.6173,0.4146,0.6083,0.4042,0.598,0.3951,0.5866,0.3873,0.5742,0.3809,0.561,0.3761,0.5473,0.3729,0.533,0.3713,0.5185,0.3713,0.5038,0.3731,0.4893,0.3764,0.4751,0.3813,0.4614,0.3878,0.4482,0.3957,0.4359,0.405,0.4246,0.4154,0.4144,0.427,0.4055,0.4395,0.3979,0.4528,0.3918,0.453,0.3918,0.4468,0.4016,0.4416,0.4121,0.4375,0.423,0.4346,0.4343,0.4328,0.4458,0.4323,0.4574,0.433,0.4691,0.435,0.4806,0.4381,0.4918,0.4424,0.5026,0.4477,0.513,0.4542,0.5227,0.4616,0.5317,0.4699,0.5398,0.479,0.5471,0.4888,0.5534,0.4993,0.5586,0.5102,0.5626,0.5215,0.5656,0.533,0.5673,0.5446,0.5678,0.5563,0.5671,0.5678,0.5652,0.579,0.562,0.5898,0.5578,0.6002,0.5524,0.6099,0.546,0.6189,0.5385,0.627,0.5302]; // Mondsichel aus icons/icon.svg, Koordinaten 0–1
function logoImage(ramadan, pt = 22) {
  const px = pt * 3, ctx = new DrawContext();
  ctx.size = new Size(px, px); ctx.opaque = false; ctx.respectScreenScale = false;
  const gold = new Color('#D8B26E'), light = new Color('#F3DBA4');
  const poly = (pts, close = true) => { const p = new Path(); pts.forEach((q, i) => (i ? p.addLine(q) : p.move(q))); if (close) p.closeSubpath(); return p; };
  const crescent = (cx, cy, size) => { // size = Breite des 512er-Symbols
    const pts = [];
    for (let i = 0; i < CRESCENT.length; i += 2) pts.push(new Point(cx + (CRESCENT[i] - 0.5) * size, cy + (CRESCENT[i + 1] - 0.512) * size));
    ctx.addPath(poly(pts)); ctx.setFillColor(light); ctx.fillPath();
  };
  if (!ramadan) {
    const k = px / 512;
    ctx.setStrokeColor(gold); ctx.setLineWidth(Math.max(2.2, 17 * k * 1.25));
    for (const off of [Math.PI / 4, 0]) { // zwei Quadrate → Achtstern
      const r = 122 * Math.SQRT2 * k, pts = [];
      for (let i = 0; i < 4; i++) { const a = off + i * Math.PI / 2; pts.push(new Point(256 * k + r * Math.cos(a), 262 * k + r * Math.sin(a))); }
      ctx.addPath(poly(pts)); ctx.strokePath();
    }
    crescent(px / 2, px / 2, px);
    ctx.setFillColor(light); ctx.fillEllipse(new Rect(291 * k, 209 * k, 18 * k, 18 * k));
  } else {
    // Ramadan-Laterne (wie in der App) mit Mondsichel
    const s = (px * 0.94) / 118, ox = px * 0.36 - 20 * s, oy = px * 0.03;
    const L = (x, y) => new Point(ox + x * s, oy + y * s);
    ctx.setStrokeColor(gold); ctx.setLineWidth(Math.max(1.6, 1.4 * s));
    ctx.addPath(poly([L(20, 0), L(20, 24)], false)); ctx.strokePath();
    ctx.addPath(poly([L(13.5, 24), L(26.5, 24), L(24.3, 30.5), L(15.7, 30.5)])); ctx.setFillColor(gold); ctx.fillPath();
    const body = [L(11, 30.5), L(29, 30.5), L(35, 44.5), L(35, 72.5), L(29, 83.5), L(11, 83.5), L(5, 72.5), L(5, 44.5)];
    ctx.addPath(poly(body)); ctx.setFillColor(new Color('#FFC46E', 0.16)); ctx.fillPath();
    ctx.addPath(poly(body)); ctx.strokePath();
    ctx.setFillColor(new Color('#FFD48A', 0.6)); ctx.fillEllipse(new Rect(ox + 12.5 * s, oy + 47 * s, 15 * s, 22 * s));
    ctx.setFillColor(new Color('#FFF1CC', 0.95)); ctx.fillEllipse(new Rect(ox + 16.8 * s, oy + 52.5 * s, 6.4 * s, 11 * s));
    ctx.addPath(poly([L(14, 83.5), L(26, 83.5), L(23.4, 90), L(16.6, 90)])); ctx.setFillColor(gold); ctx.fillPath();
    ctx.addPath(poly([L(20, 90), L(20, 99)], false)); ctx.strokePath();
    ctx.fillEllipse(new Rect(ox + 17.6 * s, oy + 99.6 * s, 4.8 * s, 4.8 * s));
    crescent(px * 0.74, px * 0.3, px * 1.05);
  }
  return ctx.getImage();
}
// ---------- Zeichnungen: Tagesbogen, Laternenkette, Ring, Fenster ----------
// Farben: [Farbe, Deckkraft]. Den Sperrbildschirm färbt iOS selbst ein und will dafür deckende Grautöne (heller = kräftiger).
const LOCK = { body: ['#FFFFFF'], done: ['#E6E6E6'], rest: ['#8C8C8C'], ground: ['#7A7A7A'], town: ['#575757'], glass: ['#6A6A6A'] };
const HOME = { body: ['#FFE7AE'], done: ['#D8B26E'], rest: ['#E9D6A8', 0.5], ground: ['#D8B26E', 0.55], town: ['#050B1E', 0.62], glass: ['#FFB84D', 0.5], halo: '#FFD98A' };
const AMBER = { ...HOME, body: ['#FFE0A0'], done: ['#F2B54C'], ground: ['#F2B54C', 0.55], town: ['#0C0626', 0.62] }; // Ramadan
const col = ([hex, a = 1], k = 1) => new Color(hex, a * k);

// Zeichenhilfe in Punkten; respectScreenScale macht es auf jedem iPhone scharf
function canvas(w, h) {
  const ctx = new DrawContext();
  ctx.size = new Size(w, h); ctx.opaque = false; ctx.respectScreenScale = true;
  const path = (pts, close) => { const p = new Path(); pts.forEach(([x, y], i) => (i ? p.addLine(new Point(x, y)) : p.move(new Point(x, y)))); if (close) p.closeSubpath(); ctx.addPath(p); };
  return {
    ctx, w, h,
    dot(x, y, r, c, ry = r) { ctx.setFillColor(c); ctx.fillEllipse(new Rect(x - r, y - ry, r * 2, ry * 2)); },
    box(x, y, bw, bh, c) { ctx.setFillColor(c); ctx.fillRect(new Rect(x, y, bw, bh)); },
    line(pts, width, c, close = false) { path(pts, close); ctx.setStrokeColor(c); ctx.setLineWidth(width); ctx.strokePath(); },
    fill(pts, c) { path(pts, true); ctx.setFillColor(c); ctx.fillPath(); },
    image: () => ctx.getImage(),
  };
}
const range = (n, f) => Array.from({ length: n }, (_, i) => f(i));
const star = (x, y, r) => range(8, (i) => { const a = (i * Math.PI) / 4, q = i % 2 ? r * 0.36 : r; return [x + q * Math.sin(a), y - q * Math.cos(a)]; });

// Umriss der Stadt (Kuppel, zwei Minarette) aus palette.js als Punkte; Bild 120 breit, Horizont bei y = 70
const TOWN = (() => {
  const out = []; let x = 0, y = 0;
  for (const [, c, args] of CITY.matchAll(/([MVHvhlC])([^MVHvhlCz]*)/g)) {
    const n = (args.match(/-?(?:\d+\.?\d*|\.\d+)/g) || []).map(Number);
    if (c === 'C') {
      for (let i = 0; i < n.length; i += 6) {
        const [x0, y0] = [x, y], [a, b, e, f, g, h] = n.slice(i, i + 6);
        for (let k = 1; k <= 8; k++) { const t = k / 8, u = 1 - t; x = u * u * u * x0 + 3 * u * u * t * a + 3 * u * t * t * e + t * t * t * g; y = u * u * u * y0 + 3 * u * u * t * b + 3 * u * t * t * f + t * t * t * h; out.push([x, y]); }
      }
      continue;
    }
    for (let i = 0; i < n.length; i += c === 'M' || c === 'l' ? 2 : 1) {
      if (c === 'M') { x = n[i]; y = n[i + 1]; } else if (c === 'l') { x += n[i]; y += n[i + 1]; } else if (c === 'H') x = n[i]; else if (c === 'h') x += n[i]; else if (c === 'V') y = n[i]; else y += n[i];
      out.push([x, y]);
    }
  }
  return out;
})();
// Mekka: Uhrturm, Minarette und Kaaba – steht im Bogen, wenn eine Gebetszeit gerade begonnen hat
const MAKKAH = [[10, 70], [10, 56], [26, 56], [26, 70], [33, 70], [33, 40], [35, 32], [37, 40], [37, 70], [44, 70], [44, 46], [51, 46], [51, 26], [54, 26], [54, 18], [57, 18], [60, 6], [63, 18], [66, 18], [66, 26], [69, 26], [69, 46], [76, 46], [76, 70], [84, 70], [84, 42], [86, 34], [88, 42], [88, 70], [98, 70], [98, 60], [112, 60], [112, 70]];

function moonShape(x, y, height) {
  const k = height / 0.249, out = [];
  for (let i = 0; i < CRESCENT.length; i += 2) out.push([x + (CRESCENT[i] - 0.5) * k, y + (CRESCENT[i + 1] - 0.516) * k]);
  return out;
}
/** Lichtschein: außen kaum sichtbar, innen hell. Am Bildrand wird er schmaler, statt gerade abgeschnitten zu sein. */
function halo(g, x, y, r, c, strength = 1) {
  const rx = g.w ? Math.min(r, x, g.w - x) : r, ry = g.w ? Math.min(r, y) : r;
  for (let i = 0; i < 16; i++) g.dot(x, y, rx * (1 - i / 17), new Color(c, (0.008 + 0.0065 * i) * strength), ry * (1 - i / 17));
}
function sunBody(g, x, y, s, ink, half) {
  if (ink.halo) halo(g, x, y, 15 * s, ink.halo);
  const c = col(ink.body), a0 = half ? 0 : -180;
  for (let a = a0; a < (half ? 181 : 180); a += half ? 30 : 45) { const q = (a * Math.PI) / 180, p = [Math.cos(q), -Math.sin(q)]; g.line([[x + p[0] * 5.7 * s, y + p[1] * 5.7 * s], [x + p[0] * 7.5 * s, y + p[1] * 7.5 * s]], 1.2 * s, c); }
  if (half) g.fill(range(17, (i) => [x + 4.3 * s * Math.cos((i * Math.PI) / 16), y - 4.3 * s * Math.sin((i * Math.PI) / 16)]), c); else g.dot(x, y, 4 * s, c);
}

/**
 * Tagesbogen über der Stadt: tagsüber die Sonne von Shuruq bis Maghrib, nachts der Mond von Maghrib bis Shuruq. Das
 * Gestirn steht dort, wo es beim nächsten Gebet stehen wird – so stimmt das Bild, bis iOS wieder neu zeichnet.
 * s = Strichstärke/Größe der Zeichen, townH = Höhe der Stadt
 */
function arcScene(w, h, s, d, ink, townH = 0) {
  const e = d.next, p = e?.prayer, { t, prev } = d, night = p === 'isha' || p === 'fajr';
  const from = p === 'fajr' ? prev.sunset : night ? t.sunset : t.sunrise, to = p === 'isha' ? t.sunrise + DAY : night ? t.sunrise : t.sunset;
  if (!(to > from)) return null; // Polartag oder Polarnacht: kein Bogen
  const g = canvas(w, h), base = h - 1.6 * s, up = base - 8 * s, rx = w / 2 - 8.5 * s, cx = w / 2;
  const at = (ms) => { const f = Math.PI * Math.min(1, Math.max(0, (ms - from) / (to - from))); return [cx - rx * Math.cos(f), base - up * Math.sin(f), f]; };
  const [bx, by, goal] = at(e.at), edge = goal < 0.02 || goal > Math.PI - 0.02;
  if (night) for (const [x, y, r] of [[0.2, 0.3, 1.2], [0.31, 0.62, 0.8], [0.39, 0.2, 0.9], [0.6, 0.42, 0.8], [0.68, 0.24, 1.2], [0.8, 0.56, 0.9], [0.07, 0.2, 0.8], [0.93, 0.16, 1]]) if (s < 1.5 || x < 0.15 || x > 0.85) g.fill(star(x * w, y * h, r * 1.7 * s), col(ink.rest));
  // Stadt am Horizont, zur Gebetszeit Mekka
  const makkah = d.isNow && s > 1.5, k = makkah ? (townH || up * 0.3) / 60 : Math.min((townH || up * 0.72) / 38, (w * 0.42) / 120), town = makkah ? MAKKAH : TOWN;
  g.fill(town.map(([x, y]) => [cx + (Math.min(118, Math.max(2, x)) - 60) * k, base - (70 - Math.min(70, y)) * k]), col(ink.town));
  if (makkah) g.box(cx + 38 * k, base - 8 * k, 14 * k, Math.max(0.8, 1.7 * k), col(ink.done)); // goldenes Band der Kaaba
  g.box(0, base, w, 0.9 * s, col(ink.ground));
  // Weg: bis zum Gestirn durchgezogen, danach gepunktet
  const spot = (f) => [cx - rx * Math.cos(f), base - up * Math.sin(f)], clear = (pt, r) => Math.hypot(pt[0] - bx, pt[1] - by) > r * s;
  const solid = range(61, (i) => spot((goal * i) / 60)).filter((pt) => clear(pt, 8.6));
  if (solid.length > 1) g.line(solid, 1.5 * s, col(ink.done));
  for (let f = goal, last = [bx, by]; f < Math.PI; f += 0.01) { const pt = spot(f); if (Math.hypot(pt[0] - last[0], pt[1] - last[1]) >= 3.6 * s && clear(pt, 9)) { g.dot(pt[0], pt[1], 0.75 * s, col(ink.rest)); last = pt; } }
  const marks = !night ? [t.sunrise, t.dhuhr, t.asr, t.maghrib] : p === 'fajr' ? [prev.maghrib, prev.isha, prev.lastThird, t.sunrise] : [t.maghrib, t.lastThird, t.fajr + DAY, t.sunrise + DAY];
  for (const m of marks) { if (!Number.isFinite(m)) continue; const [x, y, f] = at(m); if (clear([x, y], 7)) g.dot(x, y, (f <= goal ? 2 : 1.7) * s, col(f <= goal ? ink.done : ink.rest)); }
  if (d.isNow) { g.dot(bx, by, 9.6 * s, new Color(ink.halo || '#FFFFFF', 0.16)); g.dot(bx, by, 7.6 * s, new Color(ink.halo || '#FFFFFF', 0.2)); }
  if (night) { if (ink.halo) halo(g, bx, by, 14 * s, '#F4ECD8', 0.8); g.fill(moonShape(bx, by - 0.4 * s, 10.5 * s), col(night && ink.halo ? ['#F7EFD9'] : ink.body)); } else sunBody(g, bx, by, s, ink, edge);
  return g.image();
}

/** Laterne wie im Ramadan-Logo; x = Mitte, y = oben, height = Höhe */
function lantern(g, x, y, height, ink, s, room) {
  const k = height / 80, P = (a, b) => [x + (a - 20) * k * 1.5, y + (b - 24) * k], c = col(ink.done), body = [P(11, 30.5), P(29, 30.5), P(35, 44.5), P(35, 72.5), P(29, 83.5), P(11, 83.5), P(5, 72.5), P(5, 44.5)];
  if (ink.halo) halo(g, x, y + height * 0.45, room + height * 0.55, '#FFB84D', 1.1);
  g.fill(body, col(ink.glass)); g.line(body, Math.max(0.9, 0.9 * s), c, true);
  g.dot(x, y + 34 * k, 8 * k, col(ink.body), 11.5 * k);
  g.fill([P(12.5, 23), P(27.5, 23), P(24.8, 31), P(15.2, 31)], c); g.fill([P(14, 83), P(26, 83), P(23, 91), P(17, 91)], c);
  g.dot(x, y + 73 * k, 2.6 * k, c);
}
/**
 * Ramadan: eine Kette mit einer Perle für jeden Tag. Die Laterne hängt am heutigen und wandert so durch den Monat;
 * ✦ = ungerade Tage der letzten zehn (Laylat al-Qadr). label steht neben der Laterne auf der freien Seite.
 */
function beadScene(w, h, s, ram, ink, label, font) {
  const g = canvas(w, h), sag = h * 0.17, y0 = 2.8 * s, rtl = C.lang === 'ar';
  const at = (u) => [(rtl ? 1 - u : u) * w, y0 + 4 * sag * u * (1 - u)], bead = (n) => at((n - 0.5) / ram.total);
  g.line(range(41, (i) => at(i / 40)), 0.8 * s, col(ink.ground));
  for (let n = 1; n <= ram.total; n++) {
    const [x, y] = bead(n), done = n < ram.day, odd = n >= 21 && n % 2 === 1;
    if (n === ram.day) continue;
    if (odd) g.fill(star(x, y, 2.9 * s), col(done ? ink.body : ink.rest)); else g.dot(x, y, (done ? 1.75 : 1.4) * s, col(done ? ink.done : ink.rest));
  }
  const [x, y] = bead(ram.day), lx = Math.min(w - 7.6 * s, Math.max(7.6 * s, x));
  g.line([[x, y], [lx, y + 4 * s]], 0.9 * s, col(ink.done)); g.dot(x, y, 2 * s, col(ink.body));
  const low = ink.halo ? 6 * s : 0.4 * s; // Platz für den Schein
  lantern(g, lx, y + 3 * s, h - y - 3 * s - low, ink, s, low);
  const right = lx < w / 2, side = right ? lx - 9 * s : w - lx - 9 * s; // auf der anderen Seite hängt ein Mond, bei viel Platz auch ein Stern
  const hang = (f, l, draw) => { const px = right ? side * f : w - side * f, u = px / w, py = at(rtl ? 1 - u : u)[1]; g.line([[px, py], [px, py + l * s]], 0.7 * s, col(ink.ground)); draw(px, py + l * s); };
  if (side > 26 * s) hang(side > 46 * s ? 0.72 : 0.5, 5.5, (a, b) => g.fill(moonShape(a, b + 4 * s, 8.6 * s), col(ink.done)));
  if (side > 46 * s) hang(0.3, 4, (a, b) => g.fill(star(a, b + 3.4 * s, 4 * s), col(ink.body)));
  if (label) {
    const gap = 10.5 * s, room = (right ? w - lx : lx) - gap, th = font.lineHeight, ty = h - low - th + 1;
    const words = [].concat(label).find((x) => x.length * th * 0.45 <= room) || [].concat(label).pop();
    g.ctx.setFont(font.font); g.ctx.setTextColor(col(ink.body));
    if (right) g.ctx.setTextAlignedLeft(); else g.ctx.setTextAlignedRight();
    g.ctx.drawTextInRect(words, new Rect(right ? lx + gap : 0, ty, room, th + 2));
  }
  return g.image();
}
/** Eid: Girlande mit Monden und Sternen; der Gruß steht in einem flachen Bild in der Mitte, sonst darunter */
function feastScene(w, h, s, ink, label, font) {
  const flat = label && w > h * 3.5, g = canvas(w, h), sag = h * (flat ? 0.12 : 0.1), at = (u) => [u * w, 2 * s + 4 * sag * u * (1 - u)];
  g.line(range(41, (i) => at(i / 40)), 0.8 * s, col(ink.ground));
  (flat ? [0.05, 0.13, 0.21, 0.79, 0.87, 0.95] : w < 80 * s ? [0.12, 0.31, 0.5, 0.69, 0.88] : [0.08, 0.22, 0.36, 0.5, 0.64, 0.78, 0.92]).forEach((u, i) => {
    const [x, y] = at(u), moon = flat ? i % 3 !== 1 : i % 2 === 0, l = (moon ? 5 : 3) * s;
    g.line([[x, y], [x, y + l]], 0.7 * s, col(ink.ground));
    if (moon) g.fill(moonShape(x, y + l + 3.6 * s, 7.4 * s), col(ink.done)); else { if (ink.halo) halo(g, x, y + l + 3 * s, 7 * s, ink.halo); g.fill(star(x, y + l + 3 * s, 3.8 * s), col(ink.body)); }
  });
  if (label) { g.ctx.setFont(font.font); g.ctx.setTextColor(col(ink.body)); g.ctx.setTextAlignedCenter(); g.ctx.drawTextInRect(label, flat ? new Rect(w * 0.22, Math.min(h - font.lineHeight - 1, sag + 6 * s), w * 0.56, font.lineHeight + 2) : new Rect(0, h - font.lineHeight, w, font.lineHeight + 2)); }
  return g.image();
}
/** Das Bild zum Tag: im Ramadan die Laternenkette, an Eid die Girlande, sonst der Bogen */
function motif(w, h, s, d, ink, label, font, townH) {
  if (d.ram) return beadScene(w, h, s, d.ram, ink, label, font);
  if (d.eid) return feastScene(w, h, s, ink, label, font);
  return arcScene(w, h, s, d, ink, townH);
}
/** Ring für das runde Widget: 24 Stunden mit den Gebeten, im Ramadan eine Perle je Tag */
function ringImage(size, d, ink) {
  const g = canvas(size, size), c = size / 2, r = c - 3.2, at = (f, q = r) => [c + q * Math.sin(f * 2 * Math.PI), c - q * Math.cos(f * 2 * Math.PI)];
  if (d.ram) {
    for (let n = 1; n <= d.ram.total; n++) { const [x, y] = at((n - 1) / d.ram.total); if (n === d.ram.day) g.dot(x, y, 3.1, col(ink.body)); else g.dot(x, y, n < d.ram.day ? 1.75 : 1.3, col(n < d.ram.day ? ink.done : ink.rest)); }
    return g.image();
  }
  const noon = d.t.dhuhr, pos = (ms) => (((ms - noon) / DAY) % 1 + 1) % 1; // Dhuhr oben, Mitternacht unten
  const marks = ORDER.map((k) => d.times[k]).filter(Number.isFinite).map(pos), next = pos(d.next.at), back = Math.max(...marks.map((m) => { const x = (((m - next) % 1) + 1) % 1; return x > 0.999 || x < 0.001 ? 0 : x; })); // Gebet davor
  for (let i = 0; i < 48; i++) { const [x, y] = at(i / 48); g.dot(x, y, 0.55, col(ink.rest)); }
  g.line(range(31, (i) => at(next - (1 - back) * (1 - i / 30))), 1.8, col(ink.done));
  for (const m of marks) { const [x, y] = at(m); g.dot(x, y, 1.9, col(ink.done)); }
  const [x, y] = at(next); g.dot(x, y, 3.2, col(ink.body));
  return g.image();
}

// Spitzbogen der Fenster (wie img/bogen-hoch.svg): halbe Breite in jeder Höhe
const ARCH = (() => {
  const pts = range(25, (i) => { const t = i / 24, u = 1 - t; return [3 * u * t * t * 0.26 + t * t * t * 0.5, u * u * u * 31 + 3 * u * u * t * 18 + 3 * u * t * t * 12]; }).reverse(); // [x links, y], von oben nach unten
  return { pts, half(y, tip) { if (y >= tip) return 0.5; const q = (y / tip) * 31; for (let i = 1; i < pts.length; i++) if (pts[i][1] >= q) { const [x0, y0] = pts[i - 1], [x1, y1] = pts[i], f = y1 > y0 ? (q - y0) / (y1 - y0) : 0; return 0.5 - (x0 + (x1 - x0) * f); } return 0.5; } };
})();
/** Ein Fenster bei (x0, y0): Himmel zur Tageszeit, Gestirn, Stadt, unten dunkler Platz für Name und Uhrzeit */
function paneAt(g, x0, y0, w, h, k, state, ram, textH) {
  const L = LOOK[k] || LOOK.isha, c = skyAt(k === 'qiyam' ? -40 : L.alt, !!L.evening, ram), sill = h - textH, z = Math.min(w / 120, sill / 60), ox = x0 + (w - 120 * z) / 2, top = sill - 69 * z, tip = Math.min(h * 0.31, w * 0.42);
  const dim = state === 'passed' ? 0.55 : 1, shade = (v) => hexOf(v.map((q) => q * dim)), mid = x0 + w / 2;
  // Himmel: deckende Streifen im Bogen; jeder reicht unter den nächsten, sonst schimmert an den Kanten der Hintergrund durch
  for (let y = 0; y < sill; y += 0.5) {
    const f = (y - top) / (sill - top), hw = ARCH.half(y + 0.25, tip) * w, sky = f < 0.45 ? mixC(c.top, c.mid, Math.max(0, f / 0.45)) : mixC(c.mid, c.low, (f - 0.45) / 0.55);
    if (hw > 0) g.box(mid - hw, y0 + y, hw * 2, Math.min(2, sill - y), new Color(shade(sky)));
  }
  // Platz für die Schrift halb durchsichtig: Bei „klaren“ und getönten Symbolen malt iOS Bilder weiß aus – so bleibt sie lesbar
  const ground = c.low.map((v, i) => v * 0.2 + [7, 17, 40][i] * 0.8), edge = [...[sill, Math.max(sill, tip), h - 2.5].map((y) => [ARCH.half(y, tip) * w, y0 + y]), [w / 2 - 2.5, y0 + h]];
  g.fill([...edge.map(([q, y]) => [mid - q, y]), ...edge.reverse().map(([q, y]) => [mid + q, y])], new Color(shade(ground), state === 'passed' ? 0.26 : 0.34));
  // Lichtschein und Gestirn: Kreise als ganze Flächen, am Bogen und am Horizont abgeschnitten
  const light = L.moon ? [243, 235, 211] : k === 'dhuhr' ? [255, 246, 214] : k === 'maghrib' ? [255, 150, 84] : [255, 206, 128], gx = ox + L.glow[0] * z, gy = top + L.glow[1] * z;
  const disc = (cx, cy, r, color, a) => {
    const from = Math.acos(Math.min(1, cy / r)), to = Math.acos(Math.max(-1, (cy - sill) / r)), left = [], right = [];
    for (let i = 0; i <= 22; i++) { const t = from + ((to - from) * i) / 22, y = cy - r * Math.cos(t), q = r * Math.sin(t), hw = ARCH.half(y, tip) * w; left.push([Math.min(mid + hw, Math.max(mid - hw, cx - q)), y0 + y]); right.push([Math.max(mid - hw, Math.min(mid + hw, cx + q)), y0 + y]); }
    g.fill([...left, ...right.reverse()], new Color(color, a));
  };
  const reach = (L.moon ? 32 : 54) * z, rings = Math.min(26, Math.round(reach / 1.5) + 4);
  for (let i = 0; i < rings; i++) disc(gx, gy, reach * (1 - i / (rings + 0.5)), hexOf(light), ((L.moon ? 0.32 : 0.62) / rings) * dim);
  for (const [x, y, r] of STARS.slice(0, k === 'qiyam' ? 11 : L.stars || 0)) { const py = top + y * z; if (py > 0 && Math.abs(x - 60) * z < ARCH.half(py, tip) * w - 1) g.dot(ox + x * z, y0 + py, Math.max(0.4, r * z * 1.3), new Color('#FFFFFF', 0.85 * dim)); }
  if (L.sun) disc(ox + L.sun[0] * z, top + L.sun[1] * z, L.sun[2] * z * 1.15, k === 'maghrib' ? '#FFC482' : '#FFEEC4', dim);
  if (L.moon) g.fill(moonShape(ox + (k === 'qiyam' ? 60 : L.moon[0]) * z, y0 + top + (k === 'qiyam' ? 24 : L.moon[1]) * z, Math.max(5, L.moon[2] * 2.3 * z)), new Color('#F3EBD3', dim));
  g.fill([[x0, y0 + sill + 0.5], ...TOWN.map(([x, y]) => [Math.min(x0 + w, Math.max(x0, ox + (x < 0 ? -999 : x > 119 ? 999 : x) * z)), y0 + Math.min(sill + 0.5, top + y * z)])], new Color(shade(ground)));
  // Rahmen
  const line = ARCH.pts.map(([x, y]) => [x0 + x * w, y0 + (y / 31) * tip]), frame = [...line.slice().reverse(), ...line.map(([x, y]) => [2 * x0 + w - x, y]), [x0 + w, y0 + h - 2.5], [x0 + w - 2.5, y0 + h], [x0 + 2.5, y0 + h], [x0, y0 + h - 2.5]];
  if (state === 'next') for (const [lw, a] of [[5, 0.1], [3, 0.2]]) g.line(frame, lw, new Color(ram ? '#F2B54C' : '#D8B26E', a), true);
  g.line(frame, state === 'next' ? 1.5 : 0.8, new Color(ram ? '#F2B54C' : '#D8B26E', state === 'next' ? 1 : state === 'passed' ? 0.22 : 0.42), true);
}
/** Mehrere Fenster nebeneinander als ein Bild; rows = [[Gebet, …], …] */
function panes(w, h, gap, rows, d, textH) {
  const pad = 2.5, g = canvas(w + pad * 2, h + pad * 2), ph = (h - gap * (rows.length - 1)) / rows.length;
  rows.forEach((keys, r) => { const pw = (w - gap * (keys.length - 1)) / keys.length; keys.forEach((k, i) => { const st = rowState(d, k); paneAt(g, pad + i * (pw + gap), pad + r * (ph + gap), pw, ph, k, st.isNext ? 'next' : st.passed ? 'passed' : '', !!d.ram, textH); }); });
  return g.image();
}

// Kaaba als kleines Zeichen (für „jetzt“)
function kaabaImage(pt, color) {
  const px = pt * 3, ctx = new DrawContext();
  ctx.size = new Size(px, px); ctx.opaque = false; ctx.respectScreenScale = false;
  const k = px / 24, P = (x, y) => new Point(x * k, y * k);
  const body = new Path();
  [P(4, 8), P(12, 4.5), P(20, 8), P(20, 17.5), P(12, 21), P(4, 17.5)].forEach((q, i) => (i ? body.addLine(q) : body.move(q)));
  body.closeSubpath();
  ctx.addPath(body); ctx.setFillColor(color); ctx.fillPath();
  const band = new Path(); band.move(P(4, 10.6)); band.addLine(P(12, 14)); band.addLine(P(20, 10.6));
  ctx.addPath(band); ctx.setStrokeColor(new Color('#D8B26E')); ctx.setLineWidth(1.6 * k); ctx.strokePath();
  return ctx.getImage();
}
function kaaba(stack, pt, color) {
  try { const img = stack.addImage(kaabaImage(pt, color)); img.imageSize = new Size(pt, pt); return img; } catch { return null; }
}

function logo(stack, d, pt) {
  try { const img = stack.addImage(logoImage(!!d.ram, pt)); img.imageSize = new Size(pt, pt); return img; } catch { return null; }
}

// ---------- Bausteine ----------
function text(stack, s, font, color, opts = {}) {
  const t = stack.addText(String(s));
  t.font = font; t.textColor = color;
  t.lineLimit = 1;
  t.minimumScaleFactor = opts.scale ?? 0.7;
  if (opts.opacity != null) t.textOpacity = opts.opacity;
  return t;
}
function hstack(parent, spacing = 0) { const s = parent.addStack(); s.layoutHorizontally(); s.centerAlignContent(); s.spacing = spacing; return s; }
/** Feste Höhe: Schriften haben je nach Sprache andere Zeilenhöhen – so passt trotzdem immer alles */
function fix(stack, height, width = 0) { stack.size = new Size(width, height); return stack; }
function vstack(parent, spacing = 0) { const s = parent.addStack(); s.layoutVertically(); s.spacing = spacing; return s; }
function symbol(stack, prayer, size, color) {
  try {
    const sf = SFSymbol.named(SYMBOL[prayer] || 'moon.stars.fill');
    sf.applyFont(Font.semiboldSystemFont(size));
    const img = stack.addImage(sf.image);
    img.imageSize = new Size(size + 2, size + 2);
    img.tintColor = color;
    return img;
  } catch { return null; }
}
const rowState = (d, k) => {
  const at = d.times[k];
  const isNext = d.next && k === d.next.prayer && sameDay(d.next.date, d.D);
  return { at, isNext, passed: !isNext && Number.isFinite(at) && at <= d.now };
};

/** Bild in fester Größe, auf Wunsch mittig; scheitert das Zeichnen, fehlt nur das Bild */
function picture(parent, make, w, h, centered = false) {
  let img = null;
  try { img = make(); } catch (e) { console.log('Bild: ' + e); }
  if (!img) return null;
  const row = centered ? hstack(parent) : parent;
  if (centered) row.addSpacer();
  const el = row.addImage(img); el.imageSize = new Size(w, h);
  if (centered) row.addSpacer();
  return el;
}
const inkOf = (d) => (d.ram ? AMBER : HOME);
const accent = (d) => new Color(d.ram ? '#F2B54C' : '#D8B26E');

function newWidget(family, d) {
  const w = new ListWidget();
  w.backgroundGradient = (() => { const g = new LinearGradient(); g.colors = [new Color('#030A1E'), new Color('#10244C')]; g.locations = [0, 1]; return g; })();
  try { w.backgroundImage = skyImage(family, d); } catch (e) { console.log('Himmel: ' + e); }
  return w;
}

// ---------- Größen ----------
function small(d) {
  const w = newWidget('small', d), W = widgetSize('small')[0], gold = accent(d), scene = W >= 155, size = scene ? 11 : 11.5; // iPhone SE: kein Platz für das Bild
  const head = !d.ram || !scene, pic = !scene ? 0 : d.ram ? 33 : Math.min(26, W - 134), gap = scene ? 1 : 4, rowH = (W - 19 - (head ? 15 : 0) - pic - gap) / ORDER.length;
  w.setPadding(10, 11, 9, 11);
  if (head) {
    const x = fix(hstack(w, 5), 15);
    logo(x, d, 14);
    text(x, C.name || 'Athan', Font.semiboldSystemFont(11), INK2, { scale: 0.75 });
    x.addSpacer(22); // Platz für den Mond
  }
  if (scene) picture(w, () => motif(W - 22, pic, 0.92, d, inkOf(d), d.ram ? say('{n}. Ramadan', d.ram.day) : d.eid ? say('Eid Mubarak') : '', { font: Font.semiboldSystemFont(11), lineHeight: 13.2 }), W - 22, pic);
  w.addSpacer(gap);
  for (const k of ORDER) {
    const st = rowState(d, k), fast = d.ram && !st.isNext && (k === 'fajr' || k === 'maghrib');
    const row = fix(hstack(w), rowH, W - 22);
    row.setPadding(0, 5, 0, 5);
    if (st.isNext) { row.backgroundColor = PILL; row.cornerRadius = 6; row.borderWidth = 0.7; row.borderColor = new Color('#D8B26E', 0.55); }
    text(row, nameOf(k), serif(size, st.isNext), st.isNext || fast ? gold : INK, { opacity: st.passed ? 0.5 : 1 });
    row.addSpacer();
    text(row, fmt(st.at), digits(size, st.isNext ? 'bold' : 'semibold'), st.isNext || fast ? gold : INK, { opacity: st.passed ? 0.5 : 1 });
  }
  return w;
}

// Auf einen Blick (CarPlay): nächstes Gebet groß, darunter das danach. Helle Schrift – CarPlay zeigt
// Widgets wie StandBy und blendet den Hintergrund teils aus.
function glance(d) {
  const w = newWidget('small', d);
  w.setPadding(12, 13, 11, 13);
  const head = hstack(w, 5);
  logo(head, d, 13);
  text(head, C.name || 'Athan', Font.semiboldSystemFont(11), INK2, { scale: 0.7 });
  w.addSpacer();
  if (!d.next) return w;
  const nm = hstack(w, 6), [a, n] = pair(d), gold = accent(d);
  if (d.isNow) kaaba(nm, 19, INK); else symbol(nm, d.next.prayer, 15, gold);
  text(nm, a[0], serif(22, true), INK, { scale: 0.6 });
  text(w, fmt(d.next.at), digits(38, 'semibold'), gold, { scale: 0.55 });
  if (n) {
    w.addSpacer(2);
    const b = hstack(w, 5);
    text(b, n[0], Font.mediumSystemFont(12), INK2, { scale: 0.7 });
    b.addSpacer();
    text(b, n[1], digits(12, 'medium'), INK2, { scale: 0.7 });
  }
  return w;
}

// Name und Uhrzeit auf den Fenstern; das Bild darunter malt panes()
function paneTexts(parent, keys, d, pw, ph, gap, nameSize, timeSize) {
  const row = parent.addStack(); row.layoutHorizontally(); row.spacing = gap;
  for (const k of keys) {
    const st = rowState(d, k), gold = accent(d), fast = d.ram && !st.isNext && (k === 'fajr' || k === 'maghrib'), op = { opacity: st.passed ? 0.55 : 1, scale: 0.55 };
    const col = vstack(row, 0); col.size = new Size(pw, ph);
    col.addSpacer();
    const a = fix(hstack(col), nameSize * 1.25, pw); a.addSpacer(); text(a, nameOf(k), serif(nameSize, st.isNext), st.isNext ? gold : INK, op); a.addSpacer();
    const b = fix(hstack(col), timeSize * 1.2, pw); b.addSpacer(); text(b, pw < 60 ? bare(fmt(st.at)) : fmt(st.at), digits(timeSize, st.isNext ? 'bold' : 'semibold'), st.isNext || fast ? gold : INK, op); b.addSpacer();
    col.addSpacer(4);
  }
}
/** Fenster wie auf der Startseite der App: ein Bild mit allen Bögen, darauf Namen und Zeiten */
function windows(parent, rows, d, w, h, gap, nameSize, timeSize, textH) {
  const box = parent.addStack(); box.size = new Size(w + 5, h + 5); box.layoutVertically(); box.setPadding(2.5, 2.5, 2.5, 2.5); box.spacing = gap;
  try { box.backgroundImage = panes(w, h, gap, rows, d, textH); } catch (e) { console.log('Fenster: ' + e); }
  const ph = (h - gap * (rows.length - 1)) / rows.length;
  for (const keys of rows) paneTexts(box, keys, d, (w - gap * (keys.length - 1)) / keys.length, ph, gap, nameSize, timeSize);
}

function medium(d) {
  const w = newWidget('medium', d), [W, H] = widgetSize('medium'), inner = W - 28, gold = accent(d);
  w.setPadding(11, 11.5, 9, 11.5);
  const hero = (parent) => {
    const nx = fix(hstack(parent, 7), 26);
    if (d.isNow) kaaba(nx, 17, INK);
    text(nx, shownName(d, d.next), serif(21, true), INK, { scale: 0.6 });
    if (C.lang !== 'ar' && !d.isNow) text(nx, NAMES[d.next.prayer][1], arabic(14), gold); // auf Arabisch steht der Name schon da
    return nx;
  };
  if (d.ram) { // Laternenkette über die ganze Breite, darunter Name und Zeit
    const day = say('Ramadan, Tag {n}', d.ram.day);
    picture(w, () => motif(inner, 32, 1, d, AMBER, C.name ? [`${C.name}${C.lang === 'ar' ? '،' : ','} ${day}`, day] : day, { font: Font.semiboldSystemFont(11.5), lineHeight: 14 }), inner, 32, true);
    if (d.next) {
      const nx = hero(w), side = sideLabel(d); nx.setPadding(0, 2.5, 0, 2.5);
      nx.addSpacer();
      if (side) text(nx, side, Font.regularSystemFont(10.5), INK2);
      text(nx, focusTime(d), digits(18, 'semibold'), gold);
    }
  } else { // links Ort und Gebet, in der Mitte der Bogen, rechts Datum und Zeit
    const top = hstack(w); top.setPadding(0, 2.5, 0, 2.5);
    const left = vstack(top, 1), head = fix(hstack(left, 5), 15);
    logo(head, d, 15);
    text(head, C.name || 'Athan', Font.semiboldSystemFont(11.5), INK2);
    if (d.next) hero(left);
    top.addSpacer();
    const aw = Math.round(inner * (d.isNow ? 0.25 : 0.3));
    picture(top, () => motif(aw, 41, 1.05, d, HOME, d.eid ? say('Eid Mubarak') : '', { font: Font.semiboldSystemFont(11), lineHeight: 13.2 }), aw, 41);
    top.addSpacer();
    const right = vstack(top, 1); right.size = new Size(Math.round(inner * (d.isNow ? 0.32 : 0.25)), 0);
    const line = (h, s, f, color) => { const x = fix(hstack(right), h); x.addSpacer(); text(x, s, f, color, { scale: 0.6 }); }; // auf einer Höhe mit Ort und Gebet
    line(15, sideLabel(d) || gregText(d.now, { weekday: 'short', day: 'numeric', month: 'short' }), Font.regularSystemFont(11.5), INK3);
    if (d.next) line(26, focusTime(d), digits(19, 'semibold'), gold);
  }
  w.addSpacer();
  windows(w, [ORDER], d, inner, H - (d.ram ? 92 : 78), 4, 10, 12, 33);
  return w;
}

// Groß; shape „tall“ = ganze Seite (iOS 27), „wide“ = extragroß auf dem iPad. k = Maßstab der Schrift
function large(d, shape = 'large') {
  const [W, H] = widgetSize(shape), tall = shape === 'tall', wide = shape === 'wide', tight = !tall && H < 350, k = tall ? 1.18 : tight ? 0.88 : 1; // tight: iPhone SE und mini
  const w = newWidget(shape, d), inner = W - 30, gold = accent(d), sp = specialDay(d.now, C.tz, C.hijriAdj || 0);
  w.setPadding(tall ? 17 : 13, 12.5, tall ? 14 : 11, 12.5);
  const head = fix(hstack(w, 7), tall ? 36 : 30, inner + 5); head.setPadding(0, 2.5, 0, 2.5);
  logo(head, d, tall ? 29 : 24);
  const l = vstack(head, 0);
  text(l, C.name || 'Athan', Font.semiboldSystemFont(tall ? 15 : 13), INK);
  text(l, gregText(d.now, { weekday: 'long', day: 'numeric', month: 'long' }), Font.regularSystemFont(tall ? 12.5 : 11), INK2);
  head.addSpacer();
  const right = vstack(head, 0); right.size = new Size(tall ? 108 : 102, 0);
  for (const [s, f, c] of [[hijriText(d.now, 'ar').replace(/\s*\d{4}$/, ''), arabic(tall ? 16 : 14), gold], ...(C.lang === 'ar' ? [] : [[hijriText(d.now, C.lang || 'de').replace(/\s*\d{4}$/, ''), Font.regularSystemFont(tall ? 12.5 : 11), INK2]])]) { const x = fix(hstack(right), C.lang === 'ar' || c === INK2 ? 14 : 17); x.addSpacer(); text(x, s, f, c, { scale: 0.7 }); }
  w.addSpacer(tall ? 10 : tight ? 3 : 6);
  const paneH = tall ? 240 : H < 315 ? 106 : tight ? 122 : 132, size = 23 * k;
  if (d.ram) {
    const h = tall ? 66 : tight ? 40 : 46;
    picture(w, () => motif(inner, h, tall ? 1.6 : 1.25, d, AMBER, say('Ramadan, Tag {n}', d.ram.day), { font: Font.semiboldSystemFont(tall ? 16 : 13), lineHeight: tall ? 19 : 15.6 }), inner, h, true);
    w.addSpacer();
    if (d.next) {
      const a = fix(hstack(w), tall ? 17 : 14); a.setPadding(0, 2.5, 0, 2.5); text(a, nextLabel(d), Font.regularSystemFont(tall ? 13 : 11), INK2);
      const nx = fix(hstack(w, 8), tall ? 38 : 30, inner + 5); nx.setPadding(0, 2.5, 0, 2.5);
      if (d.isNow) kaaba(nx, 20, INK);
      text(nx, shownName(d, d.next), serif(tall ? 31 : 24, true), INK, { scale: 0.6 });
      if (C.lang !== 'ar') text(nx, NAMES[d.next.prayer][1], arabic(tall ? 20 : 16), gold);
      nx.addSpacer();
      text(nx, focusTime(d), digits(tall ? 30 : 23, 'semibold'), gold);
    }
    w.addSpacer(tall ? 9 : tight ? 3 : 5);
    const chips = fix(hstack(w, 7), tall ? 26 : 21); chips.setPadding(0, 2.5, 0, 2.5);
    for (const e of d.fast) {
      const c = hstack(chips, 5); c.setPadding(3 * k, 9, 3 * k, 9); c.cornerRadius = 11; c.backgroundColor = new Color('#F2B54C', 0.14); c.borderWidth = 0.7; c.borderColor = new Color('#F2B54C', 0.4);
      text(c, say(e.prayer === 'fajr' ? 'Suhoor bis' : 'Iftar'), Font.mediumSystemFont(tall ? 13 : 11), INK2); text(c, fmt(e.at), digits(tall ? 14 : 12, 'semibold'), gold);
    }
    w.addSpacer();
  } else {
    // Bogen wie auf der Startseite, darin das nächste Gebet
    const h = tall ? Math.min(210, H - paneH - 115) : H - paneH - (tight ? 87 : 92), s = tall ? 2.2 : tight ? 1.7 : 1.9, from = (tall ? (d.eid ? 26 : 24) : d.eid ? 21.5 : d.isNow ? 17.5 : 16) * s, end = from + 69 * k, box = w.addStack(); box.size = new Size(inner + 5, h); box.layoutVertically();
    try { const img = motif(inner + 5, h, s, d, HOME, '', null, Math.max(12, Math.min(tall ? 74 : 60, h - end - 3))); if (img) box.backgroundImage = img; } catch (e) { console.log('Bogen: ' + e); }
    const mid = (height, f) => { const x = fix(hstack(box, 7), height * k, inner + 5); x.addSpacer(); f(x); x.addSpacer(); };
    box.addSpacer(from);
    if (d.next) {
      mid(14, (x) => text(x, d.eid ? say(sp.text, sp.n) : nextLabel(d), Font.regularSystemFont(Math.round(11 * k) - (tall && d.isNow ? 1 : 0)), INK2, { scale: 0.7 }));
      mid(28, (x) => { text(x, shownName(d, d.next), serif(size, true), INK, { scale: 0.6 }); if (C.lang !== 'ar') text(x, NAMES[d.next.prayer][1], arabic(16 * k), gold); });
      mid(27, (x) => text(x, focusTime(d), digits(size, 'semibold'), gold));
    }
    box.addSpacer();
    w.addSpacer();
  }
  if (wide) windows(w, [ORDER], d, inner, paneH, 7, 14, 17, 45);
  else windows(w, [['fajr', 'sunrise', 'dhuhr'], ['asr', 'maghrib', 'isha']], d, inner, paneH, tall ? 8 : 6, tall ? 15 : 12.5, tall ? 18 : 14.5, tall ? 46 : 37);
  w.addSpacer(tall ? 9 : tight ? 3 : 5);
  const foot = fix(hstack(w), tall ? 16 : 14, inner + 5); foot.setPadding(0, 4, 0, 4);
  const small = tall ? 12.5 : 11, ill = moonIllumination(d.now), items = [[nameOf('qiyam'), fmt(d.times.qiyam)], [say('Mitternacht'), fmt(d.t.midnight)], [say('Mond'), `${Math.round(ill.fraction * 100)} %`]];
  if (sp && sp.kind !== 'ramadan' && sp.kind !== 'eid') items.splice(1, 2, [say(sp.text, sp.n), '']); // z. B. „Noch 12 Tage bis Ramadan“
  items.forEach(([n, v], i) => { if (i) foot.addSpacer(); const x = hstack(foot, 4); if (n === say('Mond')) picture(x, () => moonImage(13, d), 13, 13); text(x, n, Font.regularSystemFont(small), v ? INK3 : gold, { scale: 0.7 }); if (v) text(x, v, digits(small + 0.5, 'medium'), INK2); });
  return w;
}

// Sperrbildschirm (iOS färbt selbst ein): oben der Tagesbogen, im Ramadan die Laternenkette, darunter groß das nächste
// Gebet mit Symbol und klein das danach; zur Gebetszeit lädt das Widget neu und rückt eins weiter.
const WHITE = new Color('#FFFFFF'), SILVER = new Color('#B4B4B4');
function lockRect(d) {
  const w = new ListWidget();
  w.setPadding(0, 1, 0, 1);
  if (!d.next) { text(w, 'Athan', Font.semiboldSystemFont(15), WHITE); return w; }
  const [W] = screen(), bw = Math.round(W > 450 ? 141 : W * 0.358), bh = W < 380 ? 25 : 27, [a, b] = pair(d); // zusammen höchstens 60 Punkte hoch
  picture(w, () => motif(bw, bh, bh / 30, d, LOCK, d.ram ? say('{n}. Ramadan', d.ram.day) : d.eid ? say('Eid Mubarak') : '', { font: Font.semiboldSystemFont(11), lineHeight: 13.2 }), bw, bh, true);
  const x = fix(hstack(w, 5), 18);
  if (d.isNow) kaaba(x, 13, WHITE); else symbol(x, a[2], 11, WHITE);
  text(x, a[0], Font.semiboldSystemFont(15), WHITE, { scale: 0.6 });
  x.addSpacer();
  text(x, a[1], Font.semiboldRoundedSystemFont(15), WHITE, { scale: 0.6 });
  if (b) {
    const y = fix(hstack(w, 5), 14);
    symbol(y, b[2], 9, SILVER);
    text(y, b[0], Font.mediumSystemFont(12), SILVER);
    y.addSpacer();
    text(y, b[1], Font.mediumRoundedSystemFont(12), SILVER);
  }
  return w;
}
function lockCircle(d) {
  const w = new ListWidget();
  w.addAccessoryWidgetBackground = true;
  w.setPadding(0, 0, 0, 0);
  if (!d.next) return w;
  const [a] = pair(d), size = screen()[0] < 380 ? 56 : 60, out = hstack(w); out.addSpacer();
  const box = out.addStack(); box.size = new Size(size, size); box.layoutVertically(); out.addSpacer();
  try { box.backgroundImage = ringImage(size, d, LOCK); } catch (e) { console.log('Ring: ' + e); }
  const mid = (f) => { const x = hstack(box); x.addSpacer(); f(x); x.addSpacer(); };
  box.addSpacer();
  mid((x) => { if (d.isNow) kaaba(x, 12, WHITE); else symbol(x, d.next.prayer, 10, WHITE); });
  mid((x) => text(x, bare(fmt(d.next.at)), Font.semiboldRoundedSystemFont(14), WHITE, { scale: 0.6 }));
  mid((x) => text(x, a[0].replace(/ (bis|until)$/, ''), Font.semiboldSystemFont(9.5), new Color('#DADADA'), { scale: 0.6 }));
  box.addSpacer();
  return w;
}
function lockInline(d) {
  const w = new ListWidget();
  if (!d.next) { w.addText('Athan'); return w; }
  const [a] = pair(d);
  try { const img = w.addImage(SFSymbol.named(d.ram && !d.isNow ? 'moon.stars.fill' : SYMBOL[d.next.prayer] || 'moon.stars.fill').image); img.imageSize = new Size(12, 12); } catch { /* ohne Symbol */ }
  w.addText(`${a[0]} ${a[1]}`);
  return w;
}

function placeless() {
  const w = new ListWidget();
  const g = new LinearGradient(); g.colors = [new Color('#071430'), new Color('#183568')]; g.locations = [0, 1];
  w.backgroundGradient = g;
  const h = hstack(w, 8);
  try { const img = h.addImage(logoImage(false, 26)); img.imageSize = new Size(26, 26); } catch { /* ohne Logo */ }
  text(h, 'Athan', serif(18, true), GOLD);
  return w;
}

function build(family, now = Date.now()) {
  if (!hasPlace()) return placeless();
  const d = dayData(now);
  let w;
  switch (family) {
    case 'medium': w = medium(d); break;
    case 'accessoryRectangular': w = lockRect(d); break;
    case 'accessoryCircular': w = lockCircle(d); break;
    case 'accessoryInline': w = lockInline(d); break;
    case 'small': w = GLANCE ? glance(d) : small(d); break;
    default: w = large(d, /large./i.test(family) || family === 'extraLarge' ? (screen()[0] < 700 ? 'tall' : 'wide') : 'large'); // extragroß heißt auf dem iPhone „ganze Seite“ (iOS 27)
  }
  w.refreshAfterDate = new Date(refreshAt(family, d));
  return w;
}

// Wann soll iOS neu zeichnen? iOS erlaubt nur rund 40 Aktualisierungen am Tag – sind sie verbraucht, kommt das
// Umschalten zum Gebet zu spät. Darum nur, wenn sich wirklich etwas ändert (rund 20-mal am Tag):
// zum nächsten Gebet, nach „seit …“, um Mitternacht (Datum) und in der Dämmerung für die Himmelsfarben.
const SKY_STEPS = [-14, -8, -3, 4, 12]; // Sonnenhöhen, bei denen der Himmel sichtbar anders aussieht
function refreshAt(family, d) {
  const now = d.now, marks = [];
  if (d.upcoming) marks.push(d.upcoming.at);
  if (d.isNow) marks.push(d.next.at + NOW_WINDOW);
  if (!marks.length) marks.push(now + 60 * MIN);
  let when = Math.min(...marks);
  const z = zonedParts(now, C.tz), midnight = now + DAY - ((z.h * 60 + z.min) * MIN + (now % MIN));
  if (d.ram || d.eid) when = Math.min(when, midnight); // die Laterne rückt weiter, auch auf dem Sperrbildschirm
  if (!family.startsWith('accessory')) {
    when = Math.min(when, midnight);
    let last = sunAltitude(now, C.lat, C.lon);
    for (let t = now + 5 * MIN; t < when; t += 5 * MIN) {
      const alt = sunAltitude(t, C.lat, C.lon);
      if (t - now >= 15 * MIN && SKY_STEPS.some((s) => (last < s) !== (alt < s))) { when = t; break; }
      last = alt;
    }
  }
  return Math.max(when + 1500, now + MIN);
}

// Zeichnen darf nie ganz scheitern: im Zweifel eine schlichte Liste ohne Himmel statt einer Fehlermeldung
function safeBuild(family, now) {
  try { return build(family, now); }
  catch (e) {
    console.log('Darstellung: ' + e);
    const w = new ListWidget();
    w.backgroundColor = new Color('#0A1A36');
    try {
      const e1 = upcomingEvents({ lat: C.lat, lon: C.lon, tz: C.tz }, C.calc, now, 2).slice(0, 4);
      for (const x of e1) w.addText(`${nameOf(x.prayer)} ${fmt(x.at)}`).textColor = INK;
      w.refreshAfterDate = new Date(e1[0].at + 1500);
    } catch { w.addText('Athan').textColor = INK; }
    return w;
  }
}

// Jetzt ist nicht der Moment eines Gebets → Zeit für eine kurze Internet-Anfrage
function calm(now) {
  try { return !upcomingEvents({ lat: C.lat, lon: C.lon, tz: C.tz }, C.calc, now - 3 * MIN, 1).some((e) => e.at > now - 3 * MIN && e.at < now + MIN); }
  catch { return true; }
}

async function main() {
  const state = readState(), widget = config.runsInWidget, family = widget ? config.widgetFamily || 'small' : 'large';
  useConfig(savedConfig(state));
  let w;
  const draw = () => { w = safeBuild(family, Date.now()); if (widget) Script.setWidget(w); };
  draw(); // zuerst zeichnen – was danach aus dem Internet kommt, darf das nicht aufhalten
  if (!widget || calm(Date.now())) {
    const asked = await fetchConfig(state, Date.now(), !widget);
    if (asked === 'neu') { useConfig(savedConfig(state)); draw(); }
    if (!widget || !asked) await selfUpdate(state, Date.now(), !widget); // im Widget höchstens eine Anfrage pro Lauf
  }
  if (!widget) await w.presentLarge(); // Tippen aufs Widget: große Ansicht, holt sich gleich den neuesten Stand
  Script.complete();
}

await main();
