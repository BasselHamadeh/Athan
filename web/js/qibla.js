// Gebetsrichtung: auf dem Handy mit Kompass, auf dem Computer (lässt sich nicht drehen) als kleine Karte nach der Sonne
import { qiblaBearing, distanceToKaabaKm } from './praytimes.js';
import * as plat from './platform.js';
import { sunPosition, sunGuide } from './sonne.js';
import { declination } from './magnet.js';
import { $, $$, t as tx, LOCALE, app, setHTML, setText, tz, fmtTime } from './state.js';
import { playTock, wakeTones } from './audio.js';
import { busy } from './athan.js';
import { feel, feels, initFeel } from './spuerbar.js';

const visible = () => !document.querySelector('[data-view="qibla"]').hidden && !document.hidden;
const WINDS = ['Nord', 'Nordnordost', 'Nordost', 'Ostnordost', 'Ost', 'Ostsüdost', 'Südost', 'Südsüdost', 'Süd', 'Südsüdwest', 'Südwest', 'Westsüdwest', 'West', 'Westnordwest', 'Nordwest', 'Nordnordwest'];

function buildDial() {
  let t = '';
  for (let a = 0; a < 360; a += 5) {
    const major = a % 30 === 0, r1 = 150, r2 = major ? 136 : 143;
    const s = Math.sin((a * Math.PI) / 180), c = -Math.cos((a * Math.PI) / 180);
    t += `<line class="tick ${major ? 'major' : ''}" x1="${160 + r1 * s}" y1="${160 + r1 * c}" x2="${160 + r2 * s}" y2="${160 + r2 * c}"/>`;
  }
  $('#ticks').innerHTML = t;
}

// Ohne Kompass: zu welcher Uhrzeit die Sonne genau vorne, hinten oder seitlich steht (einmal je Viertelstunde gerechnet)
let guide = { key: '', text: '' };
export function sunText(now) {
  const l = app.S.location, key = `${Math.floor(now / 900000)}|${l.lat}|${l.lon}|${app.S.clock}`;
  if (guide.key === key) return guide.text;
  const g = sunGuide(now, l.lat, l.lon, qiblaBearing(l.lat, l.lon)), day = (t) => new Intl.DateTimeFormat(LOCALE, { timeZone: tz(), day: 'numeric' }).format(t);
  const today = g && day(g.at) === day(now);
  guide = { key, text: !g ? '' : tx(g.turn === 0 ? (today ? 'Heute um {time} Uhr steht die Sonne genau in Richtung Qibla: Dreh dich zu ihr hin.' : 'Morgen um {time} Uhr steht die Sonne genau in Richtung Qibla: Dreh dich zu ihr hin.')
    : g.turn === 180 ? (today ? 'Heute um {time} Uhr steht die Sonne genau hinter dir, wenn du zur Qibla schaust: Dein Schatten zeigt hin.' : 'Morgen um {time} Uhr steht die Sonne genau hinter dir, wenn du zur Qibla schaust: Dein Schatten zeigt hin.')
      : g.turn > 0 ? (today ? 'Heute um {time} Uhr steht die Sonne genau rechts von dir, wenn du zur Qibla schaust.' : 'Morgen um {time} Uhr steht die Sonne genau rechts von dir, wenn du zur Qibla schaust.')
        : (today ? 'Heute um {time} Uhr steht die Sonne genau links von dir, wenn du zur Qibla schaust.' : 'Morgen um {time} Uhr steht die Sonne genau links von dir, wenn du zur Qibla schaust.'), { time: fmtTime(g.at) }) };
  return guide.text;
}
/** Computer: Norden oben, Qibla als goldener Zeiger, dazu die Sonne, wo sie gerade steht */
export function renderQiblaCard(now) {
  const l = app.S.location, card = $('#qiblaCard');
  card.hidden = !plat.isComputer || !l;
  if (card.hidden) return;
  const b = qiblaBearing(l.lat, l.lon), sun = sunPosition(now, l.lat, l.lon);
  const at = (deg, r) => { const a = (deg * Math.PI) / 180; return [(60 + r * Math.sin(a)).toFixed(1), (60 - r * Math.cos(a)).toFixed(1)]; };
  const [x, y] = at(b, 40), [sx, sy] = at(sun.azimuth, 40);
  setHTML($('#rose'), `<circle class="dial-face" cx="60" cy="60" r="52"/><circle class="dial-rim" cx="60" cy="60" r="52"/>
    ${[0, 45, 90, 135, 180, 225, 270, 315].map((a) => { const [p, q] = at(a, 52), [u, v] = at(a, a % 90 ? 48 : 45); return `<path class="tick${a % 90 ? '' : ' major'}" d="M${p} ${q}L${u} ${v}"/>`; }).join('')}
    <text class="rose-n" x="60" y="25" text-anchor="middle">${tx('N')}</text>
    ${sun.altitude > 0 ? `<circle class="rose-sun" cx="${sx}" cy="${sy}" r="6"/>` : ''}
    <path class="qp-line" d="M60 60L${x} ${y}"/><circle class="qp-hub" cx="60" cy="60" r="3.4"/>
    <g transform="translate(${x} ${y}) rotate(${b.toFixed(1)}) scale(.62)"><rect class="qp-kaaba" x="-12" y="-12" width="24" height="24" rx="2"/><path class="qp-band" d="M-12 -4.500H12"/></g>`);
  setText($('#qcDeg'), `${Math.round(b)}°, ${tx(WINDS[Math.round(b / 22.5) % 16])}`);
  setText($('#qcSun'), sunText(now));
}

export function renderQibla() {
  const l = app.S.location;
  $('#qiblaBody').hidden = !l; $('#qiblaEmpty').hidden = !!l;
  if (!l) { setText($('#qiblaPlace'), ''); return; }
  const b = qiblaBearing(l.lat, l.lon);
  setText($('#qiblaPlace'), tx('Von {place} zur Kaaba in Mekka', { place: l.name }));
  setText($('#qiblaDeg'), b.toLocaleString(LOCALE, { maximumFractionDigits: 1, minimumFractionDigits: 1 }));
  setText($('#qiblaDist'), tx('{n} km Luftlinie', { n: Math.round(distanceToKaabaKm(l.lat, l.lon)).toLocaleString(LOCALE) }));
  const now = Date.now(), sun = sunPosition(now, l.lat, l.lon), shines = sun.altitude > 0;
  setText($('#qiblaSun'), shines && !Compass.got ? tx('Ohne Kompass: Dreh dich mit dem Handy, bis die Sonne auf der Scheibe zur echten Sonne zeigt.') : sunText(now));
  setText($('#qiblaSub'), tx('{wind}, von Norden im Uhrzeigersinn', { wind: tx(WINDS[Math.round(b / 22.5) % 16]) }));
  const at = (deg, r) => { const a = (deg * Math.PI) / 180; return [(160 + r * Math.sin(a)).toFixed(1), (160 - r * Math.cos(a)).toFixed(1)]; };
  const [x, y] = at(b, 104), [sx, sy] = at(sun.azimuth, 145);
  setHTML($('#qiblaPointer'), `${shines ? `<g class="dial-sun" transform="translate(${sx} ${sy})"><circle class="ds-back" r="14"/><circle r="6"/><path d="${[0, 45, 90, 135, 180, 225, 270, 315].map((a) => { const s = Math.sin((a * Math.PI) / 180), c = Math.cos((a * Math.PI) / 180); return `M${(8.4 * s).toFixed(1)} ${(8.4 * c).toFixed(1)}L${(11.6 * s).toFixed(1)} ${(11.6 * c).toFixed(1)}`; }).join('')}"/></g>` : ''}
    <line class="qp-line" x1="160" y1="160" x2="${x}" y2="${y}"/>
    <circle class="qp-hub" cx="160" cy="160" r="5"/>
    <g transform="translate(${x} ${y}) rotate(${b})">
      <rect class="qp-kaaba" x="-12" y="-12" width="24" height="24" rx="2"/>
      <line class="qp-band" x1="-12" y1="-4.5" x2="12" y2="-4.5"/>
    </g>`);
  Compass.render();
}

// Der Sensor meldet magnetisch Nord; um so viel Grad liegt das am Ort neben echt Nord (einmal je Ort gerechnet)
let north = { key: '', by: 0 };
function northBy() {
  const l = app.S.location, key = l ? `${l.lat}|${l.lon}` : '';
  if (north.key !== key) north = { key, by: l ? declination(l.lat, l.lon, Date.now()) : 0 };
  return north.by;
}

// „Erlaubt“ gilt auf dem iPhone nur, bis die App ganz geschlossen wird – genauso lange lebt der sessionStorage
const KEEP = 'athan.kompass';
const keep = (yes) => { try { if (yes) sessionStorage.setItem(KEEP, '1'); else sessionStorage.removeItem(KEEP); } catch { /* privat */ } };
const kept = () => { try { return sessionStorage.getItem(KEEP) === '1'; } catch { return false; } };

// Android: Der Kompass startet von selbst. Auf dem iPhone fragt Apple nach jedem App-Start einmal nach (abstellen kann das keine
// Web-App), und zwar nur bei einer Berührung. Wer den Reiter „Qibla“ antippt, will den Kompass: Genau dann wird gefragt, danach bis
// zum Schließen der App nicht mehr. Den Knopf „Kompass einschalten“ sieht nur, wer ohne Antippen hierherkommt.
export const Compass = {
  needsPerm: plat.isIOS && typeof window.DeviceOrientationEvent?.requestPermission === 'function',
  allowed: kept(),
  noSensor: navigator.maxTouchPoints === 0,
  listening: false, got: false, denied: false, asking: false, right: false, told: -Infinity, timer: 0,
  // target = gefilterte Sensor-Richtung, shown = angezeigte Richtung (beide fortlaufend, ohne 360°-Sprung)
  target: null, shown: null, acc: null, src: 0, raf: 0, last: 0,
  listen() {
    if (this.listening || !window.DeviceOrientationEvent) return;
    this.listening = true;
    const scr = () => (screen.orientation?.angle ?? window.orientation ?? 0);
    // Nur eine Quelle verwenden – zwei Quellen abwechselnd lassen die Nadel springen
    window.addEventListener('deviceorientation', (e) => {
      if (typeof e.webkitCompassHeading === 'number') this.onHeading(e.webkitCompassHeading + scr(), e.webkitCompassAccuracy, 3);
      else if (e.absolute && e.alpha != null) this.onHeading(360 - e.alpha + scr(), null, 1); // Firefox
    }, true);
    window.addEventListener('deviceorientationabsolute', (e) => { if (e.alpha != null) this.onHeading(360 - e.alpha + scr(), null, 2); }, true);
  },
  get off() { return this.needsPerm && !this.allowed; },
  /** Reiter, Scheibe oder Knopf angetippt */
  request() {
    if (feels !== 'vibrate') wakeTones();
    if (!this.needsPerm) window.DeviceOrientationEvent?.requestPermission?.().catch(() => {}); // Chrome: antwortet ohne Nachfrage
    this.asking = this.needsPerm && !this.got && !this.denied; // solange Apple fragt, bleibt die Seite darunter ruhig
    if (this.asking) this.status();
    this.ask();
  },
  /** Ohne Tippen fragt iOS nicht nach: Es antwortet nur, wenn es seit dem Start der App schon erlaubt ist. */
  ask() {
    if (!this.needsPerm || this.got) { this.listen(); return; }
    const done = (r) => {
      this.asking = false; this.allowed = r === 'granted'; this.denied = r === 'denied'; keep(this.allowed);
      if (this.allowed) this.listen();
      this.wait();
    };
    try { DeviceOrientationEvent.requestPermission().then(done, () => done('')); } catch { done(''); }
  },
  wait() {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.status(false), 1500);
    this.status(true);
  },
  onShow() {
    this.right = false; feel(false); // stimmt die Richtung schon, kommt das Zeichen gleich noch einmal
    if (this.off || this.asking) { this.status(); return; }
    this.ask();
    this.wait();
  },
  onHeading(h, acc, src) {
    if (h == null || isNaN(h) || !visible() || src < this.src) return;
    this.src = src;
    const first = !this.got;
    this.got = true; this.acc = acc;
    h = (((h + northBy()) % 360) + 360) % 360;
    if (this.target == null) { this.target = this.shown = h; }
    else {
      const d = ((((h - this.target) % 360) + 540) % 360) - 180;
      // Kleines Zittern stark dämpfen, echtes Drehen schnell übernehmen
      const a = Math.abs(d);
      if (a < 0.4) return;
      this.target += d * (a < 2 ? 0.08 : a < 8 ? 0.22 : 0.5);
    }
    if (first) { this.status(); this.render(); }
    this.animate();
  },
  animate() {
    if (this.raf) return;
    this.last = performance.now();
    const step = (t) => {
      const dt = Math.min(64, t - this.last); this.last = t;
      const gap = this.target - this.shown;
      // Gedämpfte Annäherung (~110 ms), unabhängig von der Bildrate
      this.shown += gap * (1 - Math.exp(-dt / 110));
      if (Math.abs(gap) < 0.05) this.shown = this.target;
      this.render();
      this.raf = this.shown === this.target || !visible() ? 0 : requestAnimationFrame(step);
    };
    this.raf = requestAnimationFrame(step);
  },
  render() {
    const dial = $('#dial'), box = $('#compass');
    if (this.shown == null) { dial.style.transform = ''; box.classList.remove('aligned'); return; }
    dial.style.transform = `rotate(${(-this.shown).toFixed(2)}deg)`;
    if (!app.S.location) return;
    const heading = ((this.shown % 360) + 360) % 360;
    const diff = ((qiblaBearing(app.S.location.lat, app.S.location.lon) - heading + 540) % 360) - 180;
    // Hysterese: erst bei < 3° „ausgerichtet“, erst ab > 5° wieder nicht
    const aligned = Math.abs(diff) < (this.right ? 5 : 3);
    box.classList.toggle('aligned', aligned);
    if (aligned !== this.right) this.signal(aligned);
    setText($('#qiblaStatus'), tx(aligned ? 'Du schaust in Richtung Qibla' : diff > 0 ? 'Dreh dich {n}° nach rechts' : 'Dreh dich {n}° nach links', { n: Math.round(Math.abs(diff)) }));
    const vague = this.acc != null && (this.acc < 0 || this.acc > 25);
    $('#qiblaSun').hidden = !vague; // zeigt der Kompass richtig, braucht es die Sonne nicht
    if (vague) setText($('#qiblaSun'), sunText(Date.now()));
    setText($('#compassHint'), tx(vague
      ? 'Der Kompass ist gerade ungenau: Bewege das Handy einmal in Form einer Acht.' : feels === 'vibrate' ? 'Halte das Handy flach vor dich: Stimmt die Richtung, vibriert es.'
        : feels ? 'Halte das Handy flach und lass den Daumen auf dem Kompass: Stimmt die Richtung, spürst du es.' : 'Halte das Handy flach vor dich.'));
  },
  /** Die Richtung stimmt (oder nicht mehr): Handy vibriert, iPhone tickt unter dem Daumen und gibt einen leisen Ton */
  signal(aligned) {
    this.right = aligned;
    feel(aligned);
    const now = performance.now();
    if (!aligned || feels === 'vibrate' || busy() || now - this.told < 4000) return;
    this.told = now;
    playTock();
  },
  status(initial = false) {
    const st = $('#qiblaStatus'), pad = $('#qiblaFeel');
    $('#compassBtn').hidden = this.got || this.noSensor || this.denied || this.asking || !this.off;
    pad.hidden = feels !== 'thumb' || !this.got;
    pad.classList.toggle('pan', document.documentElement.scrollHeight > innerHeight + 1); // kleine Handys: weiter scrollen können
    st.toggleAttribute('data-wait', this.asking);
    if (this.got) return;
    setText($('#compassHint'), '');
    setText(st, this.denied ? tx('Kompass nicht erlaubt. Schließe Athan ganz, öffne es neu und tippe auf „Erlauben“.')
      : this.noSensor || this.off || this.asking ? '' : tx(initial ? 'Kompass wird gesucht …' : 'Kein Kompass gefunden. Richte dich nach der Gradzahl.'));
  },
};

export function bindQibla() {
  buildDial();
  initFeel($('#qiblaFeel'));
  // die Berührung schaltet auch den leisen Ton frei
  for (const el of $$('.nav [data-tab="qibla"], #compass, #compassBtn')) el.addEventListener('click', () => { if (app.S.location) Compass.request(); });
}
