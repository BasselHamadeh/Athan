// Ansicht „Beten“ und der Gebets-Bildschirm: Gebet und Suren wählen, beginnen – danach läuft alles von selbst bis zum Schlussgruß.
// Alles, was auf dem Bildschirm steht, folgt aus der Stelle in der fertigen Aufnahme (gebet-ton.js).
import { computeDay, zonedParts, PRAYERS } from './praytimes.js';
import { PRAYER, PRAYERS5, SAJDA, buildPrayer, duePrayer, estimate, mixSuras } from './gebet-plan.js';
import { prepare, compose, verseUrl } from './gebet-ton.js';
import { Figure } from './figur.js';
import { windowFrame } from './fenster.js';
import { player, extra, athanData, stopAll } from './athan.js';
import { renderQiblaCard } from './qibla.js';
import * as plat from './platform.js';
import { $, $$, app, t as tx, AR, LOCALE, INFO, esc, setHTML, setText, tz, fmtTime, isFriday, isRamadanDay, commit, toast, openSheet, closeSheet, bindSheet } from './state.js';

// ---------------- Daten ----------------
let quran = null;
async function loadQuran() {
  if (!quran) { const r = await fetch('quran.json'); if (!r.ok) throw new Error('quran.json'); quran = await r.json(); }
  return quran;
}
const sura = (id) => quran.suras.find((s) => s.id === id);
const conf = () => {
  const p = app.S.pray;
  return { ...p, suras: p.suras.map((id, i) => (id === 'mix' || (sura(id) && id !== '1') ? id : ['109', '112'][i])), reciter: quran.reciters.some((r) => r.id === p.reciter) ? p.reciter : quran.reciters[0].id };
};
const set = (change) => commit({ pray: { ...app.S.pray, ...change } });

// ---------------- Auswahl ----------------
let picked = null; // null = passend zur Uhrzeit
function dayTimes(now) {
  if (!app.S.location) return null;
  const d = zonedParts(now, tz()), date = { y: d.y, m: d.m, d: d.d }, t = computeDay(date, app.S.location, app.S.calc);
  let current = null;
  for (const k of PRAYERS) if (t[k] <= now) current = k;
  return { t, date, current };
}
/** Name der Sure in der gewählten Sprache */
const nameOf = (s) => (AR ? s.ar : s.name);
/** Das gewählte Gebet, sonst das gerade fällige (ohne Ort: Dhuhr) */
const prayerNow = (day) => picked || duePrayer(day ? day.current : 'sunrise');
const SAMPLE = '103'; // mittlere kurze Sure, zum Schätzen bei „Abwechselnd“
// „Abwechselnd“ wird vorher ausgelost, damit die Rezitation schon bereitliegt
let drawn = { key: '', suras: [] };
function chosenSuras() {
  const key = conf().suras.join();
  if (drawn.key !== key) drawn = { key, suras: mixSuras(quran.suras, conf().suras) };
  return drawn.suras;
}
function stepsFor(prayer, ids, athan) { return buildPrayer({ prayer, fatiha: sura('1'), suras: ids.map((id) => (typeof id === 'string' ? sura(id) : id)), athan }); }

/** Anfang des gewählten Athans (zwei Verse) – nur, wenn er vorher erklingen soll */
function athanPart() {
  const v = conf().athan && (app.voices.find((x) => x.id === app.S.voice) || app.voices.find((x) => x.id === 'makkah_mulla'));
  return v?.clip?.[2] ? { id: v.id, load: () => athanData(v.id), from: Math.max(0, v.clip[0] - 0.15), to: v.clip[2] } : null;
}

export function renderPray() {
  if (!quran) { loadQuran().then(renderPray).catch(() => toast(tx('Gerade nicht erreichbar'))); return; }
  const now = Date.now(), day = dayTimes(now), p = prayerNow(day), c = conf(), { rakat } = PRAYER[p], ramadan = isRamadanDay(now);
  setHTML($('#prayPick'), PRAYERS5.map((k) => `<label class="win">${windowFrame(k, 'p', ramadan)}<input type="radio" name="pray" value="${k}"><span class="w-text"><span class="w-name">${INFO[k].name}</span></span></label>`).join(''));
  for (const r of $$('input[name="pray"]')) { r.checked = r.value === p; r.parentElement.classList.toggle('on', r.checked); }
  setText($('#prayName'), INFO[p].name); setText($('#prayAr'), INFO[p].ar);
  setText($('#prayInfo'), tx('{r} Rak’a, etwa {n} Minuten', { r: rakat, n: estimate(stepsFor(p, c.suras.map((id) => (id === 'mix' ? SAMPLE : id)), c.athan), c.repeat) }));
  let hint = '';
  if (day && p !== day.current && !(p === 'isha' && !day.current)) hint = tx(day.t[p] > now ? '{name} beginnt erst um {time}.' : 'Die Zeit für {name} ist vorbei – du holst es nach.', { name: INFO[p].name, time: fmtTime(day.t[p]) });
  else if (p === 'dhuhr' && day && isFriday(day.date)) hint = tx('Freitag: In der Moschee ersetzt das Freitagsgebet das Dhuhr. Allein betest du vier Rak’a.');
  $('#prayHint').hidden = !hint; setText($('#prayHint'), hint);
  setHTML($('#suraDuo'), c.suras.map((id, i) => {
    const s = id === 'mix' ? { name: tx('Abwechselnd'), de: 'jedes Mal eine andere', ar: tx('Abwechselnd') } : sura(id), n = tx('{n}. Rak’a', { n: i + 1 });
    return `<button class="sura-tile" type="button" data-rakat="${i}" aria-haspopup="dialog" aria-label="${esc(tx('{rakat}: {sura}. Andere Sure wählen', { rakat: n, sura: nameOf(s) }))}"><small>${n}</small><i lang="ar">${AR || id !== 'mix' ? s.ar : 'سُورَة'}</i>${AR ? '' : `<b>${esc(s.name)}</b><span>${esc(tx(s.de))}</span>`}<em>${tx('Ändern')}</em></button>`;
  }).join(''));
  setText($('#prayRest'), tx(rakat === 3 ? 'Vor jeder Sure kommt al-Fatiha, in der 3. Rak’a nur al-Fatiha.' : rakat > 3 ? 'Vor jeder Sure kommt al-Fatiha, in der 3. und 4. Rak’a nur al-Fatiha.' : 'Vor jeder Sure kommt al-Fatiha.'));
  const [a, b] = c.suras.map((id) => (id === 'mix' ? null : sura(id)));
  $('#orderHint').hidden = !(a && b && (a.s > b.s || (a.s === b.s && a.a > b.a)));
  setText($('#prayStart span'), tx('{name} beten', INFO[p]));
  setHTML($('#prayReciter'), quran.reciters.map((r) => `<option value="${r.id}">${esc(tx(r.name))}</option>`).join(''));
  $('#prayReciter').value = c.reciter; $('#prayAthan').checked = c.athan; $('#prayRepeat').checked = c.repeat;
  $('#prayError').hidden = true;
  renderQiblaCard(now);
  warm();
}
// Schon hier alles vorbereiten, damit das Gebet beim Antippen sofort beginnt
let warmTimer = 0;
function warm() {
  clearTimeout(warmTimer);
  if (navigator.connection?.saveData) return;
  warmTimer = setTimeout(() => { if (!app.praying && !$('[data-view="beten"]').hidden) prepare(stepsFor('fajr', chosenSuras(), false), { reciter: conf().reciter, athan: athanPart() }).catch(() => { /* beim Beginn noch einmal */ }); }, 400);
}

// ---------------- Sure wählen ----------------
const GROUPS = [['short', 'Kurz', (s) => s.s >= 93], ['long', 'Länger', (s) => s.s >= 78 && s.s < 93], ['special', 'Besondere Verse', (s) => /\D/.test(s.id)]];
let side = 0, group = 'short';
const length = (sec) => (sec < 58 ? tx('{n} Sek.', { n: Math.round(sec / 5) * 5 }) : tx('{n} min', { n: (Math.round(sec / 30) / 2).toLocaleString(LOCALE) }));
function renderSuras() {
  const chosen = conf().suras[side], list = quran.suras.filter((s) => s.id !== '1' && GROUPS.find((g) => g[0] === group)[2](s)), playing = player?.current?.id === 'sura' ? heard.id : '';
  setHTML($('#suraGroups'), GROUPS.map(([id, name]) => `<button class="chip" type="button" data-group="${id}" aria-pressed="${id === group}">${tx(name)}</button>`).join(''));
  const row = (id, name, small, ar, play) => `<div class="voice"><label class="mx"><input type="radio" name="sura" id="s-${id}" value="${id}"${id === chosen ? ' checked' : ''}><i></i></label>
    <label class="voice-text sura-text" for="s-${id}"><span><b>${esc(name)}</b><small>${esc(small)}</small></span>${AR ? '' : `<i lang="ar">${ar}</i>`}</label>${play ? `<button class="icon-btn play${playing === id ? ' playing' : ''}" type="button" data-hear="${id}" aria-label="${esc(tx(playing === id ? '{name} stoppen' : '{name} anhören', { name }))}"><svg><use href="#${playing === id ? 'i-stop' : 'i-play'}"/></svg></button>` : ''}</div>`;
  setHTML($('#suras'), (group === 'short' ? row('mix', tx('Abwechselnd'), tx('Jedes Mal eine andere kurze Sure'), '', false) : '') + list.map((s) => row(s.id, nameOf(s), [AR ? '' : tx(s.de), length(s.sec), SAJDA[s.s] && tx('mit Niederwerfung')].filter(Boolean).join(AR ? '، ' : ', '), s.ar, true)).join(''));
}
// Hörprobe: Vers für Vers
const heard = { id: '', i: 0 };
async function hear(id) {
  if (player.current?.id === 'sura' && heard.id === id) { player.stop(); return; }
  player.unlock();
  Object.assign(heard, { id, i: 0 });
  playHeard();
}
async function playHeard() {
  try { if (!(await player.play('sura', { volume: app.S.volume })) && !player.playing) toast(tx('Gerade nicht erreichbar. Prüfe die Internetverbindung.')); } catch { toast(tx('Tippe noch einmal, um abzuspielen')); }
}
extra.sura = () => {
  const s = sura(heard.id), id = `${String(s.s).padStart(3, '0')}${String(s.a + heard.i).padStart(3, '0')}`;
  return [verseUrl(conf().reciter, id)];
};

// ---------------- Gebet läuft ----------------
let track = null, at = -1, figure = null, raf = 0, prayer = '', lock = null, held = false, doneTimer = 0;
const el = () => $('#prayer');
const cue = (i = at) => { const c = track.cues[i], step = track.steps[c.step]; return { ...c, step, index: c.step, item: step.items[c.item] }; };

/** Überschrift eines Schritts: Suren tragen ihren Namen, alles andere wird übersetzt */
const titleOf = (step) => (step.sura ? (AR ? step.ar : step.title) : tx(step.title));

let turn = 0; // jeder Beginn hat seine Nummer: was zu einem abgebrochenen gehört, wird verworfen
async function begin(silent = false) {
  if (app.praying) return;
  const mine = ++turn, c = conf(), p = prayerNow(dayTimes(Date.now())), athan = silent ? null : athanPart(), steps = stepsFor(p, chosenSuras(), !!athan);
  stopAll(); player.stop(); player.unlock(); // in der Berührung: danach darf der Ton von selbst beginnen
  app.praying = true; prayer = p; at = -1; track = null; held = false;
  $('#prayError').hidden = true;
  const box = el();
  box.hidden = false; box.dataset.state = 'load'; $('#prLoadBar').style.transform = 'scaleX(.03)';
  document.documentElement.classList.add('ov-open');
  setText($('#prName'), INFO[p].name); setText($('#prCount'), '');
  figure ||= new Figure($('#prFigure')); figure.go('stand', 0);
  box.focus({ preventScroll: true });
  wake();
  try {
    if (!silent) await prepare(steps, { reciter: c.reciter, athan, onProgress: (f) => { $('#prLoadBar').style.transform = `scaleX(${Math.max(0.03, f).toFixed(3)})`; } });
    if (!app.praying || turn !== mine) return; // inzwischen abgebrochen
    track = compose(steps, { athan, repeat: c.repeat, silent });
    drawn.key = ''; // „Abwechselnd“: nächstes Mal andere
    box.dataset.state = 'run';
    show(0);
    extra.pray = () => [track.url];
    await player.play('pray', { kind: 'pray', volume: app.S.volume });
    loop();
  } catch (e) {
    if (turn !== mine || !app.praying) return;
    if (e?.name === 'NotAllowedError') { held = true; controls(); return; } // Browser verlangt noch eine Berührung: ▶
    console.warn('Gebet', e);
    close();
    $('#prayError').hidden = false;
    $('#prayError').scrollIntoView({ block: 'nearest' });
  }
}

/** Stelle in der Aufnahme → Anzeige. Läuft bei sichtbarem Bildschirm mit jedem Bild, sonst mit „timeupdate“. */
function follow() {
  if (!track || el().dataset.state !== 'run') return;
  const t = player.time, c = track.cues;
  let i = Math.max(0, at);
  while (i < c.length - 1 && t >= c[i + 1].t) i++;
  while (i > 0 && t < c[i].t) i--;
  if (i !== at) show(i);
}
function loop() {
  cancelAnimationFrame(raf);
  const step = () => { if (!app.praying || !track) return; follow(); raf = requestAnimationFrame(step); };
  raf = requestAnimationFrame(step);
}

/** Beim Beten scrollt niemand: Passt ein Text nicht ganz auf den Bildschirm, wird die Schrift stufenweise kleiner. */
const SIZES = ['s', 'm', 'l', 'xl', 'xxl'];
function fit(box, size) {
  box.dataset.size = size;
  for (let k = SIZES.indexOf(size); k >= 0 && k < SIZES.length - 1 && box.scrollHeight > box.clientHeight; k++) box.dataset.size = SIZES[k + 1];
}

function show(i) {
  const jump = i !== at + 1, before = at >= 0 && !jump ? cue(at) : null;
  at = i;
  const { step, item, index } = cue();
  if (step.end) { closing(); return; }
  const R = PRAYER[prayer].rakat, long = (item.ar || '').replace(/[\u064b-\u0652\u0670]/g, '').length;
  figure.go(item.pose || step.pose, jump ? 450 : 900 + (item.move || 0.4) * 900);
  setText($('#prStep'), titleOf(step)); setText($('#prStepAr'), AR ? '' : step.ar);
  // arabisch: der Wortlaut selbst, dazu nur die Hinweise zur Bewegung
  const about = item.hint || (AR && item.ar ? '' : item.de);
  setText($('#prAr'), item.ar || ''); setText($('#prTr'), item.wait ? tx(item.tr) : AR ? '' : item.tr || ''); $('#prTr').toggleAttribute('data-own', !!item.wait); setText($('#prDe'), about ? tx(about, { name: INFO[prayer].name, r: R }) : '');
  const box = $('#prText'), fresh = !before || before.item.ar !== item.ar || before.index !== index;
  // Zählen: „2 von 3“ als Punkte, im Koran die Versnummer
  setHTML($('#prN'), item.of ? Array.from({ length: item.of }, (_, k) => `<i class="${k < item.n ? 'on' : ''}"></i>`).join('') : item.no ? tx('Vers {n}', { n: item.no }) : '');
  if (fresh) box.classList.remove('in');
  fit(box, !long ? 'text' : long > 150 ? 'xl' : long > 80 ? 'l' : long > 34 ? 'm' : 's');
  if (fresh) { void box.offsetWidth; box.classList.add('in'); }
  setText($('#prCount'), step.rakat ? tx('{n}. Rak’a von {of}', { n: step.rakat, of: R }) : tx('{r} Rak’a', { r: R }));
  setHTML($('#prRakat'), Array.from({ length: R }, (_, k) => `<svg class="${step.rakat === k + 1 ? 'now' : step.rakat > k + 1 ? 'done' : ''}"><use href="#i-arch" width="100%" height="100%"/></svg>`).join(''));
  const next = track.steps[index + 1];
  setText($('#prSoon'), next && !next.end ? tx('Danach: {title}', { title: titleOf(next) }) : '');
  controls(); media();
}
const paused = () => held || player.paused;
function controls() {
  const p = paused();
  $('#prPause use').setAttribute('href', p ? '#i-play' : '#i-pause');
  $('#prPause').setAttribute('aria-label', tx(p ? 'Weiter' : 'Pause'));
  el().classList.toggle('paused', p);
}
async function toggle(on = paused()) {
  if (!track || el().dataset.state !== 'run') return;
  if (!on) { player.pause(); return; }
  try {
    if (held || player.current?.kind !== 'pray') { held = false; await player.play('pray', { kind: 'pray', volume: app.S.volume }); loop(); }
    else await player.resume();
  } catch { held = true; }
  controls(); wake();
}
/** Schritt vor oder zurück (mitten im Schritt zuerst an seinen Anfang) */
function jump(dir) {
  if (!track || at < 0 || el().dataset.state !== 'run') return;
  const { index } = cue(), first = (n) => track.cues.find((c) => c.step === n);
  const start = first(index), to = dir > 0 ? first(index + 1) : player.time - start.t > 2.5 ? start : first(index - 1) || start;
  if (!to) { finished(); return; }
  player.seek(to.t + 0.02); follow();
}

// Sperrbildschirm, Kopfhörer, Uhr
function media(on = true) {
  const ms = navigator.mediaSession; if (!ms) return;
  try {
    const c = on && track && at >= 0 ? cue() : null;
    ms.metadata = c ? new MediaMetadata({ title: titleOf(c.step), artist: [INFO[prayer].name, c.step.rakat && tx('{n}. Rak’a', { n: c.step.rakat })].filter(Boolean).join(AR ? '، ' : ', '), artwork: [{ src: isRamadanDay(Date.now()) ? 'icons/icon-ramadan-192.png' : 'icons/icon-192.png', sizes: '192x192', type: 'image/png' }] }) : null;
    const act = { play: () => toggle(true), pause: () => toggle(false), previoustrack: () => jump(-1), nexttrack: () => jump(1), stop: () => toggle(false) };
    for (const [k, f] of Object.entries(act)) ms.setActionHandler(k, c ? f : null);
    ms.playbackState = c ? (paused() ? 'paused' : 'playing') : 'none';
  } catch { /* nicht unterstützt */ }
}
// Bildschirm bleibt an, solange gebetet wird
async function wake() {
  if (!app.praying || document.hidden || (lock && !lock.released)) return;
  try { lock = await navigator.wakeLock.request('screen'); } // ältere iPhones können das in installierten Web-Apps nicht
  catch { if (!wake.told && !plat.isComputer) { wake.told = true; toast(tx('Geht der Bildschirm aus, läuft der Ton weiter.'), 5000); } }
}

function ask() {
  if (el().dataset.state === 'done') { leave(); return; }
  if (el().dataset.state !== 'run') { close(); return; }
  const was = !paused();
  player.pause();
  openSheet($('#endSheet'));
  $('#endSheet').onclose = () => { if (app.praying && el().dataset.state === 'run' && was) toggle(true); };
}
function close() {
  const run = player.current?.kind === 'pray', url = track?.url;
  app.praying = false; track = null; at = -1; held = false;
  cancelAnimationFrame(raf); clearTimeout(doneTimer);
  if (run) player.stop();
  if (url) URL.revokeObjectURL(url);
  delete extra.pray;
  media(false);
  lock?.release?.().catch(() => {}); lock = null;
  el().hidden = true; document.documentElement.classList.remove('ov-open');
}

/** Nach dem Schlussgruß: ein Satz, auch gesprochen */
function closing() {
  el().dataset.state = 'done'; el().classList.remove('paused');
  figure.go('sitz', 1200);
  setText($('#prCount'), tx('Gebet beendet'));
  for (const s of $$('#prRakat svg')) s.setAttribute('class', 'done');
  media();
  clearTimeout(doneTimer); doneTimer = setTimeout(leave, 15000); // falls der Ton hängen bleibt (Anruf)
}
/** … dann ist Schluss, und es geht von selbst zurück zur Übersicht. */
function finished() {
  cancelAnimationFrame(raf);
  if (player.current?.kind === 'pray') player.stop();
  if (el().dataset.state !== 'done') closing();
  media(false);
  clearTimeout(doneTimer); doneTimer = setTimeout(leave, 4000);
}
function leave() { close(); location.hash = '#heute'; }

/** Für Prüfungen: Aufnahme und Stelle; mit Nummer dorthin springen */
export const inspect = (i) => { if (i !== undefined && track) { player.seek(track.cues[i].t + 0.02); follow(); } return track && { ...track, at }; };

export function bindPray() {
  $('#prayPick').addEventListener('change', (e) => { picked = e.target.value; renderPray(); });
  $('#suraDuo').addEventListener('click', (e) => {
    const b = e.target.closest('[data-rakat]'); if (!b) return;
    side = +b.dataset.rakat;
    const id = conf().suras[side];
    group = GROUPS.find((g) => id !== 'mix' && g[2](sura(id)) && (g[0] !== 'long' || !/\D/.test(id)))?.[0] || 'short';
    if (/\D/.test(id) && id !== 'mix') group = 'special';
    setText($('#suraTitle'), tx('Sure für die {n}. Rak’a', { n: side + 1 }));
    renderSuras(); openSheet($('#suraSheet'));
    $('#suras input:checked')?.closest('.voice').scrollIntoView({ block: 'center' });
  });
  bindSheet($('#suraSheet'), () => { if (player.current?.id === 'sura') player.stop(); });
  $('#suraGroups').onclick = (e) => { const g = e.target.closest('[data-group]'); if (g) { group = g.dataset.group; renderSuras(); $('#suras').scrollTop = 0; } };
  $('#suras').addEventListener('change', (e) => { const s = [...conf().suras]; s[side] = e.target.value; set({ suras: s }); closeSheet($('#suraSheet')); });
  $('#suras').addEventListener('click', (e) => { const b = e.target.closest('[data-hear]'); if (b) hear(b.dataset.hear); });
  $('#prayAthan').onchange = (e) => set({ athan: e.target.checked });
  $('#prayRepeat').onchange = (e) => set({ repeat: e.target.checked });
  $('#prayReciter').onchange = (e) => set({ reciter: e.target.value });
  $('#prayStart').onclick = () => begin();
  $('#praySilent').onclick = () => begin(true);

  $('#prPause').onclick = () => toggle();
  $('#prPrev').onclick = () => jump(-1);
  $('#prNext').onclick = () => jump(1);
  $('#prClose').onclick = ask;
  $('#prFinish').onclick = leave;
  bindSheet($('#endSheet'));
  $('#endYes').onclick = () => { close(); closeSheet($('#endSheet')); };
  document.addEventListener('keydown', (e) => {
    if (el().hidden || $('#endSheet').open) return;
    const keys = { Escape: () => (el().dataset.state === 'done' ? leave() : ask()), ' ': () => toggle(), ArrowRight: () => jump(1), ArrowLeft: () => jump(-1) };
    if (!keys[e.key] || (e.key === ' ' && e.target.closest?.('button'))) return;
    e.preventDefault(); keys[e.key]();
  });
  document.addEventListener('visibilitychange', () => { if (app.praying && !document.hidden) { wake(); follow(); } });
  player.el.addEventListener('timeupdate', () => { if (app.praying && document.hidden) follow(); });
  player.on((type, cur) => {
    if (cur?.id === 'sura') {
      if (type === 'ended' && $('#suraSheet').open && ++heard.i < sura(heard.id).verse.length) playHeard(); else if (type !== 'loading') renderSuras();
      return;
    }
    if (cur?.kind !== 'pray' || !app.praying) return;
    if (type === 'ended') finished(); else if (track) { controls(); media(); }
  });
}
