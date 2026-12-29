// Testet das iPhone-Widget (Scriptable) mit nachgebauter Scriptable-API: alle Größen, Tageszeiten,
// Freitag (Dhuhr), Qiyam, Ramadan, Vorschau in der App und Einrichtungs-Hinweis.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { run, loadCode, texts, highlighted, images, SIZES } from './scriptable-mock.mjs';
import { computeDay, addDays, zonedParts, upcomingEvents } from '../web/js/praytimes.js';

let failed = 0;
const ok = (name, cond, extra = '') => { console.log(`${cond ? '✓' : '✗'} ${name}${extra ? ' – ' + extra : ''}`); if (!cond) failed++; };

execFileSync(process.execPath, [new URL('../scripts/build-widget.mjs', import.meta.url).pathname, '--check'], { stdio: 'inherit' });
const code = loadCode();
const cfg = { name: 'Saarbrücken', lat: 49.2402, lon: 6.9969, tz: 'Europe/Berlin', calc: { method: 'MWL', asr: 'standard', highLat: 'angle', adjust: { fajr: 0, sunrise: 0, dhuhr: 0, asr: 0, maghrib: 0, isha: 0 } }, clock: '24', hijriAdj: 0 };
const loc = { lat: cfg.lat, lon: cfg.lon, tz: cfg.tz };
const fmt = (ms) => new Intl.DateTimeFormat('de-DE', { timeZone: cfg.tz, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(ms);
const berlin = (y, m, d, h, min) => { // Ortszeit Berlin → Epoche
  const guess = Date.UTC(y, m - 1, d, h, min);
  const p = zonedParts(guess, cfg.tz);
  return guess - (Date.UTC(p.y, p.m - 1, p.d, p.h, p.min) - guess);
};
const NAMES = ['Fajr', 'Shuruq', 'Dhuhr', 'Asr', 'Maghrib', 'Isha', 'Qiyam'];
const hasDate = (n) => n.kind === 'date' || (n.children || []).some(hasDate);
const nextAt = (c) => upcomingEvents(loc, cfg.calc, c.now, 2).find((e) => e.at > c.now).at;

const cases = [
  { label: 'Freitag 19:10 (nach Isha → morgen)', now: berlin(2026, 11, 27, 19, 10), D: { y: 2026, m: 11, d: 28 }, next: 'Fajr', qiyamFrom: { y: 2026, m: 11, d: 27 } },
  { label: 'Freitag 12:00 (vor Dhuhr)', now: berlin(2026, 11, 27, 12, 0), D: { y: 2026, m: 11, d: 27 }, next: 'Dhuhr', qiyamFrom: { y: 2026, m: 11, d: 27 } },
  { label: 'Samstag 03:00 (vor Fajr)', now: berlin(2026, 11, 28, 3, 0), D: { y: 2026, m: 11, d: 28 }, next: 'Fajr', qiyamFrom: { y: 2026, m: 11, d: 27 } },
  { label: 'Ramadan 17:00 (Iftar)', now: berlin(2027, 2, 20, 17, 0), D: { y: 2027, m: 2, d: 20 }, next: 'Maghrib', qiyamFrom: { y: 2027, m: 2, d: 20 } },
  { label: 'Sommer 23:30 (Isha erst 23:53)', now: berlin(2027, 6, 21, 23, 30), D: { y: 2027, m: 6, d: 21 }, next: 'Isha', qiyamFrom: { y: 2027, m: 6, d: 21 } },
];

for (const c of cases) {
  const t = computeDay(c.D, loc, cfg.calc);
  const qiyam = computeDay(c.qiyamFrom, loc, cfg.calc).lastThird;
  const expected = [t.fajr, t.sunrise, t.dhuhr, t.asr, t.maghrib, t.isha, qiyam].map(fmt);
  for (const family of ['small', 'medium', 'large', 'extraLargePortrait']) {
    const st = await run(code, { family, now: c.now, cfg });
    const tx = texts(st.widget, c.now);
    ok(`${c.label} · ${family}: alle Gebete`, NAMES.every((n) => tx.includes(n)), tx.filter((x) => NAMES.includes(x)).join(' '));
    ok(`${c.label} · ${family}: richtige Zeiten`, expected.every((e) => tx.includes(e)), expected.filter((e) => !tx.includes(e)).join(' ') || expected.join(' '));
    ok(`${c.label} · ${family}: kein „Jumu’a“`, !tx.some((x) => /jum/i.test(x)));
    const hl = highlighted(st.widget);
    ok(`${c.label} · ${family}: ${c.next} hervorgehoben`, hl.includes(c.next), hl.join(' '));
    ok(`${c.label} · ${family}: Himmel ohne Fehler`, !!st.widget.backgroundImage && st.logs.length === 0, st.logs.join(' '));
    ok(`${c.label} · ${family}: Aktualisierung spätestens beim nächsten Gebet`, st.widget.refreshAfterDate > c.now && st.widget.refreshAfterDate.getTime() <= nextAt(c) + 1500);
    ok(`${c.label} · ${family}: ohne Countdown`, !hasDate(st.widget));
  }
  for (const family of ['accessoryRectangular', 'accessoryCircular', 'accessoryInline']) {
    const st = await run(code, { family, now: c.now, cfg });
    const tx = texts(st.widget, c.now).join(' ');
    const label = c.label.startsWith('Ramadan') ? 'Iftar' : c.next;
    ok(`${c.label} · ${family}`, tx.includes(label) && !st.widget.backgroundImage, tx);
    ok(`${c.label} · ${family}: ohne Countdown`, !hasDate(st.widget));
  }
}

// CarPlay (Parameter „carplay“): nur das nächste Gebet groß, darunter das danach – keine Liste, kein Countdown
for (const c of cases) {
  const st = await run(code, { family: 'small', now: c.now, cfg, param: 'carplay' });
  const tx = texts(st.widget, c.now);
  const label = c.label.startsWith('Ramadan') ? 'Iftar' : c.next;
  const n = upcomingEvents(loc, cfg.calc, c.now, 2).find((e) => e.at > c.now);
  ok(`${c.label} · CarPlay: ${label} groß mit Uhrzeit`, tx.includes(label) && tx.includes(fmt(n.at)), tx.join(' '));
  ok(`${c.label} · CarPlay: keine ganze Liste`, NAMES.filter((x) => tx.includes(x)).length <= 2 && !hasDate(st.widget), tx.join(' '));
}
{
  const st = await run(code, { family: 'small', now: berlin(2026, 11, 27, 12, 0), cfg, param: ' CarPlay ' });
  ok('CarPlay: Parameter unabhängig von Groß-/Kleinschreibung', texts(st.widget, 0).length <= 6);
}

// Ramadan: Tag an der Laternenkette, Suhoor und Iftar
{
  const now = berlin(2027, 2, 20, 17, 0);
  const tx = texts((await run(code, { family: 'large', now, cfg })).widget, now), chip = (n) => tx[tx.indexOf(n) + 1];
  const [d20, d21] = [20, 21].map((d) => computeDay({ y: 2027, m: 2, d }, loc, cfg.calc));
  ok('Ramadan: Tag, Iftar heute und Suhoor morgen', tx.includes('Ramadan, Tag 13') && tx.lastIndexOf('Iftar') > tx.indexOf('Iftar') && tx[tx.lastIndexOf('Iftar') + 1] === fmt(d20.maghrib) && chip('Suhoor bis') === fmt(d21.fajr), tx.slice(0, 12).join(' | '));
  ok('Ramadan: „Iftar“ groß, „Fastenbrechen“ als Hinweis', tx.includes('Iftar') && tx.includes('Fastenbrechen'));
  const tm = texts((await run(code, { family: 'medium', now, cfg })).widget, now);
  ok('Ramadan mittel: „Iftar“ nur einmal', tm.filter((x) => x === 'Iftar').length === 1, tm.slice(0, 6).join(' '));
}
// Sprache wie in der App
{
  const now = berlin(2027, 2, 20, 17, 0), all = async (lang) => { const out = []; for (const family of ['small', 'medium', 'large', 'accessoryRectangular', 'accessoryInline']) out.push(...texts((await run(code, { family, now, cfg: { ...cfg, lang } })).widget, now)); return out.filter((x) => x !== cfg.name); };
  const en = await all('en'), ar = await all('ar');
  ok('Englisch: alles übersetzt', en.includes('Sunrise') && en.includes('Ramadan, day 13') && en.includes('Breaking the fast') && !en.some((x) => /Tag|Fasten|Shuruq|[äöü]/.test(x)), en.filter((x) => /Tag|Fasten|Shuruq|[äöü]/.test(x)).join(' | '));
  ok('Arabisch: nur arabisch, Namen nicht doppelt', ar.includes('الإفطار') && ar.includes('13 رمضان') && !ar.some((x) => /[A-Za-z]{2}/.test(x.replace(cfg.name, ''))), ar.filter((x) => /[A-Za-z]{2}/.test(x.replace(cfg.name, ''))).join(' | '));
}
// Nacht: Sterne und Mond im Bild; Tag: keine Sterne
{
  const night = await run(code, { family: 'small', now: berlin(2026, 11, 27, 22, 0), cfg });
  const day = await run(code, { family: 'small', now: berlin(2026, 11, 27, 12, 0), cfg });
  const stars = (w) => (w.backgroundImage.svg.match(/<ellipse[^>]*fill="rgba\(255,255,255,/g) || []).length;
  ok('Nachts Sterne am Himmel', stars(night.widget) > 20, String(stars(night.widget)));
  ok('Mittags keine Sterne', stars(day.widget) === 0, String(stars(day.widget)));
  ok('Mond gezeichnet (Phase als Pfad)', /<path d="M/.test(night.widget.backgroundImage.svg));
  const big = texts((await run(code, { family: 'large', now: berlin(2026, 11, 27, 22, 0), cfg })).widget);
  ok('Groß: Mond in Prozent, Mitternacht und Qiyam', /^\d+ %$/.test(big[big.indexOf('Mond') + 1]) && /^\d\d:\d\d$/.test(big[big.indexOf('Mitternacht') + 1]), big.slice(-6).join(' '));
}
// 12-Stunden-Uhr
{
  const now = berlin(2026, 11, 27, 12, 0);
  const tx = texts((await run(code, { family: 'small', now, cfg: { ...cfg, clock: '12' } })).widget, now);
  ok('12-Stunden-Uhr', tx.some((x) => /AM|PM/.test(x)), tx.join(' '));
}
// Ort mit Sonderzeichen (wie beim Kopieren in der App eingesetzt)
{
  const now = berlin(2026, 11, 27, 12, 0);
  const odd = { ...cfg, name: 'Köln "Süd" */ </script> ✓' };
  const tx = texts((await run(code, { family: 'medium', now, cfg: odd })).widget, now);
  ok('Ortsname mit Sonderzeichen', tx.includes(odd.name));
}
// Sperrbildschirm: lädt genau zum nächsten Gebet neu (kein Zwischendurch-Neuladen, spart iOS-Budget)
{
  const now = berlin(2026, 11, 27, 12, 0);
  const st = await run(code, { family: 'accessoryRectangular', now, cfg });
  const t = computeDay({ y: 2026, m: 11, d: 27 }, loc, cfg.calc);
  ok('Sperrbildschirm: Neuladen zur Dhuhr-Minute', st.widget.refreshAfterDate.getTime() === t.dhuhr + 1500);
  const tx = texts(st.widget);
  const high = (n) => (n.kind === 'image' ? n.imageSize.height : n.kind === 'text' ? n.font.size * 1.2 : n.kind === 'spacer' ? n.length || 0 : n.dir === 'h' ? Math.max(0, ...n.children.map(high)) : n.children.reduce((a, c) => a + high(c), 0));
  ok('Sperrbildschirm: passt in die Höhe (höchstens 61 Punkte)', high({ ...st.widget, kind: 'stack', dir: 'v' }) <= 61, high({ ...st.widget, kind: 'stack', dir: 'v' }).toFixed(1));
  ok('Sperrbildschirm: groß Dhuhr, klein Asr', tx[0] === 'Dhuhr' && tx[1] === fmt(t.dhuhr) && tx[2] === 'Asr' && tx[3] === fmt(t.asr), tx.join(' '));
  const at = await run(code, { family: 'accessoryRectangular', now: t.dhuhr + 1500, cfg });
  const tx2 = texts(at.widget);
  ok('Zur Gebetszeit: „Dhuhr seit 12:20“ mit Kaaba', tx2[0] === 'Dhuhr' && tx2[1] === `seit ${fmt(t.dhuhr)}` && tx2[2] === 'Asr', tx2.join(' '));
  ok('Nach 10 Minuten rückt das nächste Gebet nach', at.widget.refreshAfterDate.getTime() === t.dhuhr + 10 * 60000 + 1500);
  const after = await run(code, { family: 'accessoryRectangular', now: t.dhuhr + 10 * 60000 + 1500, cfg });
  ok('Danach Asr groß', texts(after.widget)[0] === 'Asr', texts(after.widget).join(' '));
  const md = await run(code, { family: 'medium', now: t.dhuhr + 5 * 60000, cfg });
  ok('Mittel zur Gebetszeit: „seit“ + Dhuhr hervorgehoben', texts(md.widget).includes(`seit ${fmt(t.dhuhr)}`) && highlighted(md.widget).includes('Dhuhr'));
}
// In der App (Tippen aufs Widget): große Ansicht, kein Hinweisfenster
{
  const st = await run(code, { inApp: true, now: berlin(2026, 11, 27, 12, 0), cfg });
  ok('In der App: große Ansicht ohne Hinweis', st.presented === 'large' && !st.alert);
}
// Ohne eingesetzte Einstellungen: kein Fehler, kein Hinweistext
{
  const st = await run(code, { family: 'small', now: Date.now() });
  ok('Ohne Ort: nur „Athan“', texts(st.widget).join('') === 'Athan');
}
// Einstellungen aus der App übernehmen (Server), danach offline aus dem Zwischenspeicher
{
  const now = berlin(2026, 11, 27, 12, 0);
  const files = new Map();
  const id = 'ab'.repeat(16);
  const linked = { ...cfg, id, server: 'https://athan.test' };
  const berlinCfg = { name: 'Berlin', lat: 52.52, lon: 13.405, tz: 'Europe/Berlin', calc: { method: 'MWL', asr: 'standard', highLat: 'angle', adjust: {} }, clock: '24', hijriAdj: 0 };
  const net = (u) => { if (u === `https://athan.test/api/widget?id=${id}`) return JSON.stringify(berlinCfg); throw new Error('404'); };
  let st = await run(code, { family: 'medium', now, cfg: linked, files, net });
  const tb = computeDay({ y: 2026, m: 11, d: 27 }, berlinCfg, berlinCfg.calc);
  ok('Ort aus der App übernommen', texts(st.widget).includes('Berlin') && texts(st.widget).includes(fmt(tb.asr)), texts(st.widget).slice(0, 3).join(' '));
  st = await run(code, { family: 'medium', now: now + 10 * 60000, cfg: linked, files, net: () => { throw new Error('offline'); } });
  ok('Offline: zuletzt geladener Ort bleibt', texts(st.widget).includes('Berlin') && !st.requests.some((u) => u.includes('/api/')));
  st = await run(code, { family: 'medium', now: now + 2 * 3600000, cfg: linked, files, net: () => { throw new Error('offline'); } });
  ok('Nach einer Stunde neu gefragt, offline trotzdem Berlin', st.requests.some((u) => u.includes('/api/widget')) && texts(st.widget).includes('Berlin'));
  const plain = await run(code, { family: 'medium', now, cfg });
  ok('Ohne Verknüpfung: keine Internet-Anfrage', plain.requests.length === 0);
}
// Selbst-Update: neuere Version ersetzt das Skript, die eigenen Einstellungen bleiben drin – mit und ohne iCloud
{
  const now = berlin(2026, 11, 27, 11, 0);
  const linked = { ...cfg, id: 'cd'.repeat(16), server: 'https://athan.test' };
  const newer = code.replace(/WIDGET_VERSION = '[\d.]+'/, "WIDGET_VERSION = '9.9.9'");
  const net = (u) => (u.endsWith('/widget/athan-widget.js') ? newer : '{}');
  for (const [label, how] of [['iCloud', { iCloud: true }], ['auf dem iPhone', {}], ['auf dem iPhone, iCloud aus', { noICloud: true }]]) {
    const files = new Map(), path = how.iCloud ? '/icloud/Documents/Athan.js' : '/local/Documents/Athan.js';
    await run(code, { family: 'small', now, cfg: linked, files, net, ...how });                      // erst die Einstellungen
    await run(code, { family: 'small', now: now + 10 * 60000, cfg: linked, files, net, ...how });     // dann die neue Version
    const written = files.get(path) || '';
    ok(`Selbst-Update (${label})`, written.includes("WIDGET_VERSION = '9.9.9'") && written.includes('"name":"Saarbrücken"') && written.includes(`"id":"${linked.id}"`));
    const again = await run(code, { family: 'small', now: now + 30 * 60000, cfg: linked, files, net, ...how });
    ok(`Update höchstens zweimal am Tag (${label})`, !again.requests.some((u) => u.endsWith('.js')));
  }
  const update = async (answer) => { // liefert, ob das Skript ersetzt wurde
    const files = new Map([['/local/Documents/Athan.js', 'bisher']]);
    for (const m of [0, 10]) await run(code, { family: 'small', now: now + m * 60000, cfg: linked, files, net: (u) => (u.endsWith('.js') ? answer : '{}') });
    return files.get('/local/Documents/Athan.js') !== 'bisher';
  };
  ok('Gleiche Version: kein Überschreiben', !(await update(code)));
  ok('Kaputte Antworten: kein Überschreiben', !(await update('<html>Fehler</html>')) && !(await update("WIDGET_VERSION = '9.9.9' kaputt")));
  const files = new Map();
  const st = await run(code, { inApp: true, now, cfg: linked, files, net });
  ok('Antippen: holt Einstellungen und neue Version sofort', st.requests.length === 2 && files.get('/local/Documents/Athan.js').includes('9.9.9') && st.presented === 'large');
  ok('Ältere Widgets nehmen diese Version an', /await main\(\);\s*$/.test(code) && code.includes('/*CONFIG*/'));
}
// Zuverlässig: erst zeichnen, dann Internet – und im Moment des Gebets gar kein Internet
{
  const t = computeDay({ y: 2026, m: 11, d: 27 }, loc, cfg.calc);
  const linked = { ...cfg, id: 'ef'.repeat(16), server: 'https://athan.test' };
  const off = () => { throw new Error('Zeitüberschreitung'); };
  const calm = await run(code, { family: 'medium', now: t.dhuhr - 40 * 60000, cfg: linked, net: off });
  ok('Zuerst das Bild, dann das Internet', calm.order[0] === 'bild' && calm.order.includes('netz') && calm.completed);
  for (const at of [t.dhuhr + 1500, t.dhuhr + 60000, t.dhuhr - 30000]) {
    const st = await run(code, { family: 'medium', now: at, cfg: linked, net: off });
    ok(`Rund ums Gebet (${Math.round((at - t.dhuhr) / 1000)} s): keine Internet-Anfrage`, st.requests.length === 0 && !!st.widget);
  }
  const broken = await run(code, { family: 'small', now: t.dhuhr, cfg: { ...cfg, tz: 'Gibt/EsNicht' } });
  ok('Unerwarteter Fehler: schlichte Anzeige statt Fehlermeldung', !!broken.widget && texts(broken.widget).length > 0, texts(broken.widget).join(' '));
}
// Ramadan und Eid kommen von selbst und gehen von selbst – in jeder Größe
{
  const all = ['small', 'medium', 'large', 'extraLarge', 'extraLargePortrait', 'accessoryRectangular'], look = async (family, ...at) => texts((await run(code, { family, now: berlin(...at), cfg })).widget).join(' | ');
  for (const family of all) {
    const [before, eve, first, last, eid, after] = [await look(family, 2027, 2, 7, 12, 0), await look(family, 2027, 2, 7, 21, 0), await look(family, 2027, 2, 8, 12, 0), await look(family, 2027, 3, 8, 12, 0), await look(family, 2027, 3, 9, 12, 0), await look(family, 2027, 3, 20, 12, 0)];
    const day = (tx) => Number((/Ramadan, Tag (\d+)/.exec(tx) || /(\d+)\. Ramadan/.exec(tx) || [])[1]) || 0;
    ok(`${family}: Laterne erst ab dem Abend vor Ramadan, dann Tag für Tag`, day(before) === 0 && day(eve) === 1 && day(first) === 1 && day(last) === 29, [before, eve, first, last].map(day).join(' '));
    ok(`${family}: Eid Mubarak am Festtag, danach wieder der Bogen`, /Eid Mubarak/.test(eid) && day(eid) === 0 && !/Eid|Ramadan, Tag/.test(after));
  }
  const lock = async (...at) => texts((await run(code, { family: 'accessoryRectangular', now: berlin(...at), cfg })).widget);
  ok('Sperrbildschirm im Ramadan: tagsüber Iftar an zweiter Stelle', /Asr \d\d:\d\d Iftar 18:00$/.test((await lock(2027, 2, 20, 14, 0)).join(' ')), (await lock(2027, 2, 20, 14, 0)).join(' '));
  ok('Sperrbildschirm im Ramadan: nachts Suhoor, dann Iftar', /Suhoor bis 05:\d\d Iftar 18:01$/.test((await lock(2027, 2, 20, 23, 0)).join(' ')), (await lock(2027, 2, 20, 23, 0)).join(' '));
  for (const [label, at, want] of [['Ramadan', [2027, 2, 20, 23, 0], berlin(2027, 2, 21, 0, 0)], ['Eid', [2027, 3, 9, 23, 0], berlin(2027, 3, 10, 0, 0)]]) {
    const when = (await run(code, { family: 'accessoryRectangular', now: berlin(...at), cfg })).widget.refreshAfterDate.getTime();
    ok(`Sperrbildschirm: ${label} rückt um Mitternacht weiter`, Math.abs(when - want - 1500) < 60000);
  }
}
// Jedes Gerät, jede Sprache, das ganze Jahr: nichts scheitert, keine kaputten Koordinaten, und das Zeichnen bleibt schnell
{
  const screens = [[320, 568], [375, 667], [375, 812], [390, 844], [402, 874], [414, 736], [430, 932], [466, 678], [744, 1133]], families = Object.keys(SIZES);
  const places = [cfg, { ...cfg, lat: 69.65, lon: 18.96, tz: 'Europe/Oslo', name: 'Tromsø' }, { ...cfg, lat: -33.87, lon: 151.21, tz: 'Australia/Sydney', name: 'Sydney' }, { ...cfg, name: 'Llanfairpwllgwyngyllgogerychwyrndrobwllllantysiliogogoch', clock: '12' }];
  let n = 0, most = 0; const bad = [];
  for (let i = 0; i < 360; i++) {
    const now = berlin(2027, 1, 1, 0, 7) + i * 86400000 * 1.02 + (i * 7919 % 1440) * 60000, family = families[i % 8], p = { ...places[(i >> 1) % 4], lang: ['de', 'en', 'ar'][i % 3] };
    const st = await run(code, { family, now, cfg: p, screen: screens[i % 9] }), pics = images(st.widget), svg = pics.map((x) => x.svg).join('');
    if (st.logs.length || /NaN|undefined|Infinity/.test(svg + texts(st.widget).join(' '))) bad.push(`${new Date(now).toISOString()} ${family} ${p.name} ${st.logs.join(' ')}`);
    most = Math.max(most, (svg.match(/<(rect|ellipse|path|text)/g) || []).length); n++;
  }
  ok(`Quer durchs Jahr: ${n} Bilder auf allen Geräten ohne Fehler`, !bad.length, bad.slice(0, 3).join(' | '));
  ok('Zeichnen bleibt sparsam', most < 9000, `höchstens ${most} Formen`);
}
// iOS-Budget: einen ganzen Tag lang nur so oft neu zeichnen, wie nötig – und zu jedem Gebet pünktlich
for (const [name, p, y, m, d] of [['Saarbrücken im Winter', cfg, 2026, 12, 28], ['Saarbrücken im Sommer', cfg, 2027, 6, 21], ['Tromsø im Winter', { ...cfg, lat: 69.65, lon: 18.96, tz: 'Europe/Oslo' }, 2026, 12, 21], ['Mekka', { ...cfg, lat: 21.42, lon: 39.83, tz: 'Asia/Riyadh' }, 2027, 2, 20]]) {
  for (const [family, max] of [['large', 26], ['accessoryRectangular', 13]]) {
    const start = berlin(y, m, d, 0, 5), end = start + 86400000, at = [];
    for (let now = start; now < end;) {
      const next = (await run(code, { family, now, cfg: p })).widget.refreshAfterDate.getTime();
      if (next <= now + 59000) { at.push(NaN); break; }
      at.push(next); now = next;
    }
    const prayers = upcomingEvents({ lat: p.lat, lon: p.lon, tz: p.tz }, p.calc, start, 2).filter((e) => e.at < end).map((e) => e.at);
    ok(`${name}, ${family}: ${at.length} Aktualisierungen am Tag, jedes Gebet auf die Sekunde`, at.length <= max && prayers.every((q) => at.some((x) => x - q === 1500)));
  }
}
ok('Größen definiert', Object.keys(SIZES).length === 8);

console.log(failed ? `\n${failed} Widget-Test(s) fehlgeschlagen` : '\nAlle Widget-Tests bestanden');
process.exit(failed ? 1 : 0);
