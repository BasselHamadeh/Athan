// Prüft den Ablauf der fünf Gebete: Rakʿa, Haltungen, Worte, laut/leise, Suren und der Korantext dazu
//   node tests/gebet.test.mjs
import { readFileSync } from 'node:fs';
import { CLIPS, PRAYER, PRAYERS5, SAY, FATIHA, buildPrayer, spoken, timing, estimate, mixSuras } from '../web/js/gebet-plan.js';

let failed = 0;
const ok = (name, cond, extra = '') => { console.log(`${cond ? '✓' : '✗'} ${name}${extra !== '' ? ' – ' + extra : ''}`); if (!cond) failed++; };
const data = JSON.parse(readFileSync(new URL('../web/quran.json', import.meta.url), 'utf8'));
const by = (id) => data.suras.find((s) => s.id === id), fatiha = by('1');
const build = (prayer, a = '109', b = '112', opts = {}) => buildPrayer({ prayer, fatiha, suras: [by(a), by(b)], ...opts });
const clips = (steps) => steps.flatMap((s) => s.items).map((x) => x.clip).filter(Boolean);
const count = (list, x) => list.filter((y) => y === x).length;

const RAKAT = { fajr: 2, dhuhr: 4, asr: 4, maghrib: 3, isha: 4 }, TAKBIR = { 2: 11, 3: 17, 4: 22 };
let takbirs = 0;
for (const p of PRAYERS5) {
  const s = build(p), n = RAKAT[p], c = clips(s), r = (i) => s.filter((x) => x.rakat === i);
  takbirs += count(c, 'takbir');
  ok(`${p}: ${n} Rakʿa, ${TAKBIR[n]} Takbir`, PRAYER[p].rakat === n && Math.max(...s.map((x) => x.rakat)) === n && count(c, 'takbir') === TAKBIR[n], count(c, 'takbir'));
  ok(`${p}: jede Rakʿa mit Stehen, Verbeugung, Aufrichten, zwei Niederwerfungen und Sitzen dazwischen`,
    Array.from({ length: n }, (_, i) => r(i + 1).map((x) => x.pose).join('>').replace(/^(qiyam>)+/, 'qiyam>')).every((x) => x.startsWith('qiyam>ruku>itidal>sujud>jalsa>sujud')));
  ok(`${p}: al-Fatiha genau einmal je Rakʿa, vollständig und in Reihenfolge`,
    Array.from({ length: n }, (_, i) => r(i + 1).filter((x) => x.title === 'al-Fatiha')).every((f) => f.length === 1 && f[0].items.filter((x) => x.verse).map((x) => x.verse).join() === '001001,001002,001003,001004,001005,001006,001007' && f[0].items.at(-1).tr === 'Amin'));
  const suras = s.filter((x) => ['al-Kafirun', 'al-Ikhlas'].includes(x.title));
  ok(`${p}: Sure nur in der 1. und 2. Rakʿa, mit Basmala`, suras.map((x) => x.rakat + x.title).join() === '1al-Kafirun,2al-Ikhlas' && suras.every((x) => x.items[0].verse === '001001')
    && suras[0].items.slice(1).map((x) => x.verse).join() === '109001,109002,109003,109004,109005,109006');
  ok(`${p}: dreimal Lobpreis in Verbeugung und Niederwerfung`, count(c, 'ruku') === 3 * n && count(c, 'sujud') === 6 * n && count(c, 'ghfir') === 2 * n && count(c, 'tasmi') === n);
  const sit = s.filter((x) => x.pose === 'tashahhud');
  ok(`${p}: ${n > 2 ? 'erstes Sitzen nach der 2. Rakʿa ohne Segenswünsche, ' : 'nur ein '}letztes Sitzen vollständig`, sit.length === (n > 2 ? 2 : 1)
    && (n === 2 || (sit[0].rakat === 2 && clips([sit[0]]).join() === 'takbir,tah1,tah2,tah3,tah4,tah5,tah6'))
    && sit.at(-1).rakat === n && clips([sit.at(-1)]).join() === 'takbir,tah1,tah2,tah3,tah4,tah5,tah6,sal1,sal2,sal3,sal4,sal5,sal6,dua1,dua2,dua3,dua4');
  ok(`${p}: Eröffnung nur in der 1. Rakʿa, Schlussgruß rechts und links am Ende`, s.filter((x) => x.title === 'Eröffnung').length === 1 && clips(r(1).slice(0, 1)).join() === 'takbir,thana1,thana2,thana3,thana4,taawwudh'
    && s.at(-2).items.map((x) => x.pose).join() === 'salam-r,salam-l' && s.at(-1).title === 'Nach dem Gebet' && count(c, 'istighfar') === 3);
  const loud = (i) => r(i).flatMap((x) => x.items).filter((x) => x.verse).map((x) => spoken(x, 'imam'));
  ok(`${p}: laut in Rakʿa ${PRAYER[p].aloud ? '1 und 2' : '–'}`, Array.from({ length: n }, (_, i) => loud(i + 1)).every((x, i) => x.every((y) => y === (i + 1 <= ({ fajr: 2, maghrib: 2, isha: 2 })[p])) || (!({ fajr: 2, maghrib: 2, isha: 2 })[p] && x.every((y) => !y))));
}
ok('94 Takbir am Tag', takbirs === 94, takbirs);
{
  const s = build('isha', 'kursi', 'hashr-ende', { athan: true });
  ok('Athan zuerst, dann die Absicht', s[0].title === 'Athan' && s[1].title === 'Absicht' && s[2].title === 'Eröffnung');
  ok('Mitten aus einer Sure: ohne Basmala, richtige Verse', s.find((x) => x.title === 'Ayat al-Kursi').items.map((x) => x.verse).join() === '002255' && s.find((x) => x.title === 'al-Hashr, Ende').items.map((x) => x.verse).join() === '059022,059023,059024');
  const alaq = build('fajr', '84', '96'), of = (r) => alaq.filter((x) => x.rakat === r).map((x) => x.title);
  ok('al-Inshiqaq und al-Alaq: Niederwerfung zum Vers, dann weiter', of(1).slice(2, 6).join() === 'al-Inshiqaq,Niederwerfung zum Vers,al-Inshiqaq,Verbeugung' && of(2).slice(1, 5).join() === 'al-Alaq,Niederwerfung zum Vers,Wieder stehen,Verbeugung'
    && alaq[3].items.at(-1).verse === '084021' && alaq[5].items[1].verse === '084022' && alaq[5].items.at(-1).verse === '084025' && alaq.filter((x) => x.rakat === 2).flatMap((x) => x.items).find((x) => x.verse === '096019'));
  const imam = build('isha').flatMap((x) => x.items).filter((x) => x.clip && spoken(x, 'imam')).map((x) => x.clip);
  ok('Wie beim Imam: nur Takbir, Samiʿa llah und Schlussgruß (danach Dhikr)', [...new Set(imam)].join() === 'takbir,tasmi,salam,istighfar,anta1,anta2');
}

// ---------------- Worte und Aufnahmen ----------------
const used = new Set(clips(build('isha')));
ok('Jeder Baustein vorhanden und benutzt', [...used].every((x) => CLIPS[x]) && Object.keys(CLIPS).every((x) => used.has(x)));
const ends = Object.values(CLIPS);
ok('Bausteine überlappen nicht', ends.every(([a], i) => !i || a > ends[i - 1][0] + ends[i - 1][1] + 0.2));
const words = Object.values(SAY).flat();
ok('Zu jedem Wort Arabisch, Umschrift und Bedeutung', words.every((x) => /[\u0621-\u064a]/.test(x.ar) && x.tr && x.de) && FATIHA.length === 7);

// ---------------- Korantext ----------------
ok('6236 Verse, sechs Rezitatoren', data.ayahs.length === 114 && data.ayahs.reduce((a, b) => a + b) === 6236 && data.reciters.length === 6 && data.reciters.every((r) => r.src.length === 2 && r.src.every((u) => /^https:/.test(u))));
const whole = data.suras.filter((s) => /^\d+$/.test(s.id));
ok('Ganze Suren vollständig: al-Fatiha und 78–114', whole.length === 38 && whole.every((s) => s.a === 1 && s.verse.length === data.ayahs[s.s - 1] && (s.s === 1 || (s.s >= 78 && s.s <= 114))));
const plain = (t) => t.replace(/[^\u0621-\u064a ]/g, '');
ok('Basmala steht getrennt, nie im ersten Vers', whole.filter((s) => s.s !== 1).every((s) => s.basmala && !plain(s.verse[0]).startsWith('بسم الله الرحمن')) && plain(fatiha.verse[0]) === 'بسم الله الرحمن الرحيم');
ok('Quelle und Bedingungen von Tanzil stehen dabei', /tanzil\.net/.test(data.source) && /CHANGING IT IS NOT ALLOWED/.test(data.source));

// ---------------- Zeiten ----------------
const plan = (hear, pace) => ({ hear, pace });
ok('Zum Nachsprechen bleibt mehr Zeit', timing(SAY.ruku, 2, plan('all', 'repeat')).gap > 2 && timing(SAY.ruku, 2, plan('all', 'flow')).gap < 1.5);
ok('Bewegung hat genug Zeit', timing({ ...SAY.takbir, aloud: true, move: 3.4 }, 1.9, plan('all', 'flow')).gap === 3.4);
const mins = (p, o) => estimate(build(p), o);
ok('Dauer im üblichen Rahmen', mins('fajr', plan('all', 'flow')) <= 8 && mins('isha', plan('all', 'flow')) <= 13 && mins('isha', plan('all', 'swift')) <= 11, PRAYERS5.map((p) => `${p} ${['swift', 'flow', 'repeat'].map((x) => mins(p, plan('all', x))).join('/')} min`).join(', '));

// ---------------- Abwechselnd ----------------
let good = true; const seen = new Set();
for (let i = 0; i < 400; i++) { const [a, b] = mixSuras(data.suras, ['mix', 'mix']); seen.add(a.s); if (!(a.s < b.s && a.s >= 93 && b.s <= 114 && a.s !== 96 && b.s !== 96)) good = false; }
for (const id of ['93', '112', '114', 'kursi']) for (let i = 0; i < 60; i++) { const [a, b] = mixSuras(data.suras, [id, 'mix']); if (a.id !== id || b.id === id || !b || (id !== '114' && b.s <= a.s)) good = false; const [c, d] = mixSuras(data.suras, ['mix', id]); if (d.id !== id || !c || c.id === id) good = false; }
ok('Abwechselnd: zwei verschiedene kurze Suren in der Reihenfolge des Korans', good && seen.size > 12, seen.size);

console.log(failed ? `\n${failed} Test(s) fehlgeschlagen` : '\nAlle Gebets-Tests bestanden');
process.exit(failed ? 1 : 0);
