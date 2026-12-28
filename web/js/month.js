// Ansicht „Monat“: der gewählte Tag, der Kalender dazu und alle Zeiten des Monats; Ramadan-Kalender (Imsakiya), Bild und PDF
import { computeDay, upcomingEvents, zonedParts, addDays, METHODS, PRAYERS } from './praytimes.js';
import { hijriParts, specialDay } from './hijri.js';
import { windowFrame } from './fenster.js';
import { monthCanvas, ramadanCanvas, pngBlob, pdfBlob, saveFile } from './export.js';
import { $, app, INFO, esc, tz, fmtTime, hijriAdj, isFriday, setHTML, setText, toast } from './state.js';

let cursor = null; // { y, m } angezeigter Monat
let chosen = 0;    // gewählter Tag darin
const noon = (d) => Date.UTC(d.y, d.m - 1, d.d, 12);
const de = (o) => new Intl.DateTimeFormat('de-DE', { timeZone: 'UTC', ...o });
const hijriFmt = (o) => { try { return new Intl.DateTimeFormat('de-u-ca-islamic-umalqura-nu-latn', { ...o, timeZone: 'UTC' }); } catch { return null; } };
const hijriText = (d, o) => (hijriFmt(o)?.format(noon(d) + hijriAdj() * 86400000) || '').replace(/\s*AH$/, '');
const HIJRI = ['Muh.', 'Saf.', 'Rab. I', 'Rab. II', 'Dsch. I', 'Dsch. II', 'Radsch.', 'Scha.', 'Ram.', 'Schaw.', 'Dhu l-Q.', 'Dhu l-H.']; // kurz für die Tabelle
const methodName = () => (METHODS[app.S.calc.method] || METHODS.MWL).name;
const sameDay = (a, b) => a.y === b.y && a.m === b.m && a.d === b.d;

/** Alle Tage des angezeigten Monats, einmal berechnet – für Kalender, Tabelle, Bild und PDF */
function monthDays() {
  const { y, m } = cursor, today = zonedParts(Date.now(), tz());
  const wd = de({ weekday: 'short' });
  return Array.from({ length: new Date(Date.UTC(y, m, 0)).getUTCDate() }, (_, i) => {
    const d = { y, m, d: i + 1 }, h = hijriParts(noon(d), 'UTC', hijriAdj()), sp = specialDay(noon(d), 'UTC', hijriAdj());
    return {
      d, t: computeDay(d, app.S.location, app.S.calc), label: `${wd.format(noon(d)).replace('.', '')} ${d.d}.`, week: new Date(noon(d)).getUTCDay(),
      hijri: `${h.d}. ${HIJRI[h.m - 1]}`, hd: h.d, today: sameDay(today, d), past: y === today.y && m === today.m && d.d < today.d, fri: isFriday(d),
      // ✦ = in der Nacht davor eine der ungeraden letzten zehn Nächte
      ramadan: h.m === 9, qadr: h.m === 9 && h.d >= 21 && h.d % 2 === 1, special: h.m === 9 ? (h.d >= 21 ? 'Die letzten zehn Nächte' : '') : sp && sp.kind !== 'soon' ? sp.de : '',
    };
  });
}
/** Hidschri-Monate, über die sich der Monat erstreckt: „Radschab – Schaban 1448“ */
function hijriSpan(days) {
  const [a, b] = [days[0], days[days.length - 1]].map((x) => hijriText(x.d, { month: 'long', year: 'numeric' }));
  return a === b ? a : a.split(' ').pop() === b.split(' ').pop() ? `${a.replace(/ \d+$/, '')} – ${b}` : `${a} – ${b}`;
}

let days = [];
export function renderMonth() {
  const has = !!app.S.location;
  $('#monthBody').hidden = !has; $('#monthEmpty').hidden = has;
  const today = zonedParts(Date.now(), tz());
  if (!cursor) { cursor = { y: today.y, m: today.m }; chosen = today.d; }
  const now = cursor.y === today.y && cursor.m === today.m;
  setText($('#month-title'), de({ month: 'long', year: 'numeric' }).format(Date.UTC(cursor.y, cursor.m - 1, 15)));
  if (!has) { setText($('#monthHijri'), ''); return; }
  days = monthDays();
  chosen ||= now ? today.d : 1;
  setText($('#monthHijri'), hijriSpan(days));
  setText($('#monthPlace'), `${app.S.location.name}, ${methodName()}`);
  const start = noon(today) - ((new Date(noon(today)).getUTCDay() + 6) % 7) * 86400000;
  const rows = days.map((x) => {
    const cls = [x.today && 'today', x.past && 'past', x.fri && 'fri', x.ramadan && 'ram', x.week === 1 && 'mon', noon(x.d) >= start && noon(x.d) < start + 7 * 86400000 && 'week'].filter(Boolean).join(' ');
    const mark = x.qadr ? '<i class="qadr" title="In der Nacht davor: eine der ungeraden letzten zehn Nächte (Laylat al-Qadr)">✦</i>' : '';
    return `<tr class="${cls}"${x.today ? ' aria-current="date"' : ''}><th scope="row">${x.today ? `<b>Heute ${x.d.d}.</b>` : x.label}${mark}<span class="hd">${esc(x.hijri)}</span></th>${PRAYERS.map((k) => `<td${x.ramadan && (k === 'fajr' || k === 'maghrib') ? ' class="fast-edge"' : ''}>${fmtTime(x.t[k])}</td>`).join('')}</tr>`;
  }).join('');
  setHTML($('#monthTable'), `<thead><tr><th scope="col">Tag</th>${PRAYERS.map((k) => `<th scope="col">${INFO[k].name}</th>`).join('')}</tr></thead><tbody>${rows}</tbody>`);
  renderCalendar(); renderDay(); renderRamadanCard();
  // Computer: die Tabelle hat ihren eigenen Lauf – heute steht darin gleich im Blick
  const wrap = $('#monthWrap'), row = $('#monthTable .today'), key = `${cursor.y}-${cursor.m}`;
  if (wrap.dataset.month !== key || !row) { wrap.dataset.month = key; wrap.scrollTop = row ? row.offsetTop - wrap.clientHeight * 0.4 : 0; }
}

/** Kalenderblatt: Montag bis Sonntag, darin der Hidschri-Tag */
function renderCalendar() {
  const full = de({ weekday: 'long', day: 'numeric', month: 'long' }), today = zonedParts(Date.now(), tz());
  setHTML($('#calGrid'), ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'].map((x) => `<span class="cal-wd">${x}</span>`).join('') + '<span></span>'.repeat((days[0].week + 6) % 7)
    + days.map((x) => {
      const cls = [x.today && 'today', x.past && 'past', x.fri && 'fri', x.ramadan && 'ram', x.special && !x.ramadan && 'special'].filter(Boolean).join(' ');
      return `<button class="cal-day ${cls}" type="button" data-day="${x.d.d}" aria-pressed="${x.d.d === chosen}" aria-label="${esc([full.format(noon(x.d)), x.today && 'heute', x.special].filter(Boolean).join(', '))}"><b>${x.d.d}</b><small>${x.hd}</small></button>`;
    }).join(''));
  $('#thisMonth').hidden = cursor.y === today.y && cursor.m === today.m && chosen === today.d;
}

/** Der gewählte Tag groß, mit seinen sechs Zeiten als Fenster */
function renderDay() {
  const x = days[chosen - 1]; if (!x || !app.S.location) return;
  const now = Date.now(), next = x.today && upcomingEvents(app.S.location, app.S.calc, now, 2).find((e) => e.at > now && sameDay(e.date, x.d))?.prayer;
  const name = de({ weekday: 'long' }).format(noon(x.d));
  setHTML($('#dayCard'), `<header><b class="dc-num">${x.d.d}</b><p><strong>${x.today ? `Heute, ${name}` : name}</strong><span>${esc(hijriText(x.d, { day: 'numeric', month: 'long', year: 'numeric' }))}</span>${x.special ? `<em>${esc(x.special)}</em>` : ''}</p></header>
    <ol class="dc-times">${PRAYERS.map((k) => `<li class="win ${k === next ? 'next' : x.today && x.t[k] <= now ? 'passed' : ''}"><div class="dc-win">${windowFrame(k, 'd', x.ramadan)}</div><span>${INFO[k].name}</span><b>${fmtTime(x.t[k]).replace(/ (\w+)$/, '<small>$1</small>')}</b></li>`).join('')}</ol>`);
}
/** Jede Minute: nächstes Gebet; nach Mitternacht der ganze Monat */
export function tickMonth() {
  const today = zonedParts(Date.now(), tz()), shown = days.find((x) => x.today);
  if (shown && !sameDay(shown.d, today)) { if (chosen === shown.d.d) { cursor = null; chosen = 0; } renderMonth(); } else renderDay();
}

// Monat als PNG oder PDF (wie angezeigt: Ort, Berechnung, Hidschri, heute, Freitage, Ramadan)
async function exportMonth(kind) {
  if (!app.S.location) { toast('Wähle zuerst einen Ort'); return; }
  try {
    const canvas = await monthCanvas({ title: $('#month-title').textContent, place: app.S.location.name, method: methodName(), hijri: hijriSpan(days),
      cols: PRAYERS.map((k) => INFO[k].name), ramadan: days.some((x) => x.ramadan), url: location.host,
      rows: days.map((x) => ({ day: x.label, hijri: x.hijri, times: PRAYERS.map((k) => fmtTime(x.t[k])), fri: x.fri, today: x.today, ramadan: x.ramadan })) });
    await save(canvas, kind, `Gebetszeiten-${fileName()}-${cursor.y}-${String(cursor.m).padStart(2, '0')}`);
  } catch { toast('Speichern hat nicht geklappt'); }
}
const fileName = () => app.S.location.name.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '');
async function save(canvas, kind, name) {
  const r = await saveFile(kind === 'pdf' ? await pdfBlob(canvas) : await pngBlob(canvas), `${name}.${kind}`);
  if (r === 'download') toast(kind === 'pdf' ? 'PDF gespeichert' : 'Bild gespeichert');
}

// ---------------- Ramadan-Kalender (Imsakiya) ----------------
/** Der laufende oder nächste Ramadan (Hidschri-Kalender mit eingestellter Korrektur): { hy, days, day, until } */
export function ramadanDays(now = Date.now()) {
  const today = zonedParts(now, tz());
  const isR = (d) => hijriParts(noon(d), 'UTC', hijriAdj()).m === 9;
  let d = { y: today.y, m: today.m, d: today.d }, until = 0;
  if (isR(d)) { while (isR(addDays(d, -1))) d = addDays(d, -1); } // heute Ramadan → zurück zum 1.
  else { while (!isR(d)) { d = addDays(d, 1); if (++until > 400) return null; } }
  const days = [];
  while (days.length < 31 && isR(d)) { days.push(d); d = addDays(d, 1); }
  return { hy: hijriParts(noon(days[0]), 'UTC', hijriAdj()).y, days, day: days.findIndex((x) => sameDay(x, today)) + 1, until };
}
/** Karte zeigen: im Ramadan und ab einem Monat davor – der Ramadan 1448 (2027) schon jetzt */
export const showRamadanCard = (r) => !!r && (r.day > 0 || r.until <= 30 || r.hy === 1448);

function renderRamadanCard() {
  const r = ramadanDays();
  $('#ramadanCard').hidden = !showRamadanCard(r);
  if (!r) return;
  setText($('#rcTitle'), `Ramadan ${r.hy}`);
  setText($('#rcSub'), r.day > 0 ? `Heute Tag ${r.day} von ${r.days.length}. Suhoor und Iftar für jeden Tag.`
    : `Ab ${de({ weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' }).format(noon(r.days[0]))}. Suhoor und Iftar für jeden Tag.`);
}

async function exportRamadan(kind) {
  const r = app.S.location && ramadanDays();
  if (!r) { toast('Wähle zuerst einen Ort'); return; }
  const today = zonedParts(Date.now(), tz()), wd = de({ weekday: 'short' });
  const long = de({ day: 'numeric', month: 'long' }), longY = de({ day: 'numeric', month: 'long', year: 'numeric' });
  const dur = (ms) => { const m = Math.round(ms / 60000); return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`; };
  const rows = r.days.map((d, i) => {
    const t = computeDay(d, app.S.location, app.S.calc);
    return {
      n: i + 1, day: wd.format(noon(d)).replace('.', ''), date: `${d.d}.${d.m}.`,
      ...Object.fromEntries(PRAYERS.map((k) => [k, fmtTime(t[k])])),
      fast: isFinite(t.fajr) && isFinite(t.maghrib) ? dur(t.maghrib - t.fajr) : '–',
      fri: isFriday(d), today: sameDay(d, today), qadr: i + 1 >= 21 && (i + 1) % 2 === 1,
    };
  });
  const a = r.days[0], b = r.days[r.days.length - 1];
  const range = `${(a.y === b.y ? long : longY).format(noon(a))} – ${longY.format(noon(b))}`;
  try {
    const canvas = await ramadanCanvas({ year: r.hy, place: app.S.location.name, method: methodName(), range, rows, url: location.host }, { print: kind === 'pdf' });
    await save(canvas, kind, `Ramadan-${r.hy}-${fileName()}`);
  } catch { toast('Speichern hat nicht geklappt'); }
}

export function bindMonth() {
  const move = (n) => { const d = new Date(Date.UTC(cursor.y, cursor.m - 1 + n, 1)); cursor = { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1 }; chosen = 0; renderMonth(); };
  $('#prevMonth').onclick = () => move(-1);
  $('#nextMonth').onclick = () => move(1);
  $('#thisMonth').onclick = () => { cursor = null; renderMonth(); };
  $('#calGrid').addEventListener('click', (e) => { const b = e.target.closest('[data-day]'); if (b) { chosen = +b.dataset.day; renderCalendar(); renderDay(); $(`#calGrid [data-day="${chosen}"]`).focus({ preventScroll: true }); } });
  $('#printBtn').onclick = () => window.print();
  $('#pngBtn').onclick = () => exportMonth('png');
  $('#pdfBtn').onclick = () => exportMonth('pdf');
  $('#rcPng').onclick = () => exportRamadan('png');
  $('#rcPdf').onclick = () => exportRamadan('pdf');
}
