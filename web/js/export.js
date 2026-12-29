// Monatskalender als Bild (PNG) oder PDF – A4 hochkant, druckfreundlich, ohne fremde Bibliotheken.

import { t as tx, AR } from './i18n.js';

const iso = (s) => (AR ? `\u2068${s}\u2069` : s); // Ort in lateinischer Schrift: Zahlen dahinter bleiben an ihrem Platz

const W = 1240, H = 1754; // Maße der Zeichnung: A4 hochkant
const FINE = 1.6;         // … und so viel feiner gezeichnet: 240 dpi, scharf beim Vergrößern und gedruckt
const NAVY = '#10244C', INK = '#1B2A44', MUTED = '#6B7486', GOLD = '#B8914A', GOLD_SOFT = 'rgba(216,178,110,.16)', LINE = '#E6DFD0';

// Arabisch: gespiegelt, von rechts nach links
const X = (x) => (AR ? W - x : x);
const begin = (g) => { g.direction = AR ? 'rtl' : 'ltr'; g.textAlign = 'start'; };

function paper() {
  const c = document.createElement('canvas'), g = c.getContext('2d');
  c.width = W * FINE; c.height = H * FINE;
  g.scale(FINE, FINE);
  return [c, g];
}
function loadImage(src) {
  return new Promise((res) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = src; });
}

/**
 * data: { title: 'November 2026', place: 'Saarbrücken', method: 'Muslim World League', hijri: '…',
 *         cols: ['Fajr', …], rows: [{ day: 'Fr 27.', hijri: '17. Dsch. II', times: ['06:06', …], fri, today, ramadan }],
 *         ramadan: bool, url }
 */
export async function monthCanvas(data) {
  const [c, g] = paper();
  const css = getComputedStyle(document.documentElement);
  const serif = css.getPropertyValue('--serif').trim() || 'Georgia, serif';
  const sans = css.getPropertyValue('--sans').trim() || 'Arial, sans-serif';
  begin(g);
  g.fillStyle = '#FFFFFF'; g.fillRect(0, 0, W, H);

  // Kopf: Logo, Monat, Ort
  const M = 80;
  const logo = await loadImage(data.ramadan ? 'icons/icon-ramadan.svg' : 'icons/icon.svg');
  if (logo) g.drawImage(logo, AR ? W - M - 110 : M, 70, 110, 110);
  g.fillStyle = NAVY; g.textBaseline = 'alphabetic';
  g.font = `600 64px ${serif}`;
  g.fillText(data.title, X(M + 140), 128);
  g.fillStyle = MUTED; g.font = `400 26px ${sans}`;
  g.fillText(`${tx('Gebetszeiten')} · ${iso(data.place)}`, X(M + 142), 170);
  g.textAlign = 'end'; g.fillStyle = GOLD; g.font = `500 26px ${sans}`;
  g.fillText(data.hijri, X(W - M), 128);
  g.fillStyle = MUTED; g.font = `400 22px ${sans}`;
  g.fillText(data.method, X(W - M), 170);
  g.textAlign = 'start';
  g.strokeStyle = GOLD; g.lineWidth = 2;
  g.beginPath(); g.moveTo(M, 215); g.lineTo(W - M, 215); g.stroke();

  // Tabelle
  const top = 250, foot = 90, n = data.rows.length;
  const headH = 54, rowH = Math.min(46, (H - top - foot - headH) / n);
  const dayW = 150, hijW = 170, colW = (W - 2 * M - dayW - hijW) / data.cols.length;
  const colX = (i) => X(M + dayW + hijW + colW * i + colW / 2);
  g.font = `600 22px ${sans}`; g.fillStyle = NAVY;
  g.fillText(tx('Tag'), X(M + 14), top + 34);
  g.fillStyle = MUTED; g.fillText(tx('Hidschri'), X(M + dayW), top + 34);
  g.textAlign = 'center'; g.fillStyle = NAVY;
  data.cols.forEach((name, i) => g.fillText(name, colX(i), top + 34));
  g.textAlign = 'start';
  data.rows.forEach((r, i) => {
    const y = top + headH + i * rowH;
    if (r.today) { g.fillStyle = GOLD_SOFT; g.fillRect(M, y, W - 2 * M, rowH); g.strokeStyle = GOLD; g.lineWidth = 2; g.strokeRect(M + 1, y + 1, W - 2 * M - 2, rowH - 2); }
    else if (r.fri) { g.fillStyle = 'rgba(16,36,76,.05)'; g.fillRect(M, y, W - 2 * M, rowH); }
    g.strokeStyle = LINE; g.lineWidth = 1;
    g.beginPath(); g.moveTo(M, y + rowH); g.lineTo(W - M, y + rowH); g.stroke();
    const base = y + rowH / 2 + 8;
    g.fillStyle = r.fri ? NAVY : INK; g.font = `${r.fri || r.today ? 700 : 500} 23px ${sans}`;
    g.fillText(r.day, X(M + 14), base);
    g.fillStyle = r.ramadan ? GOLD : MUTED; g.font = `400 20px ${sans}`;
    g.fillText(r.hijri, X(M + dayW), base);
    g.textAlign = 'center'; g.fillStyle = INK; g.font = `${r.today ? 700 : 500} 23px ${sans}`;
    r.times.forEach((t, k) => g.fillText(t, colX(k), base));
    g.textAlign = 'start';
  });
  g.fillStyle = MUTED; g.font = `400 18px ${sans}`;
  g.fillText(tx(data.ramadan ? 'Freitage hinterlegt · Ramadan-Tage in Gold' : 'Freitage hinterlegt'), X(M), H - 46);
  g.textAlign = 'end'; g.fillText(data.url, X(W - M), H - 46); g.textAlign = 'start';
  return c;
}

// ---------------- Ramadan-Kalender (Imsakiya) ----------------
// Zwei Fassungen: festlich dunkel zum Teilen (Bild) und hell zum Drucken (PDF) – gleiche Inhalte.
const RAMADAN_DARK = { bg1: '#0C0724', bg2: '#1D1248', bg3: '#0B1638', ink: '#F6EBD3', muted: '#B9ADD6', gold: '#F2B54C', goldSoft: 'rgba(242,181,76,.16)', line: 'rgba(242,181,76,.18)', band: 'rgba(255,255,255,.035)', qadr: 'rgba(242,181,76,.09)' };
const RAMADAN_LIGHT = { bg1: '#FFFFFF', bg2: '#FFFFFF', bg3: '#FFFFFF', ink: '#1B1A3A', muted: '#6A6585', gold: '#B07A1E', goldSoft: 'rgba(176,122,30,.12)', line: '#E8E1D2', band: 'rgba(29,18,72,.035)', qadr: 'rgba(176,122,30,.08)' };

// kleiner, fester Zufall (gleiches Bild bei jedem Export)
function seeded(n) { let x = n; return () => { x = (x * 1103515245 + 12345) & 0x7fffffff; return x / 0x7fffffff; }; }

function crescent(g, x, y, r, color) {
  const o = document.createElement('canvas');
  o.width = o.height = Math.ceil((r * 2 + 4) * FINE);
  const c = o.getContext('2d');
  c.scale(FINE, FINE);
  c.fillStyle = color; c.beginPath(); c.arc(r + 2, r + 2, r, 0, Math.PI * 2); c.fill();
  c.globalCompositeOperation = 'destination-out';
  c.beginPath(); c.arc(r + 2 + r * 0.42, r + 2 - r * 0.2, r * 0.86, 0, Math.PI * 2); c.fill();
  g.drawImage(o, x - r - 2, y - r - 2, o.width / FINE, o.height / FINE);
}

function lantern(g, x, top, len, s, t) {
  // Schnur, Ring, Dach, leuchtender Körper, Spitze – einfache, klare Formen
  g.strokeStyle = t.gold; g.globalAlpha = 0.55; g.lineWidth = 1.5;
  g.beginPath(); g.moveTo(x, top); g.lineTo(x, top + len); g.stroke(); g.globalAlpha = 1;
  const y = top + len;
  const glow = g.createRadialGradient(x, y + 34 * s, 4, x, y + 34 * s, 70 * s);
  glow.addColorStop(0, 'rgba(255,196,92,.42)'); glow.addColorStop(1, 'rgba(255,196,92,0)');
  g.fillStyle = glow; g.beginPath(); g.arc(x, y + 34 * s, 70 * s, 0, Math.PI * 2); g.fill();
  g.strokeStyle = t.gold; g.lineWidth = 2.2 * s;
  g.beginPath(); g.arc(x, y + 4 * s, 4 * s, 0, Math.PI * 2); g.stroke();
  g.fillStyle = t.gold;
  g.beginPath(); g.moveTo(x - 6 * s, y + 8 * s); g.lineTo(x + 6 * s, y + 8 * s); g.lineTo(x + 15 * s, y + 18 * s); g.lineTo(x - 15 * s, y + 18 * s); g.closePath(); g.fill();
  const body = g.createLinearGradient(x, y + 18 * s, x, y + 54 * s);
  body.addColorStop(0, '#FFD98A'); body.addColorStop(1, '#E9962E');
  g.fillStyle = body;
  g.beginPath();
  g.moveTo(x - 15 * s, y + 18 * s); g.lineTo(x + 15 * s, y + 18 * s); g.lineTo(x + 19 * s, y + 36 * s);
  g.lineTo(x + 15 * s, y + 54 * s); g.lineTo(x - 15 * s, y + 54 * s); g.lineTo(x - 19 * s, y + 36 * s); g.closePath(); g.fill();
  g.strokeStyle = 'rgba(120,70,10,.55)'; g.lineWidth = 1.4 * s;
  for (const dx of [-7, 0, 7]) { g.beginPath(); g.moveTo(x + dx * s, y + 19 * s); g.lineTo(x + dx * s * 1.25, y + 36 * s); g.lineTo(x + dx * s, y + 53 * s); g.stroke(); }
  g.fillStyle = t.gold;
  g.beginPath(); g.moveTo(x - 15 * s, y + 54 * s); g.lineTo(x + 15 * s, y + 54 * s); g.lineTo(x + 8 * s, y + 61 * s); g.lineTo(x - 8 * s, y + 61 * s); g.closePath(); g.fill();
  g.beginPath(); g.moveTo(x - 2.5 * s, y + 61 * s); g.lineTo(x + 2.5 * s, y + 61 * s); g.lineTo(x, y + 70 * s); g.closePath(); g.fill();
}

/**
 * data: { year: 1448, place, method, range: '8. Februar – 9. März 2027', url,
 *         rows: [{ n: 1, day: 'Mo', date: '8.2.', fajr, sunrise, dhuhr, asr, maghrib, isha, fast: '11:36', fri, today, qadr }] }
 * print: helle Fassung zum Drucken
 */
export async function ramadanCanvas(data, { print = false } = {}) {
  const t = print ? RAMADAN_LIGHT : RAMADAN_DARK;
  const [c, g] = paper();
  const css = getComputedStyle(document.documentElement);
  const serif = css.getPropertyValue('--serif').trim() || 'Georgia, serif';
  const sans = css.getPropertyValue('--sans').trim() || 'Arial, sans-serif';
  const arabic = css.getPropertyValue('--arabic').trim() || 'serif';
  await document.fonts?.load?.(`54px ${arabic}`, 'رمضان').catch(() => { /* Schrift des Geräts */ });

  // Hintergrund: Nachthimmel mit Sternen (dunkel) bzw. Weiß mit goldenem Rand (hell)
  const bg = g.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, t.bg1); bg.addColorStop(0.45, t.bg2); bg.addColorStop(1, t.bg3);
  g.fillStyle = bg; g.fillRect(0, 0, W, H);
  if (!print) {
    const rnd = seeded(1448);
    for (let i = 0; i < 160; i++) {
      const sx = rnd() * W, sy = rnd() * 335, r = rnd() * 1.6 + 0.4; // nur über dem Titel, nicht in der Tabelle
      g.globalAlpha = 0.25 + rnd() * 0.6; g.fillStyle = '#FFF6DD';
      g.beginPath(); g.arc(sx, sy, r, 0, Math.PI * 2); g.fill();
    }
    g.globalAlpha = 1;
  } else {
    g.strokeStyle = t.gold; g.lineWidth = 3; g.strokeRect(36, 36, W - 72, H - 72);
    g.lineWidth = 1; g.strokeRect(46, 46, W - 92, H - 92);
  }

  // Kopf: Mondsichel, Laternen, Titel
  const M = 86;
  crescent(g, W - 205, 150, 62, t.gold);
  lantern(g, 150, 0, 40, 1.35, t);
  lantern(g, 245, 0, 92, 1.0, t);
  lantern(g, W - 330, 0, 64, 0.9, t);
  begin(g); g.textAlign = 'center'; g.textBaseline = 'alphabetic';
  g.fillStyle = t.gold; g.font = `500 54px ${arabic}`;
  g.fillText('رمضان كريم', W / 2, 150);
  g.fillStyle = t.ink; g.font = `600 70px ${serif}`;
  g.fillText(tx('Ramadan {y}', { y: data.year }), W / 2, 236);
  g.fillStyle = t.muted; g.font = `400 27px ${sans}`;
  g.fillText(`${iso(data.place)} · ${iso(data.range)}`, W / 2, 284);
  g.font = `400 21px ${sans}`;
  g.fillText(`${tx('Suhoor bis Fajr · Iftar zu Maghrib')} · ${data.method}`, W / 2, 320);

  // Tabelle
  const cols = [
    [tx('Tag'), 'n', 70], [tx('Datum'), 'date', 150], [tx('Suhoor bis'), 'fajr', 150, true], [tx('Shuruq'), 'sunrise', 120], [tx('Dhuhr'), 'dhuhr', 120],
    [tx('Asr'), 'asr', 120], [tx('Iftar'), 'maghrib', 150, true], [tx('Isha'), 'isha', 120], [tx('Fasten'), 'fast', 110],
  ];
  const tw = cols.reduce((a, x) => a + x[2], 0), x0 = (W - tw) / 2;
  const top = 360, headH = 58, foot = 96, n = data.rows.length;
  const rowH = Math.min(42, (H - top - headH - foot) / n);
  let cx = x0;
  const colX = cols.map((col) => { const m = X(cx + col[2] / 2); cx += col[2]; return m; });
  // Spalten Suhoor und Iftar hervorheben
  cols.forEach((col, i) => { if (col[3]) { g.fillStyle = t.goldSoft; g.fillRect(colX[i] - col[2] / 2 + 6, top + 6, col[2] - 12, headH - 6 + n * rowH); } });
  g.textAlign = 'center';
  cols.forEach((col, i) => { g.fillStyle = col[3] ? t.gold : t.muted; g.font = `${col[3] ? 700 : 600} 21px ${sans}`; g.fillText(col[0], colX[i], top + 38); });
  g.strokeStyle = t.gold; g.lineWidth = 1.5; g.beginPath(); g.moveTo(x0, top + headH); g.lineTo(x0 + tw, top + headH); g.stroke();
  data.rows.forEach((r, i) => {
    const y = top + headH + i * rowH;
    if (r.today) { g.fillStyle = t.goldSoft; g.fillRect(x0, y, tw, rowH); g.strokeStyle = t.gold; g.lineWidth = 2; g.strokeRect(x0 + 1, y + 1, tw - 2, rowH - 2); }
    else if (r.qadr) { g.fillStyle = t.qadr; g.fillRect(x0, y, tw, rowH); }
    else if (i % 2) { g.fillStyle = t.band; g.fillRect(x0, y, tw, rowH); }
    g.strokeStyle = t.line; g.lineWidth = 1; g.beginPath(); g.moveTo(x0, y + rowH); g.lineTo(x0 + tw, y + rowH); g.stroke();
    const base = y + rowH / 2 + 8;
    cols.forEach((col, k) => {
      const v = col[1] === 'date' ? `${r.day} ${r.date}` : String(r[col[1]] ?? '');
      g.fillStyle = col[3] ? t.gold : k === 0 ? t.gold : col[1] === 'fast' ? t.muted : t.ink;
      g.font = `${col[3] || r.today ? 700 : k === 0 ? 600 : 500} ${col[3] ? 24 : 22}px ${sans}`;
      g.fillText(v, colX[k], base);
    });
    if (r.qadr) { g.fillStyle = t.gold; g.font = `400 18px ${sans}`; g.fillText('✦', X(x0 + 16), base - 1); }
  });

  // Fuß
  g.textAlign = 'start'; g.fillStyle = t.muted; g.font = `400 18px ${sans}`;
  g.fillText(tx('✦ in der Nacht davor: eine der ungeraden letzten zehn Nächte (Laylat al-Qadr) · Fasten = Fajr bis Maghrib'), X(x0), H - 56);
  g.textAlign = 'end'; g.fillText(data.url, X(x0 + tw), H - 56);
  g.textAlign = 'start';
  return c;
}

const toBlob = (canvas, type, q) => new Promise((res) => canvas.toBlob(res, type, q));

/** PNG-Datei */
export const pngBlob = (canvas) => toBlob(canvas, 'image/png');

/** PDF (eine A4-Seite) mit dem Kalender als JPEG-Bild – kleine, überall lesbare Datei. */
export async function pdfBlob(canvas) {
  const jpg = new Uint8Array(await (await toBlob(canvas, 'image/jpeg', 0.92)).arrayBuffer());
  const enc = new TextEncoder();
  const parts = [], offsets = [];
  let len = 0;
  const push = (x) => { const b = typeof x === 'string' ? enc.encode(x) : x; parts.push(b); len += b.length; };
  const obj = (n, body) => { offsets[n] = len; push(`${n} 0 obj\n`); body(); push('\nendobj\n'); };
  const pw = 595.28, ph = 841.89;
  const content = `q ${pw} 0 0 ${ph} 0 0 cm /Im0 Do Q`;
  push('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
  obj(1, () => push('<< /Type /Catalog /Pages 2 0 R >>'));
  obj(2, () => push('<< /Type /Pages /Kids [3 0 R] /Count 1 >>'));
  obj(3, () => push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pw} ${ph}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>`));
  obj(4, () => { push(`<< /Type /XObject /Subtype /Image /Width ${canvas.width} /Height ${canvas.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpg.length} >>\nstream\n`); push(jpg); push('\nendstream'); });
  obj(5, () => push(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`));
  const xref = len;
  push(`xref\n0 6\n0000000000 65535 f \n${[1, 2, 3, 4, 5].map((n) => String(offsets[n]).padStart(10, '0') + ' 00000 n \n').join('')}`);
  push(`trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return new Blob(parts, { type: 'application/pdf' });
}

/** Teilen (Fotos, Dateien, WhatsApp …): „shared“, „cancel“ = abgebrochen, „no“ = geht hier nicht */
export async function shareFile(file) {
  if (!navigator.canShare?.({ files: [file] })) return 'no';
  try { await navigator.share({ files: [file] }); return 'shared'; } catch (e) { return e?.name === 'AbortError' ? 'cancel' : 'no'; }
}
/** Als Download speichern */
export function saveFile(file) {
  const a = document.createElement('a'), url = URL.createObjectURL(file);
  a.href = url; a.download = file.name; a.rel = 'noopener';
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
