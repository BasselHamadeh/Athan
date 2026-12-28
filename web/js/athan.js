// Athan zur Gebetszeit, solange die App offen ist: Planer, Athan-Bildschirm, Dua am Ende, Leiste „läuft weiter“.
// In der Windows-App spielt das Programm selbst – hier wird nur angezeigt, was gerade läuft.
import { upcomingEvents, zonedParts } from './praytimes.js';
import { hijriParts } from './hijri.js';
import { Player, duaUrl, storedFile, storedUrl, storeAudio, pruneAudio, loadCustom } from './audio.js';
import * as plat from './platform.js';
import { $, app, t as tx, COMMA, INFO, tz, fmtTime, hijriAdj, isRamadanDay, dayStr, voiceById, voiceFor, setText, toast } from './state.js';

const MIN = 60000;
const TAP_MAX = 20 * MIN;    // so lange nach der Gebetszeit öffnet eine Mitteilung noch den Athan, danach nur die Übersicht
const WAIT_MAX = 10 * MIN;   // so lange wartet „Athan abspielen“ ab dem Öffnen, dann räumt sich der Bildschirm selbst weg

export let player = null;

// ---------------- Was läuft gerade? ----------------
// phase: null | 'athan' | 'dua' | 'ready' (Browser verlangt eine Berührung) | 'bark' (Bark spielt den Ton)
let now = { phase: null };
let shown = false; // Athan-Bildschirm sichtbar
const set = (change) => { now = { ...now, ...change }; render(); };

export const busy = () => !!now.phase || !!player?.playing || app.praying;

// ---------------- Ton ----------------
/** Weitere Klänge: Kennung → Funktion, die die Adressen liefert (Gebet, Hörprobe einer Sure) */
export const extra = {};
const localCustom = { url: null };
export function forgetCustom() { localCustom.url = null; }
/** Adressen des Athans dieser Stimme (gespeichert, eigener Server, Quelle) */
export async function sources(id) {
  if (extra[id]) return extra[id]();
  if (id === 'dua') return [await duaUrl()];
  if (plat.isDesktop) return [plat.desktopAudioUrl(id)];
  if (id === 'custom') {
    if (!localCustom.url) { const f = await loadCustom(); if (f) localCustom.url = URL.createObjectURL(f); }
    return localCustom.url ? [localCustom.url] : [];
  }
  const v = app.voices.find((x) => x.id === id); if (!v) return [];
  const path = `audio/${encodeURIComponent(id)}`;
  const stored = await storedUrl(path);
  if (stored) return [stored, ...v.src];
  const info = await plat.detectServer();
  return [...(info?.audio ? [path] : []), ...v.src];
}
/** Aufnahme eines Athans als Daten (für den Anfang des Gebets): vom Gerät, sonst vom Server */
export async function athanData(id) {
  const path = `audio/${encodeURIComponent(id)}`, r = plat.isDesktop ? await fetch(plat.desktopAudioUrl(id)) : await storedFile(path) || await fetch(path);
  if (!r.ok) throw new Error(`${id}: ${r.status}`);
  return r.arrayBuffer();
}
export function initPlayer() {
  player = new Player(sources, (id) => {
    // Stille am Anfang einer Aufnahme überspringen (Beginn der Stimme aus muezzins.json, erst ab 1,5 s)
    const c = app.voices.find((x) => x.id === id)?.clip;
    return c && c[0] >= 1.5 ? c[0] - 0.15 : 0;
  });
  player.on(onPlayer);
  return player;
}

/** Gewählte Aufnahmen auf dem Gerät speichern: der Athan startet dann sofort und auch ohne Internet. */
export async function keepVoices() {
  if (plat.isDesktop || !app.S.location || navigator.connection?.saveData) return;
  const info = await plat.detectServer();
  if (!info?.audio) return;
  const ids = new Set([voiceFor('dhuhr'), voiceFor('fajr', Date.now(), { ramadan: false })]);
  if (app.S.ramadanFajr !== 'off' && isRamadanDay(Date.now() + 14 * 86400000)) ids.add(app.S.ramadanFajr); // rechtzeitig vor Ramadan
  if (isRamadanDay(Date.now())) ids.add(voiceFor('fajr'));
  const paths = [...ids].filter((id) => app.voices.some((v) => v.id === id)).map((id) => `audio/${id}`);
  for (const p of paths) await storeAudio(p);
  await pruneAudio(paths);
}

// „1 Vers“ / „2 Verse“: bis zur passenden Atempause (aus muezzins.json), eigene Aufnahme 30 bzw. 60 s, Gong immer ganz
export function athanLimit(id) {
  const len = app.S.athanLength;
  if (!['short', 'medium'].includes(len) || id === 'chime') return 0;
  const clip = app.voices.find((x) => x.id === id)?.clip;
  if (len === 'medium') return clip?.[2] || (clip ? Math.min(60, clip[1] * 2) : 60);
  return clip ? clip[1] : 30;
}
// Folgt auf diese Aufnahme noch die Dua? Nicht nach dem Gong und nicht, wenn sie schon in der Aufnahme steckt
const duaFollows = (id) => app.S.duaAfterAthan && id !== 'chime' && !(voiceById(id)?.dua && !athanLimit(id));

async function playAthan() {
  const { prayer, at } = now, voice = voiceFor(prayer, at);
  set({ phase: 'athan', voice });
  if (duaFollows(voice)) duaUrl().catch(() => {}); // schon bereitlegen: bei gesperrtem Handy zählt am Ende jede Sekunde
  try {
    if (!(await player.play(voice, { volume: app.S.volume, kind: 'athan', limit: athanLimit(voice) })) && now.phase === 'athan' && now.at === at && !player.playing) finish();
  } catch { if (now.at === at) set({ phase: 'ready' }); }
}
async function playDua() {
  set({ phase: 'dua' });
  const { at } = now;
  try { if (!(await player.play('dua', { volume: app.S.volume, kind: 'dua' })) && now.phase === 'dua' && now.at === at && !player.playing) finish(); }
  catch { if (now.at === at) finish(); }
}
function onPlayer(type, cur) {
  if (cur?.kind === 'pray') return; // darum kümmert sich gebet.js
  if (type === 'playing' && cur.kind !== 'preview') { mediaInfo(true); render(); return; }
  // eine Hörprobe in den Einstellungen löst den laufenden Athan ab
  if (type === 'loading' && cur.kind === 'preview' && ['athan', 'dua'].includes(now.phase)) { if (now.remote) stopRemote(); finish(); return; }
  if (cur?.kind === 'athan' && type === 'ended' && now.phase === 'athan') {
    if (duaFollows(cur.id)) playDua(); else finish();
  } else if (cur?.kind === 'dua' && ['ended', 'stopped', 'failed'].includes(type) && now.phase === 'dua') finish();
  else if (cur?.kind === 'athan' && ['stopped', 'failed'].includes(type) && now.phase === 'athan' && !player.playing) finish();
}

// Sperrbildschirm und Kopfhörer: Titel anzeigen, Pause = stoppen
function mediaInfo(on) {
  const ms = navigator.mediaSession; if (!ms) return;
  try {
    ms.metadata = on ? new MediaMetadata({
      title: now.phase === 'dua' ? tx('Dua nach dem Athan') : `${tx('Athan')} – ${INFO[now.prayer]?.name || ''}`, artist: voiceById(now.voice)?.name || 'Athan',
      artwork: [{ src: isRamadanDay(Date.now()) ? 'icons/icon-ramadan-192.png' : 'icons/icon-192.png', sizes: '192x192', type: 'image/png' }],
    }) : null;
    for (const a of ['pause', 'stop']) ms.setActionHandler(a, on ? stopAll : null);
    ms.playbackState = on ? 'playing' : 'none';
  } catch { /* nicht unterstützt */ }
}

// ---------------- Starten und beenden ----------------
let doneAt = 0;    // Gebetszeit des Athans, der zuletzt hier gelaufen ist
let stoppedAt = 0; // Windows: vom Nutzer gestoppt – bis das Programm es bestätigt, nicht wieder anzeigen
function stopRemote() {
  stoppedAt = now.at;
  plat.api('/api/stop', { method: 'POST' }).catch(() => toast(tx('Stoppen hat nicht geklappt')));
}
function open(e, phase) {
  now = { phase, prayer: e.prayer, at: e.at, opened: Date.now(), test: !!e.test, voice: voiceFor(e.prayer, e.at), remote: false };
  shown = true;
  for (const d of document.querySelectorAll('dialog[open]')) d.close(); // offene Auswahl läge sonst darüber
  render();
  $('#athanOverlay').scrollTop = 0;
}
function finish() {
  const was = now;
  if (was.phase === 'athan' || was.phase === 'dua') doneAt = was.at;
  now = { phase: null }; shown = false;
  mediaInfo(false);
  if (was.client) { stoppedAt = was.at; plat.api('/api/stop', { method: 'POST' }).catch(() => {}); }
  render();
}
/** Alles stoppen (Athan, Dua, Hörprobe). */
export function stopAll() {
  if (now.remote) stopRemote();
  finish();
  player.stop();
}
/** Zurück zur Übersicht – was läuft, läuft weiter und lässt sich unten in der Leiste stoppen. */
function toOverview() {
  if (!['athan', 'dua'].includes(now.phase)) finish();
  shown = false;
  if (location.hash !== '#heute') location.hash = '#heute';
  render();
}

/** Test: genau das, was zur Gebetszeit passiert – mit Athan-Bildschirm und Dua. */
export function testAthan() {
  if (plat.isDesktop) { plat.api('/api/test-athan', { method: 'POST' }).then(pollDesktop).catch(() => toast(tx('Test fehlgeschlagen'))); return; }
  player.unlock();
  const e = upcomingEvents(app.S.location || { lat: 21.42, lon: 39.83, tz: 'Asia/Riyadh' }, app.S.calc, Date.now(), 2).find((x) => x.prayer !== 'sunrise');
  open({ prayer: e?.prayer || 'maghrib', at: Date.now(), test: true }, 'athan');
  playAthan();
}

// ---------------- Planer: Gebetszeit bei offener App ----------------
// „schon erledigt“ pro Gebet und Tag, auch über einen Neustart der App hinweg
const KEY = 'athan.fired';
const readFired = () => { try { const o = JSON.parse(localStorage.getItem(KEY) || '{}'); return o && typeof o === 'object' && !Array.isArray(o) ? o : {}; } catch { return {}; } };
let fired = readFired();
const keyOf = (prayer, at) => `${prayer}:${dayStr(zonedParts(at, tz()))}`;
function claim(key) {
  if (fired[key]) return false;
  const old = Date.now() - 2 * 86400000;
  fired = Object.fromEntries(Object.entries({ ...fired, [key]: Date.now() }).filter(([, t]) => t > old));
  try { localStorage.setItem(KEY, JSON.stringify(fired)); } catch { /* privater Modus */ }
  return true;
}

// Eigene Mitteilungen der App nur, wo kein Server zustellt: nie auf iPhone/iPad (dort kommen sie per Push oder Bark,
// eine zweite aus der App wäre doppelt), nie in der Windows-App, sonst nur ohne Push-Abo.
const mayNotify = () => !plat.isDesktop && !plat.isIOS && !plat.pushOn();
// iPhone mit Bark: Bark spielt den Athan schon als Mitteilungston – die App legt nicht noch einen darüber
const barkRings = () => !!app.S.bark.key && plat.pushOn() && plat.lastSync()?.bark !== false;

function titleOf(e) {
  const L = INFO[e.prayer], ramadan = isRamadanDay(e.at);
  return tx(e.prayer === 'sunrise' ? 'Sonnenaufgang ({ar})' : ramadan && e.prayer === 'maghrib' ? 'Iftar: Zeit für {name} ({ar})' : ramadan && e.prayer === 'fajr' ? 'Suhoor endet: Zeit für {name} ({ar})' : 'Zeit für {name} ({ar})', L);
}

let plan = { minute: 0, events: [] };
export function resetPlan() { plan = { minute: 0, events: [] }; }
/** Jede Sekunde: ist gerade ein Gebet oder eine Erinnerung fällig? Und: steht noch ein alter Athan-Bildschirm offen? */
export function checkSchedule(t) {
  if (['ready', 'bark'].includes(now.phase) && t - now.opened > WAIT_MAX) finish();
  if (plat.isDesktop || !app.S.location) return;
  const minute = Math.floor(t / MIN);
  if (plan.minute !== minute) plan = { minute, events: upcomingEvents(app.S.location, app.S.calc, t - 3 * MIN, 1) };
  for (const e of plan.events) {
    const mode = app.S.modes[e.prayer];
    if (mode === 'off') continue;
    if (e.at <= t && t - e.at < 90000 && claim(keyOf(e.prayer, e.at))) {
      if (mayNotify()) plat.showNotification(titleOf(e), { body: `${fmtTime(e.at)} · ${app.S.location.name}`, tag: `athan-${dayStr(e.date)}-${e.prayer}` });
      if (mode === 'athan' && e.prayer !== 'sunrise') begin(e);
    }
    const pre = e.at - app.S.pre * MIN;
    if (app.S.pre > 0 && mayNotify() && pre <= t && t - pre < 90000 && claim(`pre:${keyOf(e.prayer, e.at)}`)) {
      plat.showNotification(tx('{name} in {n} Minuten', { name: INFO[e.prayer].name, n: app.S.pre }), { body: tx('Um {time} · {place}', { time: fmtTime(e.at), place: app.S.location.name }), tag: `pre-${dayStr(e.date)}-${e.prayer}` });
    }
  }
}
function begin(e) {
  if (app.praying) return; // nicht ins Gebet hinein
  if (barkRings()) { player.stop(); open(e, 'bark'); return; }
  open(e, 'athan');
  playAthan();
}

/** Nachricht vom Service Worker: Mitteilung ist da (tap: sie wurde angetippt). */
export function onPush({ prayer, at, test = false, tap = false }) {
  at = +at;
  if (!INFO[prayer] || !at || !app.S.location) return;
  if (app.praying) { claim(keyOf(prayer, at)); return; } // nicht ins Gebet hinein
  const age = Date.now() - at;
  if (now.phase && now.prayer === prayer && now.at === at) { if (tap) { shown = true; render(); } return; }
  if (!tap) {
    // kam an, während die App offen ist – war sie eingefroren, ist die Nachricht alt und wird übergangen
    if (age > 90000 || prayer === 'sunrise' || (!test && app.S.modes[prayer] !== 'athan')) return;
    if (test || claim(keyOf(prayer, at))) begin({ prayer, at, test });
    return;
  }
  if (location.hash !== '#heute') location.hash = '#heute';
  const heard = !test && doneAt === at; // lief schon in der offenen App
  claim(keyOf(prayer, at));
  if (age > TAP_MAX || prayer === 'sunrise' || heard || (!test && app.S.modes[prayer] !== 'athan')) return;
  open({ prayer, at, test }, 'athan');
  playAthan(); // darf der Browser noch nicht von selbst spielen, erscheint „Athan abspielen“
}

// ---------------- Windows-App ----------------
let seenAt = 0;
export async function pollDesktop() {
  let st;
  try { st = await plat.api('/api/status'); } catch { return; } // App wird gerade beendet
  const p = st.playing, was = app.desktop.playing;
  app.desktop = { ...app.desktop, ...st };
  if (p && p.at === stoppedAt) return;
  if (p && app.praying) { stoppedAt = p.at; plat.api('/api/stop', { method: 'POST' }).catch(() => {}); return; } // nicht ins Gebet hinein
  if (p?.client) {
    // Ersatzweg: Windows konnte nicht abspielen → dieses Fenster spielt Athan und Dua
    if (now.at !== p.at) { open({ prayer: p.prayer, at: p.at }, 'athan'); now.client = true; playAthan(); }
    return;
  }
  if (p) {
    const fresh = seenAt !== p.at;
    seenAt = p.at;
    if (fresh) { player.stop(); shown = true; }
    const next = { phase: p.kind === 'dua' ? 'dua' : 'athan', prayer: p.prayer, at: p.at, voice: p.voice, remote: true, since: p.since || p.at, length: p.length || 0 };
    if (fresh || next.phase !== now.phase || !now.remote) { now = next; render(); if (fresh) $('#athanOverlay').scrollTop = 0; } else now = next;
  } else if (was && now.remote) finish();
}

// ---------------- Anzeige ----------------
const ACTION = {
  athan: ['i-stop', tx('Stoppen')], dua: ['i-stop', tx('Stoppen')], ready: ['i-play', tx('Athan abspielen')], bark: ['i-play', tx('Ganzen Athan abspielen')],
};
function render() {
  const ov = $('#athanOverlay'), mini = $('#athanMini'), was = !ov.hidden;
  const p = now.phase;
  ov.hidden = !(p && shown);
  mini.hidden = !(p && !shown);
  document.documentElement.classList.toggle('ov-open', !ov.hidden);
  clearInterval(progressTimer);
  if (!p) return;
  if (shown && (p === 'athan' || p === 'dua')) progressTimer = setInterval(renderProgress, 250); // nur solange etwas läuft
  const L = INFO[now.prayer], v = voiceById(now.voice);
  ov.dataset.phase = p;
  setText($('#ovLabel'), tx(p === 'dua' ? 'Dua nach dem Athan' : now.test ? 'Test – so klingt es zur Gebetszeit' : 'Es ist Zeit für'));
  setText($('#ovName'), L.name);
  setText($('#ovAr'), L.ar);
  setText($('#ovVoice'), p === 'bark' ? tx('Dein iPhone spielt den Athan gerade über Bark.') : v ? [v.name, v.place].filter(Boolean).join(COMMA) : '');
  // Ramadan: welcher Tag, Beginn bzw. Ende des Fastens – und zum Iftar das Bittgebet beim Fastenbrechen
  const h = app.S.location ? hijriParts(now.at, tz(), hijriAdj()) : null, ram = h?.m === 9;
  $('#ovRamadan').hidden = !ram;
  if (ram) setText($('#ovRamadan'), tx(now.prayer === 'fajr' ? 'Ramadan, Tag {n} – das Fasten beginnt' : now.prayer === 'maghrib' ? 'Ramadan, Tag {n} – Zeit für das Iftar' : 'Ramadan, Tag {n}', { n: h.d }));
  // Bittgebete: zum Iftar das beim Fastenbrechen; das nach dem Athan groß, sobald es läuft – sonst nur, wenn es nicht noch folgt
  const iftar = ram && now.prayer === 'maghrib' && p !== 'dua', dua = p === 'dua' || (!iftar && !duaFollows(now.voice));
  $('#ovIftar').hidden = !iftar;
  $('#ovDua').hidden = !dua;
  ov.classList.toggle('with-text', iftar || dua);
  const [icon, text] = ACTION[p];
  $('#ovMain use').setAttribute('href', `#${icon}`);
  setText($('#ovMain span'), text);
  setText($('#miniLabel'), tx(p === 'dua' ? 'Dua läuft' : p === 'athan' ? 'Athan läuft – {name}' : 'Zeit für {name}', L));
  $('#miniMain use').setAttribute('href', `#${icon}`);
  setText($('#miniMain span'), tx(p === 'ready' || p === 'bark' ? 'Abspielen' : 'Stoppen'));
  renderProgress();
  if (!ov.hidden && !was) ov.focus({ preventScroll: true });
}
let progressTimer = 0;
function renderProgress() {
  const bar = $('#ovBar');
  let f = 0;
  if (now.remote) f = now.length ? (Date.now() - now.since) / now.length : 0;
  else if (['athan', 'dua'].includes(now.phase)) { const { at, of } = player.progress; f = of ? at / of : 0; }
  bar.classList.toggle('on', f > 0);
  bar.firstElementChild.style.transform = `scaleX(${Math.min(1, Math.max(0, f)).toFixed(4)})`;
}

export function bindAthan() {
  const main = () => {
    if (now.phase === 'ready' || now.phase === 'bark') { player.unlock(); shown = true; playAthan(); }
    else stopAll();
  };
  $('#ovMain').onclick = main;
  $('#miniMain').onclick = main;
  $('#miniOpen').onclick = () => { shown = true; render(); };
  $('#ovBack').onclick = toOverview;
  $('#ovClose').onclick = toOverview;
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('#athanOverlay').hidden) toOverview(); });
  window.addEventListener('storage', (e) => { if (e.key === KEY) fired = readFired(); }); // zweites Fenster
}
