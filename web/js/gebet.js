// Ansicht „Beten“ und der Gebets-Bildschirm: Gebet und Suren wählen, dann Schritt für Schritt mit Stimme, Text und Haltung.
// Alles, was auf dem Bildschirm steht, folgt aus der Stelle in der fertigen Aufnahme (gebet-ton.js).
import { computeDay, zonedParts, qiblaBearing, PRAYERS } from './praytimes.js';
import { PRAYER, PRAYERS5, SAJDA, SPEED, buildPrayer, duePrayer, estimate, mixSuras } from './gebet-plan.js';
import { buildTrack, prefetch, keepReciter, verseUrl } from './gebet-ton.js';
import { Figure } from './figur.js';
import { windowFrame } from './fenster.js';
import { player, extra, sources, stopAll } from './athan.js';
import { renderQiblaCard } from './qibla.js';
import * as plat from './platform.js';
import { $, $$, app, INFO, esc, setHTML, setText, tz, fmtTime, isFriday, isRamadanDay, commit, toast, openSheet, closeSheet, bindSheet } from './state.js';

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
/** Das gewählte Gebet, sonst das gerade fällige (ohne Ort: Dhuhr) */
const prayerNow = (day) => picked || duePrayer(day ? day.current : 'sunrise');
const plan = () => ({ hear: conf().hear, pace: conf().pace });
const SAMPLE = '103'; // mittlere kurze Sure, zum Schätzen bei „Abwechselnd“
// „Abwechselnd“ wird vorher ausgelost, damit die Rezitation schon bereitliegt
let drawn = { key: '', suras: [] };
function chosenSuras() {
  const key = conf().suras.join();
  if (drawn.key !== key) drawn = { key, suras: mixSuras(quran.suras, conf().suras) };
  return drawn.suras;
}
function stepsFor(prayer, ids, athan) { return buildPrayer({ prayer, fatiha: sura('1'), suras: ids.map((id) => (typeof id === 'string' ? sura(id) : id)), athan }); }

export function renderPray() {
  if (!quran) { loadQuran().then(renderPray).catch(() => toast('Gerade nicht erreichbar')); return; }
  const now = Date.now(), day = dayTimes(now), p = prayerNow(day), c = conf(), P = PRAYER[p], ramadan = isRamadanDay(now);
  setHTML($('#prayPick'), PRAYERS5.map((k) => `<label class="win">${windowFrame(k, 'p', ramadan)}<input type="radio" name="pray" value="${k}"><span class="w-text"><span class="w-name">${INFO[k].name}</span><small>${PRAYER[k].rakat} Rak’a</small></span></label>`).join(''));
  for (const r of $$('input[name="pray"]')) { r.checked = r.value === p; r.parentElement.classList.toggle('on', r.checked); }
  const min = estimate(stepsFor(p, c.suras.map((id) => (id === 'mix' ? SAMPLE : id)), c.athan), plan());
  setText($('#prayInfo'), `${P.rakat} Rak’a, ${P.aloud === P.rakat ? 'laut' : P.aloud ? 'die ersten beiden laut' : 'leise gebetet'}. Dauert etwa ${min} Minuten.`);
  let hint = '';
  if (day && p !== day.current && !(p === 'isha' && !day.current)) hint = day.t[p] > now ? `${INFO[p].name} beginnt erst um ${fmtTime(day.t[p])}.` : `Die Zeit für ${INFO[p].name} ist vorbei – du holst es nach.`;
  else if (p === 'dhuhr' && day && isFriday(day.date)) hint = 'Freitag: In der Moschee ersetzt das Freitagsgebet das Dhuhr. Allein betest du vier Rak’a.';
  $('#prayHint').hidden = !hint; setText($('#prayHint'), hint);
  setHTML($('#rakatList'), Array.from({ length: P.rakat }, (_, i) => {
    const s = i < 2 ? (c.suras[i] === 'mix' ? { name: 'Abwechselnd', de: 'jedes Mal eine andere kurze Sure', ar: '' } : sura(c.suras[i])) : null;
    return `<li><b>${i + 1}</b><span class="rk-text"><span>al-Fatiha</span>${s ? `<button class="rk-sura" type="button" data-rakat="${i}" aria-haspopup="dialog" aria-label="${i + 1}. Rak’a: ${esc(s.name)}, ${esc(s.de)}. Andere Sure wählen"><span><b>${esc(s.name)}</b><small>${esc(s.de)}</small></span><i lang="ar">${s.ar}</i><svg><use href="#i-chev-r"/></svg></button>` : ''}</span></li>`;
  }).join(''));
  const [a, b] = c.suras.map((id) => (id === 'mix' ? null : sura(id)));
  $('#orderHint').hidden = !(a && b && (a.s > b.s || (a.s === b.s && a.a > b.a)));
  setText($('#prayStart span'), `${INFO[p].name} beginnen`);
  $('#prayAthan').checked = c.athan;
  setHTML($('#prayReciter'), quran.reciters.map((r) => `<option value="${r.id}">${esc(r.name)}</option>`).join(''));
  $('#prayReciter').value = c.reciter; $('#prayHear').value = c.hear; $('#prayPace').value = c.pace;
  $('#prayError').hidden = true;
  renderQiblaCard(now);
  warm();
}
// Was gleich gebraucht wird, schon im Hintergrund holen
let warmTimer = 0, warmed = '';
function warm() {
  const c = conf(), suras = chosenSuras(), key = [c.reciter, c.hear, ...suras.map((s) => s.id)].join();
  clearTimeout(warmTimer);
  if (key === warmed) return;
  warmTimer = setTimeout(() => {
    warmed = key;
    prefetch(stepsFor('fajr', suras, false), c);
  }, 1500);
}

// ---------------- Sure wählen ----------------
const GROUPS = [['short', 'Kurz', (s) => s.s >= 93], ['long', 'Länger', (s) => s.s >= 78 && s.s < 93], ['special', 'Besondere Verse', (s) => /\D/.test(s.id)]];
let side = 0, group = 'short';
const length = (sec) => (sec < 58 ? `${Math.round(sec / 5) * 5} s` : `${(Math.round(sec / 30) / 2).toLocaleString('de-DE')} min`);
function renderSuras() {
  const chosen = conf().suras[side], list = quran.suras.filter((s) => s.id !== '1' && GROUPS.find((g) => g[0] === group)[2](s)), playing = player?.current?.id === 'sura' ? heard.id : '';
  setHTML($('#suraGroups'), GROUPS.map(([id, name]) => `<button class="chip" type="button" data-group="${id}" aria-pressed="${id === group}">${name}</button>`).join(''));
  const row = (id, name, small, ar, play) => `<div class="voice"><label class="mx"><input type="radio" name="sura" id="s-${id}" value="${id}"${id === chosen ? ' checked' : ''}><i></i></label>
    <label class="voice-text sura-text" for="s-${id}"><span><b>${esc(name)}</b><small>${esc(small)}</small></span><i lang="ar">${ar}</i></label>${play ? `<button class="icon-btn play${playing === id ? ' playing' : ''}" type="button" data-hear="${id}" aria-label="${esc(name)} ${playing === id ? 'stoppen' : 'anhören'}"><svg><use href="#${playing === id ? 'i-stop' : 'i-play'}"/></svg></button>` : ''}</div>`;
  setHTML($('#suras'), (group === 'short' ? row('mix', 'Abwechselnd', 'Jedes Mal eine andere kurze Sure', '', false) : '') + list.map((s) => row(s.id, s.name, `${s.de}, ${length(s.sec)}${SAJDA[s.s] ? ', mit Niederwerfung' : ''}`, s.ar, true)).join(''));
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
  try { if (!(await player.play('sura', { volume: app.S.volume })) && !player.playing) toast('Gerade nicht erreichbar. Prüfe die Internetverbindung.'); } catch { toast('Tippe noch einmal, um abzuspielen'); }
}
extra.sura = () => {
  const s = sura(heard.id), id = `${String(s.s).padStart(3, '0')}${String(s.a + heard.i).padStart(3, '0')}`;
  return [verseUrl(conf().reciter, id)];
};

// ---------------- Gebet läuft ----------------
let track = null, at = -1, figure = null, raf = 0, prayer = '', url = '', lock = null, held = false;
const el = () => $('#prayer');
const cue = (i = at) => { const c = track.cues[i], step = track.steps[c.step]; return { ...c, step, index: c.step, item: step.items[c.item] }; };

let turn = 0; // jeder Beginn hat seine Nummer: was zu einem abgebrochenen gehört, wird verworfen
async function begin(silent = false) {
  if (app.praying) return;
  const mine = ++turn;
  const c = conf(), p = prayerNow(dayTimes(Date.now())), suras = chosenSuras();
  stopAll(); player.stop(); player.unlock(); // in der Berührung: danach darf der Ton von selbst beginnen
  app.praying = true; prayer = p; at = -1; track = null; held = false;
  $('#prayError').hidden = true;
  el().hidden = false; document.documentElement.classList.add('ov-open');
  el().dataset.state = 'load'; $('#prLoad').hidden = false; $('#prDone').hidden = true; $('#prLoadBar').style.transform = 'scaleX(.03)';
  setText($('#prName'), INFO[p].name); setText($('#prCount'), '');
  figure ||= new Figure($('#prFigure')); figure.go('stand', 0);
  el().focus({ preventScroll: true });
  wake();
  try {
    let athan = null;
    if (c.athan && !silent) {
      const v = app.voices.find((x) => x.id === app.S.voice) || app.voices.find((x) => x.id === 'makkah_mulla');
      if (v?.clip?.[2]) athan = { urls: (await sources(v.id)).filter((u) => !/^https:/.test(u)), from: Math.max(0, v.clip[0] - 0.15), to: v.clip[2] };
    }
    const made = await buildTrack(stepsFor(p, suras, !!athan), { ...c, athan, silent, onProgress: (f) => { $('#prLoadBar').style.transform = `scaleX(${Math.max(0.03, f).toFixed(3)})`; } });
    if (!app.praying || turn !== mine) { URL.revokeObjectURL(made.url); return; } // inzwischen abgebrochen
    track = made; url = made.url; drawn.key = ''; // nächstes Mal andere
    el().dataset.state = 'run'; $('#prLoad').hidden = true;
    show(0);
    extra.pray = () => [url];
    await player.play('pray', { kind: 'pray', volume: app.S.volume, rate: SPEED[c.pace] });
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
  if (!track) return;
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

function show(i) {
  const jump = i !== at + 1, before = at >= 0 && !jump ? cue(at) : null;
  at = i;
  const { step, item, index } = cue(), R = PRAYER[prayer].rakat, long = (item.ar || '').replace(/[\u064b-\u0652\u0670]/g, '').length;
  figure.go(item.pose || step.pose, jump ? 450 : Math.min(2300, 700 + (item.move || 1) * 480));
  setText($('#prStep'), step.title); setText($('#prStepAr'), step.ar);
  setText($('#prAr'), item.ar || ''); setText($('#prTr'), item.tr || ''); setText($('#prDe'), item.hint || item.de || '');
  const box = $('#prText');
  box.dataset.size = !long ? 'text' : long > 150 ? 'xl' : long > 80 ? 'l' : long > 34 ? 'm' : 's';
  // Zählen: „2 von 3“ als Punkte, im Koran die Versnummer
  setHTML($('#prN'), item.of ? Array.from({ length: item.of }, (_, k) => `<i class="${k < item.n ? 'on' : ''}"></i>`).join('') : item.no ? `Vers ${item.no}` : '');
  if (!before || before.item.ar !== item.ar || before.index !== index) { box.classList.remove('in'); void box.offsetWidth; box.classList.add('in'); }
  setText($('#prCount'), step.rakat ? `${step.rakat}. Rak’a von ${R}` : index === track.steps.length - 1 ? 'Nach dem Gebet' : 'Gleich beginnt das Gebet');
  setHTML($('#prRakat'), Array.from({ length: R }, (_, k) => `<svg class="${step.rakat === k + 1 ? 'now' : step.rakat > k + 1 || index === track.steps.length - 1 ? 'done' : ''}"><use href="#i-arch" width="100%" height="100%"/></svg>`).join(''));
  const next = track.steps[index + 1];
  setText($('#prSoon'), next ? `Danach: ${next.title}` : '');
  controls(); media();
}
const paused = () => held || player.paused;
function controls() {
  const p = paused();
  $('#prPause use').setAttribute('href', p ? '#i-play' : '#i-pause');
  $('#prPause').setAttribute('aria-label', p ? 'Weiter' : 'Pause');
  el().classList.toggle('paused', p);
}
async function toggle(on = paused()) {
  if (!track) return;
  if (!on) { player.pause(); return; }
  try {
    if (held || player.current?.kind !== 'pray') { held = false; await player.play('pray', { kind: 'pray', volume: app.S.volume, rate: SPEED[conf().pace] }); loop(); }
    else await player.resume();
  } catch { held = true; }
  controls(); wake();
}
/** Schritt vor oder zurück (mitten im Schritt zuerst an seinen Anfang) */
function jump(dir) {
  if (!track || at < 0) return;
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
    ms.metadata = c ? new MediaMetadata({ title: c.step.title, artist: `${INFO[prayer].name}${c.step.rakat ? `, ${c.step.rakat}. Rak’a` : ''}`, artwork: [{ src: isRamadanDay(Date.now()) ? 'icons/icon-ramadan-192.png' : 'icons/icon-192.png', sizes: '192x192', type: 'image/png' }] }) : null;
    const act = { play: () => toggle(true), pause: () => toggle(false), previoustrack: () => jump(-1), nexttrack: () => jump(1), stop: () => toggle(false) };
    for (const [k, f] of Object.entries(act)) ms.setActionHandler(k, c ? f : null);
    ms.playbackState = c ? (paused() ? 'paused' : 'playing') : 'none';
  } catch { /* nicht unterstützt */ }
}
// Bildschirm bleibt an, solange gebetet wird
async function wake() {
  if (!app.praying || document.hidden || (lock && !lock.released)) return;
  try { lock = await navigator.wakeLock.request('screen'); } // ältere iPhones können das in installierten Web-Apps nicht
  catch { if (!wake.told && !plat.isComputer) { wake.told = true; toast('Geht der Bildschirm aus, läuft der Ton weiter.', 5000); } }
}

function ask() {
  if (el().dataset.state !== 'run') { close(); return; }
  const was = !paused();
  player.pause();
  openSheet($('#endSheet'));
  $('#endSheet').onclose = () => { if (app.praying && el().dataset.state === 'run' && was) toggle(true); };
}
function close() {
  const run = player.current?.kind === 'pray';
  app.praying = false; track = null; at = -1; held = false;
  cancelAnimationFrame(raf);
  if (run) player.stop();
  if (url) { URL.revokeObjectURL(url); url = ''; }
  delete extra.pray;
  media(false);
  lock?.release?.().catch(() => {}); lock = null;
  el().hidden = true; document.documentElement.classList.remove('ov-open');
}

// ---------------- Danach: 33 × 3 und der Abschluss ----------------
const DHIKR = [
  [33, 'سُبْحَانَ اللَّهِ', 'Subhana llah', 'Gepriesen sei Allah.'],
  [33, 'الْحَمْدُ لِلَّهِ', 'Al-hamdu li-llah', 'Alles Lob gebührt Allah.'],
  [33, 'اللَّهُ أَكْبَرُ', 'Allahu akbar', 'Allah ist am größten.'],
  [1, 'لَا إِلَهَ إِلَّا اللَّهُ وَحْدَهُ لَا شَرِيكَ لَهُ، لَهُ الْمُلْكُ وَلَهُ الْحَمْدُ، وَهُوَ عَلَى كُلِّ شَيْءٍ قَدِيرٌ', 'La ilaha illa llahu wahdahu la sharika lah, lahu l-mulku wa lahu l-hamd, wa huwa ’ala kulli shay’in qadir', 'Es gibt keinen Gott außer Allah, dem Einen, ohne Teilhaber. Ihm gehört die Herrschaft, Ihm gebührt das Lob, und Er hat Macht über alles.'],
];
const count = { set: 0, n: 0 };
function finished() {
  cancelAnimationFrame(raf);
  if (player.current?.kind === 'pray') player.stop();
  media(false);
  el().dataset.state = 'done'; el().classList.remove('paused'); $('#prDone').hidden = false;
  setText($('#prCount'), 'Gebet beendet');
  Object.assign(count, { set: 0, n: 0 });
  renderCount();
}
function renderCount() {
  const over = count.set >= DHIKR.length, [of, ar, tr, de] = DHIKR[Math.min(count.set, DHIKR.length - 1)];
  $('#tasbih').classList.toggle('long', of === 1);
  setText($('#tbAr'), ar); setText($('#tbTr'), tr); setText($('#tbDe'), de);
  setText($('#tbCount'), of === 1 ? '' : `${over ? of : count.n}`);
  $('#tasbih').disabled = over;
  $('#tbFill').setAttribute('stroke-dasharray', `${((over ? 1 : count.n / of) * 100).toFixed(1)} 100`);
}
function tap() {
  if (count.set >= DHIKR.length) return;
  navigator.vibrate?.(12);
  if (++count.n >= DHIKR[count.set][0]) { count.set++; count.n = 0; navigator.vibrate?.([40, 60, 40]); }
  renderCount();
}

/** Für Prüfungen: Aufnahme und Stelle; mit Nummer dorthin springen */
export const inspect = (i) => { if (i !== undefined && track) { player.seek(track.cues[i].t + 0.02); follow(); } return track && { ...track, at }; };

export function bindPray() {
  $('#prayPick').addEventListener('change', (e) => { picked = e.target.value; renderPray(); });
  $('#rakatList').addEventListener('click', (e) => {
    const b = e.target.closest('[data-rakat]'); if (!b) return;
    side = +b.dataset.rakat;
    const id = conf().suras[side];
    group = GROUPS.find((g) => id !== 'mix' && g[2](sura(id)) && (g[0] !== 'long' || !/\D/.test(id)))?.[0] || 'short';
    if (/\D/.test(id) && id !== 'mix') group = 'special';
    setText($('#suraTitle'), `Sure für die ${side + 1}. Rak’a`);
    renderSuras(); openSheet($('#suraSheet'));
    $('#suras input:checked')?.closest('.voice').scrollIntoView({ block: 'center' });
  });
  bindSheet($('#suraSheet'), () => { if (player.current?.id === 'sura') player.stop(); });
  $('#suraGroups').onclick = (e) => { const g = e.target.closest('[data-group]'); if (g) { group = g.dataset.group; renderSuras(); $('#suras').scrollTop = 0; } };
  $('#suras').addEventListener('change', (e) => { const s = [...conf().suras]; s[side] = e.target.value; set({ suras: s }); closeSheet($('#suraSheet')); });
  $('#suras').addEventListener('click', (e) => { const b = e.target.closest('[data-hear]'); if (b) hear(b.dataset.hear); });
  $('#prayAthan').onchange = (e) => set({ athan: e.target.checked });
  $('#prayHear').onchange = (e) => set({ hear: e.target.value });
  $('#prayPace').onchange = (e) => set({ pace: e.target.value });
  $('#prayReciter').onchange = (e) => { set({ reciter: e.target.value }); keepReciter(e.target.value); };
  $('#prayStart').onclick = () => begin();
  $('#praySilent').onclick = () => begin(true);

  $('#prPause').onclick = () => toggle();
  $('#prPrev').onclick = () => jump(-1);
  $('#prNext').onclick = () => jump(1);
  $('#prClose').onclick = ask;
  $('#prFinish').onclick = close;
  $('#tasbih').onclick = tap;
  bindSheet($('#endSheet'));
  $('#endYes').onclick = () => { close(); closeSheet($('#endSheet')); };
  document.addEventListener('keydown', (e) => {
    if (el().hidden || $('#endSheet').open) return;
    const keys = { Escape: () => (el().dataset.state === 'done' ? close() : ask()), ' ': () => toggle(), ArrowRight: () => jump(1), ArrowLeft: () => jump(-1) };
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
