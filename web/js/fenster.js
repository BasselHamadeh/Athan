// Fenster: derselbe Blick über die Stadt zu sechs Tageszeiten. Die Farben sind die des App-Himmels (palette.js) beim
// jeweiligen Sonnenstand – im Ramadan also ebenfalls violett.
import { skyAt, LOOK, STARS, CITY } from './palette.js';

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
