// Fenster: derselbe Blick über die Stadt zu sechs Tageszeiten. Die Farben sind die des App-Himmels (palette.js) beim
// jeweiligen Sonnenstand – im Ramadan also ebenfalls violett.
import { skyAt } from './palette.js';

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
const rgb = (c) => `rgb(${c.map(Math.round).join(',')})`;

/** Ganzes Fenster: Bild im Spitzbogen und sein Rahmen */
export const windowFrame = (prayer, key, ramadan) => `<span class="w-pane">${windowArt(prayer, key, ramadan)}</span><svg class="w-frame" aria-hidden="true"><use href="#i-arch" width="100%" height="100%"/></svg><svg class="w-frame tall" aria-hidden="true"><use href="#i-arch-tall" width="100%" height="100%"/></svg>`;

/** SVG mit Himmel und Stadt; key macht die Farbverläufe im Dokument eindeutig. */
function windowArt(prayer, key, ramadan = false) {
  const L = LOOK[prayer], c = skyAt(L.alt, !!L.evening, ramadan), id = `${key}-${prayer}`, g = L.glow;
  const ground = c.low.map((v, i) => v * 0.2 + [7, 17, 40][i] * 0.8);
  const light = L.moon ? '243,235,211' : prayer === 'dhuhr' ? '255,246,214' : prayer === 'maghrib' ? '255,150,84' : '255,206,128';
  const moon = L.moon && `<path d="M${L.moon[0] + L.moon[2] * 0.35} ${L.moon[1] - L.moon[2]}a${L.moon[2]} ${L.moon[2]} 0 1 0 ${L.moon[2] * 0.6} ${L.moon[2] * 1.55}a${L.moon[2] * 0.82} ${L.moon[2] * 0.82} 0 1 1 ${-L.moon[2] * 0.6} ${-L.moon[2] * 1.55}z" fill="#F3EBD3"/>`;
  return `<svg class="w-art" viewBox="0 0 120 100" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><defs>
    <linearGradient id="${id}s" gradientUnits="userSpaceOnUse" x1="0" y1="-60" x2="0" y2="120"><stop offset="0" stop-color="${rgb(c.top)}"/><stop offset=".45" stop-color="${rgb(c.mid)}"/><stop offset=".72" stop-color="${rgb(c.low)}"/></linearGradient>
    <radialGradient id="${id}g" gradientUnits="userSpaceOnUse" cx="${g[0]}" cy="${g[1]}" r="${L.moon && prayer === 'isha' ? 30 : 58}"><stop offset="0" stop-color="rgb(${light})" stop-opacity="${L.moon ? 0.34 : 0.75}"/><stop offset=".35" stop-color="rgb(${light})" stop-opacity="${L.moon ? 0.12 : 0.26}"/><stop offset="1" stop-color="rgb(${light})" stop-opacity="0"/></radialGradient></defs>
    <rect x="-60" y="-160" width="240" height="280" fill="url(#${id}s)"/><rect x="-60" y="-160" width="240" height="280" fill="url(#${id}g)"/>
    ${STARS.slice(0, L.stars || 0).map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="#fff" opacity=".85"/>`).join('')}
    ${L.sun ? `<circle cx="${L.sun[0]}" cy="${L.sun[1]}" r="${L.sun[2]}" fill="rgb(${prayer === 'maghrib' ? '255,196,130' : '255,238,196'})"/>` : ''}${moon || ''}
    <path d="${CITY}" transform="translate(0 1)" fill="${rgb(ground)}"/><rect x="-60" y="68" width="240" height="160" fill="${rgb(ground)}"/>
  </svg>`;
}
