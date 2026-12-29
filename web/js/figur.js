// Bewegliche Figur für die Haltungen im Gebet: Gewand mit Kapuze, ohne Gesicht, aus Gelenkpunkten gezeichnet.
// Sie geht weich von einer Haltung in die nächste über. Blick nach rechts, Boden bei y = 192. Nur beim Schlussgruß sieht man sie von
// hinten, wie beim Vorbeter in der Moschee: So dreht sie den Kopf auch auf dem Bild erst nach rechts und dann nach links.

const NS = 'http://www.w3.org/2000/svg';
// Gelenke [x, y]; r: Dicke an Schulter, Hüfte, Knie, Saum; face: Öffnung der Kapuze (Versatz x, y, Breite, Höhe); finger: Zeigefinger; back: von hinten
const pose = (head, neck, hip, knee, ankle, toe, elbow, hand, r, face, finger = 0, back = 0) => ({ head, neck, hip, knee, ankle, toe, elbow, hand, r, face, finger, back });
const UP = [15, 17, 18, 19.5], SIT = [15, 19, 14, 10], AHEAD = [6, 1.5, 7.5, 9.5], DOWN = [5, 4, 8, 9];
const behind = (turn) => pose([120, 90], [120, 119], [120, 160], [143, 178], [97, 178], [90, 186], [145, 150], [141, 173], [17, 23, 12.5, 12.5], [turn, 2, 6.5, 9.2], 0, 1);
const POSES = {
  stand: pose([124, 49], [120, 76], [118, 122], [117, 156], [116, 184], [139, 189], [112, 103], [121, 129], UP, AHEAD),
  takbir: pose([123, 49], [120, 76], [118, 122], [117, 156], [116, 184], [139, 189], [129, 98], [141, 66], UP, AHEAD),
  qiyam: pose([125, 50], [120, 76], [118, 122], [117, 156], [116, 184], [139, 189], [108, 104], [130, 99], UP, DOWN),
  ruku: pose([178, 100], [152, 105], [100, 113], [100, 152], [99, 184], [122, 189], [139, 131], [113, 150], [15, 18, 18, 19.5], [2, 7, 9, 7]),
  itidal: pose([124, 49], [120, 76], [118, 122], [117, 156], [116, 184], [139, 189], [112, 103], [121, 129], UP, AHEAD),
  sujud: pose([173, 175], [147, 158], [101, 138], [114, 178], [66, 183], [55, 188], [134, 174], [160, 188], [14, 19, 14, 10], [1, 8, 9, 6]),
  jalsa: pose([110, 90], [103, 117], [95, 164], [141, 177], [84, 184], [70, 188], [105, 149], [131, 162], SIT, DOWN),
  tashahhud: pose([110, 90], [103, 117], [95, 164], [141, 177], [84, 184], [70, 188], [105, 149], [131, 161], SIT, DOWN, 1),
  'salam-r': behind(8.5),
  'salam-l': behind(-8.5),
  sitz: pose([111, 91], [103, 118], [95, 164], [141, 177], [84, 184], [70, 188], [107, 149], [129, 157], SIT, DOWN),
  // Zwischenhaltungen
  nacken: behind(5),
  knie: pose([128, 70], [121, 96], [115, 142], [121, 178], [78, 184], [64, 188], [113, 122], [125, 146], [15, 18, 15, 10], DOWN),
  hocke: pose([140, 97], [128, 118], [97, 152], [126, 160], [104, 184], [125, 189], [123, 143], [133, 164], [15, 18, 16, 14], DOWN),
};
// Wege, die nicht geradeaus gehen: aus dem Stand auf die Knie, aus dem Sitzen über die Hocke nach oben, vom Gruß nach links über den Nacken
const LOW = ['sujud', 'jalsa', 'tashahhud', 'salam-r', 'salam-l', 'sitz'], HIGH = ['stand', 'takbir', 'qiyam', 'itidal', 'ruku'];
const via = (a, b) => (HIGH.includes(a) && LOW.includes(b) ? 'knie' : LOW.includes(a) && HIGH.includes(b) ? 'hocke' : (a === 'salam-l' && b !== 'salam-r') || (b === 'salam-l' && a !== 'salam-r') ? 'nacken' : null);

const f = (n) => n.toFixed(1);
/** Glied zwischen zwei Gelenken mit unterschiedlicher Dicke */
function limb([x1, y1], [x2, y2], r1, r2) {
  const d = Math.hypot(x2 - x1, y2 - y1) || 1, nx = (y2 - y1) / d, ny = -(x2 - x1) / d;
  return `M${f(x1 + nx * r1)} ${f(y1 + ny * r1)}L${f(x2 + nx * r2)} ${f(y2 + ny * r2)}A${f(r2)} ${f(r2)} 0 0 1 ${f(x2 - nx * r2)} ${f(y2 - ny * r2)}L${f(x1 - nx * r1)} ${f(y1 - ny * r1)}A${f(r1)} ${f(r1)} 0 0 1 ${f(x1 + nx * r1)} ${f(y1 + ny * r1)}Z`;
}
const mix = (a, b, t) => (Array.isArray(a) ? a.map((v, i) => mix(v, b[i], t)) : a + (b - a) * t);
const blend = (a, b, t) => Object.fromEntries(Object.keys(a).map((k) => [k, mix(a[k], b[k], t)]));
const ease = (t) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);

export class Figure {
  constructor(svg) {
    const el = (name, cls, attr = {}) => {
      const e = document.createElementNS(NS, name);
      e.setAttribute('class', cls);
      for (const [k, v] of Object.entries(attr)) e.setAttribute(k, v);
      svg.append(e); return e;
    };
    const floor = { 'clip-path': 'url(#figFloor)' };
    this.farHand = el('circle', 'f-skin f-far'); this.far = el('path', 'f-sleeve f-far');
    this.foot = el('path', 'f-foot', floor); this.body = el('path', 'f-body', floor);
    this.hood = el('circle', 'f-hood'); this.face = el('ellipse', 'f-skin');
    this.finger = el('path', 'f-finger'); this.hand = el('circle', 'f-skin');
    this.edge = el('path', 'f-sleeve f-edge'); this.arm = el('path', 'f-sleeve');
    // von hinten: der andere Arm, davor der Saum und die Fußsohlen
    this.edge2 = el('path', 'f-sleeve f-edge'); this.arm2 = el('path', 'f-sleeve');
    this.hem = el('path', 'f-body', floor); this.soles = el('path', 'f-foot', { d: 'M109 187.500H113M127 187.500H131', ...floor });
    this.name = 'stand'; this.raf = 0;
    this.draw(POSES.stand);
  }

  /** Haltung einnehmen; ms = Dauer der Bewegung (0 = sofort). */
  go(name, ms = 1500) {
    if (name === this.name) return;
    cancelAnimationFrame(this.raf);
    const from = this.now, to = POSES[name], mid = POSES[via(this.name, name)];
    this.name = name;
    if (!ms || document.hidden || matchMedia('(prefers-reduced-motion: reduce)').matches) { this.draw(to); return; }
    const t0 = performance.now(), turn = mid && blend(from, mid, 0.96);
    const step = (t) => {
      const p = Math.min(1, Math.max(0, (t - t0) / ms));
      this.draw(!mid ? blend(from, to, ease(p)) : p < 0.5 ? blend(from, turn, ease(p * 2)) : blend(turn, to, ease(p * 2 - 1)));
      if (p < 1) this.raf = requestAnimationFrame(step);
    };
    this.raf = requestAnimationFrame(step);
  }

  draw(p) {
    this.now = p;
    const [rs, rh, rk, ra] = p.r, off = ([x, y]) => [x + 6, y - 2], shoulder = [p.neck[0] + 17 * p.back, p.neck[1] + 5];
    const side = { opacity: f(1 - p.back) }, back = { opacity: f(p.back) }; // was man nur von der Seite oder nur von hinten sieht
    const set = (e, a) => { for (const [k, v] of Object.entries(a)) e.setAttribute(k, v); };
    const line = (...pts) => 'M' + pts.map(([x, y]) => `${f(x)} ${f(y)}`).join('L');
    // der Ärmel endet kurz vor der Hand
    const cuff = ([x, y], [hx, hy]) => { const d = Math.hypot(hx - x, hy - y) || 1; return [hx - (6 * (hx - x)) / d, hy - (6 * (hy - y)) / d]; };
    const hem = limb(p.knee, p.ankle, rk, ra), sleeve = [shoulder, p.elbow, cuff(p.elbow, p.hand)];
    set(this.body, { d: limb(p.neck, p.hip, rs, rh) + limb(p.hip, p.knee, rh, rk) + hem });
    set(this.foot, { d: line(p.ankle, p.toe), ...side });
    const arm = line(...sleeve), arm2 = line(...sleeve.map(([x, y]) => [2 * p.neck[0] - x, y]));
    set(this.arm, { d: arm }); set(this.edge, { d: arm });
    set(this.arm2, { d: arm2, ...back }); set(this.edge2, { d: arm2, ...back });
    set(this.hem, { d: hem, ...back }); set(this.soles, back);
    set(this.far, { d: line(off(shoulder), off(p.elbow), cuff(off(p.elbow), off(p.hand))), ...side });
    set(this.hand, { cx: f(p.hand[0]), cy: f(p.hand[1]), r: 5.6, ...side });
    set(this.farHand, { cx: f(p.hand[0] + 6), cy: f(p.hand[1] - 2), r: 5.2, ...side });
    set(this.finger, { d: line(p.hand, [p.hand[0] + 14 * p.finger, p.hand[1] - 6 * p.finger]), opacity: p.finger > 0.1 ? 1 : 0 });
    set(this.hood, { cx: f(p.head[0]), cy: f(p.head[1]), r: 16 });
    // von hinten verschwindet das Gesicht am Rand der Kapuze, sobald der Kopf geradeaus schaut
    const [dx, dy, rx, ry] = p.face, seen = Math.min(1, Math.max(0, (Math.abs(dx) - 5) / 3.5));
    set(this.face, { cx: f(p.head[0] + mix(dx, Math.sign(dx) * (15.6 - 7.1 * seen), p.back)), cy: f(p.head[1] + dy), rx: f(mix(rx, rx * seen, p.back)), ry: f(ry) });
  }
}
export const POSE_NAMES = Object.keys(POSES);
