// Ansicht „Qibla“: Gebetsrichtung, auf dem Handy mit Kompass
import { qiblaBearing, distanceToKaabaKm } from './praytimes.js';
import * as plat from './platform.js';
import { $, app, setText } from './state.js';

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

export function renderQibla() {
  const l = app.S.location;
  $('#qiblaBody').hidden = !l; $('#qiblaEmpty').hidden = !!l;
  if (!l) { setText($('#qiblaPlace'), ''); return; }
  const b = qiblaBearing(l.lat, l.lon);
  setText($('#qiblaPlace'), `Von ${l.name} zur Kaaba in Mekka`);
  setText($('#qiblaDeg'), b.toLocaleString('de-DE', { maximumFractionDigits: 1, minimumFractionDigits: 1 }));
  setText($('#qiblaDist'), `${Math.round(distanceToKaabaKm(l.lat, l.lon)).toLocaleString('de-DE')} km Luftlinie`);
  setText($('#qiblaSub'), `${WINDS[Math.round(b / 22.5) % 16]}, von Norden im Uhrzeigersinn`);
  const rad = (b * Math.PI) / 180, x = 160 + 104 * Math.sin(rad), y = 160 - 104 * Math.cos(rad);
  $('#qiblaPointer').innerHTML = `
    <line class="qp-line" x1="160" y1="160" x2="${x}" y2="${y}"/>
    <circle class="qp-hub" cx="160" cy="160" r="5"/>
    <g transform="translate(${x} ${y}) rotate(${b})">
      <rect class="qp-kaaba" x="-12" y="-12" width="24" height="24" rx="2"/>
      <line class="qp-band" x1="-12" y1="-4.5" x2="12" y2="-4.5"/>
    </g>`;
  Compass.render();
}

// Kompass startet von selbst. Das iPhone verlangt einmalig eine Erlaubnis – sie wird beim Tippen
// auf „Qibla“ angefragt (dafür braucht iOS eine Berührung).
export const Compass = {
  // Erlaubnis nur auf Handys/Tablets nötig (Touch); ein PC hat keinen Kompass
  needsPerm: typeof window.DeviceOrientationEvent?.requestPermission === 'function' && navigator.maxTouchPoints > 0,
  noSensor: navigator.maxTouchPoints === 0,
  listening: false, got: false, denied: false, buzz: false, timer: 0,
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
  request() {
    if (!this.needsPerm || this.got) { this.listen(); return; }
    try {
      DeviceOrientationEvent.requestPermission().then((r) => {
        this.denied = r !== 'granted';
        if (!this.denied) this.listen();
        this.status();
      }).catch(() => this.status());
    } catch { this.status(); }
  },
  onShow() {
    this.listen();
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.status(false), 1500);
    this.status(true);
  },
  onHeading(h, acc, src) {
    if (h == null || isNaN(h) || !visible() || src < this.src) return;
    this.src = src;
    const first = !this.got;
    this.got = true; this.acc = acc;
    h = ((h % 360) + 360) % 360;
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
    const aligned = Math.abs(diff) < (this.buzz ? 5 : 3);
    box.classList.toggle('aligned', aligned);
    setText($('#qiblaStatus'), aligned ? 'Du schaust in Richtung Qibla' : diff > 0 ? `Dreh dich ${Math.round(diff)}° nach rechts` : `Dreh dich ${Math.round(-diff)}° nach links`);
    setText($('#compassHint'), this.acc != null && (this.acc < 0 || this.acc > 25)
      ? 'Der Kompass ist gerade ungenau: Bewege das Handy einmal in Form einer Acht.' : 'Halte das Handy flach vor dich.');
    if (aligned && !this.buzz) { navigator.vibrate?.(60); this.buzz = true; }
    if (!aligned) this.buzz = false;
  },
  status(initial = false) {
    const btn = $('#compassBtn'), st = $('#qiblaStatus');
    btn.hidden = true;
    if (this.got) return;
    setText($('#compassHint'), '');
    if (this.noSensor) { setText(st, ''); setText($('#compassHint'), 'Dein Computer hat keinen Kompass – richte dich nach der Gradzahl oder der Himmelsrichtung.'); return; }
    if (initial && !this.denied) { setText(st, 'Kompass wird gesucht …'); return; }
    if (this.needsPerm) {
      btn.hidden = false;
      setText(st, this.denied ? 'Kompass nicht erlaubt. Schließe Athan ganz, öffne es neu und tippe auf „Erlauben“.' : 'Damit sich die Scheibe mit dir dreht:');
      return;
    }
    setText(st, 'Kein Kompass gefunden. Richte dich nach der Gradzahl.');
  },
};

export function bindQibla() {
  buildDial();
  // Erlaubnis direkt beim Tippen auf den Reiter (iOS braucht dafür eine Berührung)
  $('.nav [data-tab="qibla"]').addEventListener('click', () => Compass.request());
  $('#compassBtn').onclick = () => Compass.request();
  $('#compass').addEventListener('click', () => Compass.request());
}
