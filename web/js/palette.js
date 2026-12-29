// Himmelsfarben nach Sonnenhöhe – gemeinsam für die App und das iPhone-Widget.
// Zwei Verläufe: Morgen (Fajr → Shuruq → Vormittag) und Abend (Asr → Maghrib → Isha).

export const NIGHT = { top: '#01040C', mid: '#030916', low: '#07112A', glow: [40, 60, 140, 0], stars: 1 };
export const NOON = { top: '#0C467E', mid: '#18659C', low: '#24709C', glow: [255, 245, 210, 0.10], stars: 0 };
export const MORNING = [
  { a: -90, ...NIGHT },
  { a: -18, top: '#030A1E', mid: '#081633', low: '#10244C', glow: [90, 80, 160, 0.08], stars: 0.95 },
  { a: -12, top: '#0B1440', mid: '#1E225A', low: '#3A2F68', glow: [180, 120, 190, 0.22], stars: 0.6 },
  { a: -5, top: '#141C52', mid: '#3A2F6A', low: '#6A4272', glow: [236, 150, 150, 0.32], stars: 0.2 },
  { a: 2, top: '#1B2E66', mid: '#4A4A80', low: '#7A5068', glow: [250, 175, 120, 0.40], stars: 0 },
  { a: 12, top: '#143C70', mid: '#2B5A8A', low: '#3F6A8A', glow: [255, 215, 150, 0.22], stars: 0 },
  { a: 35, top: '#0E447A', mid: '#1B6296', low: '#2A6E98', glow: [255, 240, 200, 0.12], stars: 0 },
  { a: 90, ...NOON },
];
export const EVENING = [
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
export function skyAt(alt, evening, ramadan = false) {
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
export const LOOK = {
  fajr: { alt: -7, stars: 7, moon: [86, 27, 5.5], glow: [18, 70] },
  sunrise: { alt: 1, sun: [30, 63, 8], glow: [30, 64] },
  dhuhr: { alt: 45, sun: [60, 27, 6.5], glow: [60, 27] },
  asr: { alt: 15, evening: true, sun: [86, 37, 7], glow: [86, 37] },
  maghrib: { alt: 0, evening: true, sun: [89, 64, 9], glow: [89, 65] },
  isha: { alt: -19, evening: true, stars: 11, moon: [38, 29, 7], glow: [38, 29] },
};
export const STARS = [[16, 34, 0.7], [28, 22, 0.9], [50, 12, 0.7], [70, 18, 1], [98, 40, 0.8], [60, 31, 0.6], [104, 54, 0.7], [18, 52, 0.6], [76, 44, 0.6], [52, 40, 0.8], [34, 46, 0.5]];
// Stadt mit Kuppel und zwei Minaretten
export const CITY = 'M-10 101V67H6v-4h9v4h5V49h-1.6v-2H20V39l3-7 3 7v8h1.6v2H26v18h7v-6h7v3h3.4C39.6 55 50 48.5 60 41.5 70 48.5 80.4 55 76.6 64H80v-3h7v6h7V49h-1.6v-2H94V39l3-7 3 7v8h1.6v2H100v18h6v-5h8v5h16v34z';
