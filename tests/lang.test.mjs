// Prüft die Sprachen: Zu jedem Text in index.html und im Code gibt es Englisch und Arabisch, nichts ist doppelt oder übrig.
//   node tests/lang.test.mjs [--fehlend]   (--fehlend: fehlende Texte als JSON)
import { readFileSync, readdirSync } from 'node:fs';
import en from '../web/js/text-en.js';
import ar from '../web/js/text-ar.js';

const read = (p) => readFileSync(new URL(`../web/${p}`, import.meta.url), 'utf8');
let failed = 0;
const ok = (name, cond, extra = '') => { console.log(`${cond ? '✓' : '✗'} ${name}${extra !== '' ? ' – ' + extra : ''}`); if (!cond) failed++; };
const tidy = (s) => s.replace(/\s+/g, ' ').trim(), LETTERS = /[A-Za-zÄÖÜäöüß]{2}/;
const decode = (s) => s.replace(/&#xFE0E;/g, '\uFE0E').replace(/&amp;/g, '&');
// enOnly: Namen und Bedeutungen, die auf Arabisch gar nicht erscheinen (dort steht das arabische Original)
const keys = new Set(), enOnly = new Set(), add = (k, only = false) => { k = tidy(k); if (!LETTERS.test(k)) return; if (only) { if (!keys.has(k)) enOnly.add(k); } else { keys.add(k); enOnly.delete(k); } };

// ---------------- index.html ----------------
let html = read('index.html').replace(/<!--[\s\S]*?-->/g, '').replace(/^[\s\S]*?<body>/, '').replace(/<noscript>[\s\S]*?<\/noscript>/g, '');
for (const m of html.matchAll(/ (?:aria-label|placeholder|title|alt)="([^"]*)"/g)) add(decode(m[1]));
html = html.replace(/<(\w+)([^>]*) data-t(?: [^>]*)?>([\s\S]*?)<\/\1>/g, (_, tag, a, inner) => { keys.add(tidy(decode(inner))); return ''; });
html = html.replace(/<(p|span|blockquote|small|div)\b[^>]* lang="[^"]*"[^>]*>[^<]*<\/\1>/g, '');
for (const m of html.replace(/<[^>]*>/g, '\u0001').split('\u0001')) add(decode(m));

// ---------------- Code: alles in t('…') bzw. tx('…') und die Texte, die von dort übersetzt werden ----------------
const str = /'((?:[^'\\]|\\.)*)'/g, unq = (s) => s.replace(/\\uFE0E/g, '\uFE0E').replace(/\\'/g, "'");
for (const f of readdirSync(new URL('../web/js/', import.meta.url)).filter((x) => x.endsWith('.js') && !/^(text-|i18n)/.test(x))) {
  const src = read(`js/${f}`);
  for (const m of src.matchAll(/(?<![\w.])tx?\(/g)) { // bis zur schließenden Klammer
    let i = m.index + m[0].length, depth = 1, q = '';
    const from = i;
    for (; depth && i < src.length; i++) { const c = src[i]; if (q) { if (c === '\\') i++; else if (c === q) q = ''; } else if (c === "'" || c === '`') q = c; else if (c === '(') depth++; else if (c === ')') depth--; }
    const arg = src.slice(from, i - 1).replace(/===? '[^']*'/g, '').replace(/(['\])]), (?:\{|INFO|v\)|loc)[\s\S]*$/, '$1').replace(/\[key[\s\S]*/, '');
    for (const s of arg.matchAll(str)) if (!/^([a-z]*[.#-][a-z.#-]*|sunrise|maghrib|fajr|dua|athan|ready|bark|pdf|notify|mix|test|custom|[a-z])$/.test(s[1])) add(unq(s[1]));
  }
  const some = (re) => { for (const m of src.matchAll(re)) for (const s of m[0].matchAll(str)) if (/^[A-ZÄÖÜ{]|^jedes/.test(s[1])) add(unq(s[1])); };
  if (f === 'state.js') some(/info\([^)]*\)/g);
  if (f === 'hijri.js') { some(/text: [^,\n]*'[^']*'(?: : '[^']*')?/g); some(/const PHASES = [^\n]*/g); }
  if (f === 'qibla.js') some(/const WINDS = [^\n]*/g);
  if (f === 'settings.js') { some(/show\((?!state)[^\n]*/g); some(/done\([^\n]*/g); for (const m of src.matchAll(/^ {2}\['\w+', '([^']+)', (?:\[|null)/gm)) add(m[1]); }
  if (f === 'iphone.js') some(/show\('[^\n]*/g);
  if (f === 'gebet.js') { some(/const GROUPS = [^\n]*/g); add('jedes Mal eine andere'); }
}
{
  const { SAY, FATIHA, buildPrayer } = await import('../web/js/gebet-plan.js'), { METHODS } = await import('../web/js/praytimes.js');
  const quran = JSON.parse(read('quran.json')), voices = JSON.parse(read('muezzins.json')).voices;
  for (const x of Object.values(SAY).flat()) add(x.de, true);
  for (const x of FATIHA) add(x[1], true);
  for (const id of ['84', '96']) for (const p of ['fajr', 'isha']) for (const s of buildPrayer({ prayer: p, fatiha: quran.suras.find((q) => q.id === '1'), suras: [quran.suras.find((q) => q.id === id), quran.suras.find((q) => q.id === '112')], athan: true })) {
    if (!s.sura) add(s.title);
    for (const x of s.items) { if (x.hint) add(x.hint); if (x.wait) add(x.tr); if (x.de) add(x.de, !x.wait); }
  }
  for (const s of quran.suras) if (s.id !== '1') add(s.de, true);
  for (const r of quran.reciters) add(r.name);
  for (const v of voices) { add(v.name, true); add(v.place); }
  for (const m of Object.values(METHODS)) add(m.name);
}

if (process.argv.includes('--fehlend')) { console.log(JSON.stringify([...keys].filter((k) => !(k in en) || !(k in ar)).concat([...enOnly].filter((k) => !(k in en))), null, 0).replace(/","/g, '",\n"')); process.exit(0); }
for (const [name, dict, all] of [['Englisch', en, new Set([...keys, ...enOnly])], ['Arabisch', ar, keys]]) {
  const same = name === 'Arabisch' ? [...all].filter((k) => typeof dict[k] === 'string' && !/[\u0600-\u06ff]/.test(dict[k]) && !/^(PDF|Bark|Athan)$/.test(k)) : [];
  const missing = [...all].filter((k) => !(k in dict)), extra = Object.keys(dict).filter((k) => !all.has(k));
  ok(`${name}: zu jedem Text vorhanden`, missing.length === 0, missing.length ? `${missing.length} fehlen: ${missing.slice(0, 5).join(' | ')}` : all.size);
  ok(`${name}: nichts übrig`, extra.length === 0, extra.slice(0, 6).join(' | '));
  if (name === 'Arabisch') ok('Arabisch ist arabisch', same.length === 0, same.slice(0, 6).join(' | '));
  // Platzhalter und Auszeichnungen müssen gleich bleiben
  const probe = { n: 12, r: 4, y: 1448, of: 29, name: '§name', ar: '§ar', time: '§time', place: '§place', date: '§date', about: '§about', mode: '§mode', label: '§label', wind: '§wind', phase: '§phase', title: '§title', rakat: '§rakat', sura: '§sura', v: '§v' };
  const bad = [...all].filter((k) => k in dict).filter((k) => {
    const val = typeof dict[k] === 'function' ? dict[k](probe) : dict[k], text = val.replace(/\{(\w+)\}/g, (_, x) => probe[x] ?? '??');
    const want = [...k.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).filter((x) => !['n', 'r', 'ar', 'name'].includes(x) || (x === 'name' && !/\(\{ar\}\)/.test(k)));
    return want.some((x) => !text.includes(String(probe[x]))) || (k.match(/<[^>]+>/g) || []).sort().join() !== (val.match(/<[^>]+>/g) || []).sort().join();
  });
  ok(`${name}: Platzhalter und Auszeichnungen vollständig`, bad.length === 0, bad.slice(0, 5).join(' | '));
}
console.log(failed ? `\n${failed} Test(s) fehlgeschlagen` : '\nAlle Sprach-Tests bestanden');
process.exit(failed ? 1 : 0);
