// Ansicht „Monat“: der gewählte Tag und ein schlichter Kalender; alle Zeiten und der Ramadan-Kalender (Imsakiya) klappen auf Wunsch auf
import { computeDay, upcomingEvents, zonedParts, addDays, METHODS, PRAYERS } from './praytimes.js';
import { hijriParts, specialDay } from './hijri.js';
import { monthCanvas, ramadanCanvas } from './export.js';
import { openPreview, drawThumb, bindPreview } from './vorschau.js';
import { $, app, t as tx, LANG, AR, COMMA, LOCALE, INFO, esc, tz, fmtTime, hijriAdj, isFriday, setHTML, setText } from './state.js';

let cursor = null; // { y, m } angezeigter Monat
let chosen = 0;    // gewählter Tag darin
const noon = (d) => Date.UTC(d.y, d.m - 1, d.d, 12);
const date = (o) => new Intl.DateTimeFormat(LOCALE, { timeZone: 'UTC', ...o });
const hijriFmt = (o) => { try { return new Intl.DateTimeFormat(`${LANG === 'en' ? 'en-GB' : LANG}-u-ca-islamic-umalqura-nu-latn`, { ...o, timeZone: 'UTC' }); } catch { return null; } };
const hijriText = (d, o) => (hijriFmt(o)?.format(noon(d) + hijriAdj() * 86400000) || '').replace(/\s*(AH|هـ)$/, '');
const WEEK = tx('So Mo Di Mi Do Fr Sa').split(' ');
const HIJRI = LANG === 'de' && ['Muh.', 'Saf.', 'Rab. I', 'Rab. II', 'Dsch. I', 'Dsch. II', 'Radsch.', 'Scha.', 'Ram.', 'Schaw.', 'Dhu l-Q.', 'Dhu l-H.']; // kurz für die Tabelle
const methodName = () => tx((METHODS[app.S.calc.method] || METHODS.MWL).name);
const sameDay = (a, b) => a.y === b.y && a.m === b.m && a.d === b.d;

/** Alle Tage des angezeigten Monats, einmal berechnet – für Kalender, Tabelle, Bild und PDF */
function monthDays() {
  const { y, m } = cursor, today = zonedParts(Date.now(), tz());
  return Array.from({ length: new Date(Date.UTC(y, m, 0)).getUTCDate() }, (_, i) => {
    const d = { y, m, d: i + 1 }, h = hijriParts(noon(d), 'UTC', hijriAdj()), sp = specialDay(noon(d), 'UTC', hijriAdj());
    return {
      d, t: computeDay(d, app.S.location, app.S.calc), week: new Date(noon(d)).getUTCDay(), label: `${WEEK[new Date(noon(d)).getUTCDay()]} ${d.d}${LANG === 'de' ? '.' : ''}`,
      hijri: HIJRI ? `${h.d}. ${HIJRI[h.m - 1]}` : hijriText(d, { day: 'numeric', month: 'short' }), today: sameDay(today, d), past: y === today.y && m === today.m && d.d < today.d, fri: isFriday(d),
      // ✦ = in der Nacht davor eine der ungeraden letzten zehn Nächte
      ramadan: h.m === 9, qadr: h.m === 9 && h.d >= 21 && h.d % 2 === 1, special: h.m === 9 ? (h.d >= 21 ? tx('Die letzten zehn Nächte') : '') : sp && sp.kind !== 'soon' ? tx(sp.text, sp) : '',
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
  setText($('#month-title'), date({ month: 'long', year: 'numeric' }).format(Date.UTC(cursor.y, cursor.m - 1, 15)));
  if (!has) return;
  days = monthDays();
  chosen ||= now ? today.d : 1;
  setText($('#monthPlace'), `${app.S.location.name}${COMMA}${methodName()}`);
  renderCalendar(); renderDay(); renderTable(); renderRamadanCard();
}

/** Tabelle aller Tage – erst, wenn jemand sie aufklappt */
function renderTable() {
  if (!$('#monthAll').open || !days.length) return;
  const rows = days.map((x) => {
    const cls = [x.today && 'today', x.past && 'past', x.fri && 'fri', x.ramadan && 'ram', x.week === 1 && 'mon'].filter(Boolean).join(' ');
    const mark = x.qadr ? `<i class="qadr" title="${esc(tx('In der Nacht davor: eine der ungeraden letzten zehn Nächte (Laylat al-Qadr)'))}">✦</i>` : '';
    return `<tr class="${cls}"${x.today ? ' aria-current="date"' : ''}><th scope="row">${x.label}${mark}<span class="hd">${esc(x.hijri)}</span></th>${PRAYERS.map((k) => `<td${x.ramadan && (k === 'fajr' || k === 'maghrib') ? ' class="fast-edge"' : ''}>${fmtTime(x.t[k])}</td>`).join('')}</tr>`;
  }).join('');
  setHTML($('#monthTable'), `<thead><tr><th scope="col">${tx('Tag')}</th>${PRAYERS.map((k) => `<th scope="col">${INFO[k].name}</th>`).join('')}</tr></thead><tbody>${rows}</tbody>`);
}

/** Kalenderblatt: Montag bis Sonntag */
function renderCalendar() {
  const full = date({ weekday: 'long', day: 'numeric', month: 'long' }), today = zonedParts(Date.now(), tz());
  setHTML($('#calGrid'), [...WEEK.slice(1), WEEK[0]].map((x) => `<span class="cal-wd">${x}</span>`).join('') + '<span></span>'.repeat((days[0].week + 6) % 7)
    + days.map((x) => {
      const cls = [x.today && 'today', x.past && 'past', x.fri && 'fri', x.ramadan && 'ram', x.special && !x.ramadan && 'special'].filter(Boolean).join(' ');
      return `<button class="cal-day ${cls}" type="button" data-day="${x.d.d}" aria-pressed="${x.d.d === chosen}" aria-label="${esc([full.format(noon(x.d)), x.today && tx('heute'), x.special].filter(Boolean).join(COMMA))}">${x.d.d}</button>`;
    }).join(''));
  $('#thisMonth').hidden = cursor.y === today.y && cursor.m === today.m && chosen === today.d;
}

/** Der gewählte Tag groß, mit seinen sechs Zeiten */
function renderDay() {
  const x = days[chosen - 1]; if (!x || !app.S.location) return;
  const now = Date.now(), next = x.today && upcomingEvents(app.S.location, app.S.calc, now, 2).find((e) => e.at > now && sameDay(e.date, x.d))?.prayer;
  const name = date({ weekday: 'long' }).format(noon(x.d));
  setHTML($('#dayCard'), `<header><b class="dc-num">${x.d.d}</b><p><strong>${x.today ? tx('Heute, {name}', { name }) : name}</strong><span>${esc(hijriText(x.d, { day: 'numeric', month: 'long', year: 'numeric' }))}</span>${x.special ? `<em>${esc(x.special)}</em>` : ''}</p></header>
    <ol class="dc-times">${PRAYERS.map((k) => `<li class="${k === next ? 'next' : x.today && x.t[k] <= now ? 'passed' : ''}"><span>${INFO[k].name}</span><b>${fmtTime(x.t[k]).replace(/\s(\S+)$/, '<small>$1</small>')}</b></li>`).join('')}</ol>`);
}
/** Jede Minute: nächstes Gebet; nach Mitternacht der ganze Monat */
export function tickMonth() {
  const today = zonedParts(Date.now(), tz()), shown = days.find((x) => x.today);
  if (shown && !sameDay(shown.d, today)) { if (chosen === shown.d.d) { cursor = null; chosen = 0; } renderMonth(); } else renderDay();
}

// Monat als Bild oder PDF (wie angezeigt: Ort, Berechnung, Hidschri, heute, Freitage, Ramadan)
function previewMonth(kind) {
  const title = $('#month-title').textContent, place = app.S.location.name;
  const data = { title, place, method: methodName(), hijri: hijriSpan(days), cols: PRAYERS.map((k) => INFO[k].name), ramadan: days.some((x) => x.ramadan), url: location.host,
    rows: days.map((x) => ({ day: x.label, hijri: x.hijri, times: PRAYERS.map((k) => fmtTime(x.t[k])), fri: x.fri, today: x.today, ramadan: x.ramadan })) };
  openPreview({ title, name: `${tx('Gebetszeiten').replace(/ /g, '-')}-${fileName()}-${cursor.y}-${String(cursor.m).padStart(2, '0')}`, make: () => monthCanvas(data) }, kind);
}
const fileName = () => app.S.location.name.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '');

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
  setText($('#rcTitle'), tx('Ramadan {y}', { y: r.hy }));
  renderThumbs();
  setText($('#rcSub'), r.day > 0 ? tx('Heute Tag {n} von {of}', { n: r.day, of: r.days.length }) : tx('Ab {date}', { date: date({ day: 'numeric', month: 'long', year: 'numeric' }).format(noon(r.days[0])) }));
}

function ramadanData() {
  const r = ramadanDays(), today = zonedParts(Date.now(), tz());
  const long = date({ day: 'numeric', month: 'long' }), longY = date({ day: 'numeric', month: 'long', year: 'numeric' });
  const dur = (ms) => { const m = Math.round(ms / 60000); return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`; };
  const rows = r.days.map((d, i) => {
    const t = computeDay(d, app.S.location, app.S.calc);
    return {
      n: i + 1, day: WEEK[new Date(noon(d)).getUTCDay()], date: LANG === 'de' ? `${d.d}.${d.m}.` : `${d.d}/${d.m}`,
      ...Object.fromEntries(PRAYERS.map((k) => [k, fmtTime(t[k])])),
      fast: isFinite(t.fajr) && isFinite(t.maghrib) ? dur(t.maghrib - t.fajr) : '–',
      fri: isFriday(d), today: sameDay(d, today), qadr: i + 1 >= 21 && (i + 1) % 2 === 1,
    };
  });
  const a = r.days[0], b = r.days[r.days.length - 1];
  return { year: r.hy, place: app.S.location.name, method: methodName(), range: `${(a.y === b.y ? long : longY).format(noon(a))} – ${longY.format(noon(b))}`, rows, url: location.host };
}
const ramadanPage = (data) => (kind) => ramadanCanvas(data, { print: kind === 'pdf' }); // Bild: festlich dunkel, PDF: hell für den Drucker
function previewRamadan(kind) {
  const data = ramadanData();
  openPreview({ title: tx('Ramadan {y}', { y: data.year }), name: `Ramadan-${data.year}-${fileName()}`, make: ramadanPage(data) }, kind);
}
/** Beide Blätter klein – erst, wenn jemand aufklappt, und nur neu, wenn sich etwas geändert hat */
let drawn = '';
async function renderThumbs() {
  if (!$('#ramadanCard').open || $('#ramadanCard').hidden) return;
  const data = ramadanData(), key = JSON.stringify(data), make = ramadanPage(data);
  if (key === drawn) return;
  drawn = key;
  try {
    for (const [kind, target] of [['png', '#rcPng canvas'], ['pdf', '#rcPdf canvas']]) {
      const page = await make(kind);
      if (key !== drawn) return; // inzwischen gibt es Neueres
      drawThumb($(target), page);
    }
  } catch { drawn = ''; }
}

export function bindMonth() {
  const move = (n) => { const d = new Date(Date.UTC(cursor.y, cursor.m - 1 + n, 1)); cursor = { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1 }; chosen = 0; renderMonth(); };
  $('#prevMonth').onclick = () => move(-1);
  $('#nextMonth').onclick = () => move(1);
  $('#thisMonth').onclick = () => { cursor = null; renderMonth(); };
  $('#calGrid').addEventListener('click', (e) => { const b = e.target.closest('[data-day]'); if (b) { chosen = +b.dataset.day; renderCalendar(); renderDay(); $(`#calGrid [data-day="${chosen}"]`).focus({ preventScroll: true }); } });
  $('#monthAll').addEventListener('toggle', renderTable);
  window.addEventListener('beforeprint', () => { $('#monthAll').open = true; renderTable(); }); // gedruckt wird immer die Tabelle
  $('#printBtn').onclick = () => window.print();
  bindPreview();
  $('#ramadanCard').addEventListener('toggle', renderThumbs);
  $('#pngBtn').onclick = () => previewMonth('png');
  $('#pdfBtn').onclick = () => previewMonth('pdf');
  $('#rcPng').onclick = () => previewRamadan('png');
  $('#rcPdf').onclick = () => previewRamadan('pdf');
}
