// Athan – Start, Ansichten, Speichern und Updates
import { fillScreen } from './vollbild.js';
import { initSky } from './sky.js';
import { loadCustom } from './audio.js';
import * as plat from './platform.js';
import { $, $$, app, t, LANG, localVoices, onCommit, replaceSettings, toast } from './state.js';
import { translatePage } from './i18n.js';
import { player, initPlayer, bindAthan, checkSchedule, resetPlan, onPush, pollDesktop, keepVoices, busy } from './athan.js';
import { renderToday, resetToday, renderPrompts, bindToday } from './today.js';
import { renderQibla, bindQibla, Compass } from './qibla.js';
import { renderMonth, tickMonth, bindMonth } from './month.js';
import { renderPray, bindPray } from './gebet.js';
import { renderSettings, openSection, bindSettings, syncNow, enableNotifications, useGPS, pickPlace } from './settings.js';

const VIEWS = { heute: null, beten: renderPray, qibla: renderQibla, monat: renderMonth, einstellungen: renderSettings };
// Adresse: #ansicht oder #einstellungen/bereich. Der Kompass ist nur auf Handys und Tablets da.
const view = () => { const v = location.hash.slice(1).split('/')[0]; return v === 'qibla' && plat.isComputer ? 'beten' : v in VIEWS ? v : 'heute'; };

// ---------------- Ansichten ----------------
function route() {
  const v = view();
  $$('[data-view]').forEach((el) => (el.hidden = el.dataset.view !== v));
  $$('.nav [data-tab]').forEach((a) => (a.dataset.tab === v ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')));
  VIEWS[v]?.();
  if (v === 'qibla' && app.S.location) Compass.onShow();
  window.scrollTo(0, 0);
  if (v === 'einstellungen') openSection(location.hash.split('/')[1]);
}
let minute = 0;
function tick() {
  const now = Date.now();
  renderToday(now);
  checkSchedule(now);
  if (minute !== (minute = Math.floor(now / 60000))) ({ beten: renderPray, monat: tickMonth, qibla: renderQibla })[view()]?.(); // welches Gebet dran ist, wo die Sonne steht
}
function refresh() { resetToday(); resetPlan(); tick(); VIEWS[view()]?.(); }

// ---------------- Speichern ----------------
let saveTimer = null, syncedAt = 0, retryTimer = null;
async function save() {
  clearTimeout(saveTimer); saveTimer = null;
  if (plat.isDesktop) { plat.api('/api/settings', { method: 'PUT', body: app.S }).catch(() => toast(t('Speichern hat nicht geklappt'))); return; }
  await sync();
  keepVoices();
}
async function sync() {
  if (plat.isDesktop || !app.S.location || plat.notifPermission() !== 'granted') return;
  clearTimeout(retryTimer);
  const r = await syncNow();
  if (r.ok) syncedAt = Date.now();
  else if (r.reason === 'offline') retryTimer = setTimeout(() => { if (!document.hidden) sync(); }, 30000); // dranbleiben
}
onCommit(async (change) => {
  if (change.lang && change.lang !== LANG) { // andere Sprache: speichern und alles neu aufbauen (der Server erfährt es beim Start)
    if (plat.isDesktop) await plat.api('/api/settings', { method: 'PUT', body: app.S }).catch(() => {});
    location.reload(); return;
  }
  refresh(); clearTimeout(saveTimer); saveTimer = setTimeout(save, 600);
});

// ---------------- Updates (Web-App) ----------------
// Der Service Worker holt neue Versionen im Hintergrund. Neu geladen wird erst, wenn es niemanden stört.
let fresh = false, checkedAt = Date.now(), touchedAt = 0;
const quiet = () => !busy() && !$('dialog[open]') && !/^(INPUT|SELECT|TEXTAREA)$/.test(document.activeElement?.tagName || '') && view() !== 'einstellungen' && Date.now() - touchedAt > 4000;
function applyUpdate(force = false) {
  if (!fresh) return;
  if (force || quiet()) { fresh = false; location.reload(); return; }
  $('#updatePrompt').hidden = false;
}
function watchUpdates() {
  if (plat.isDesktop || !navigator.serviceWorker) return;
  // nur neu laden, wenn diese Seite wirklich älter ist als das, was jetzt bereitliegt
  const mine = $('meta[name="athan-build"]').content;
  navigator.serviceWorker.addEventListener('controllerchange', async () => {
    const build = await plat.workerBuild();
    if (build && build !== mine) { fresh = true; applyUpdate(); }
  });
  $('#updateBtn').onclick = () => applyUpdate(true);
  setInterval(() => { applyUpdate(); if (Date.now() - checkedAt > 3 * 3600000) lookForUpdate(); }, 10000);
}
function lookForUpdate() { checkedAt = Date.now(); return plat.checkForUpdate(); }
async function onUpdateCheck() {
  if (plat.isDesktop) { await desktopUpdate(true); return; }
  if (fresh) { applyUpdate(true); return; }
  toast(t('Suche …'));
  const reg = await lookForUpdate();
  if (!reg) { toast(t('Gerade nicht erreichbar')); return; }
  const w = reg.installing || reg.waiting;
  if (!w) { toast(t('Du hast die neueste Version')); return; }
  toast(t('Neue Version wird geladen …'), 8000);
  touchedAt = 0;
  const ready = setInterval(() => { if (fresh) { clearInterval(ready); applyUpdate(true); } }, 300);
  setTimeout(() => clearInterval(ready), 60000);
}

// Windows: gibt es auf GitHub eine neuere Version?
async function desktopUpdate(asked = false) {
  let u = null;
  try { u = await plat.api(`/api/update${asked ? '?now=1' : ''}`); } catch { /* offline */ }
  if (u?.newer) {
    $('#updateText').textContent = t('Neue Version {v} für Windows.', { v: u.latest });
    $('#updateBtn').textContent = t('Herunterladen');
    $('#updateBtn').onclick = () => plat.api('/api/update', { method: 'POST' }).catch(() => toast(t('Seite lässt sich nicht öffnen')));
    $('#updatePrompt').hidden = false;
    if (asked) { toast(t('Version {v} ist da', { v: u.latest })); location.hash = '#heute'; }
  } else if (asked) toast(t(u?.latest ? 'Du hast die neueste Version' : 'Gerade nicht erreichbar'));
}

// ---------------- Von einer Mitteilung geöffnet ----------------
async function openedByTap() {
  const q = new URLSearchParams(location.search);
  if (q.get('athan')) {
    history.replaceState(null, '', location.pathname + '#heute');
    onPush({ prayer: q.get('athan'), at: +q.get('at'), test: q.get('test') === '1', tap: true });
  }
  // Das iPhone weckt die App manchmal, ohne ihr die Nachricht zu geben – der Service Worker merkt sich das Antippen
  const t = await plat.shared('tap');
  if (!t) return;
  await plat.shared('tap', null);
  if (Date.now() - t.time < 120000) onPush({ ...t, tap: true });
}

function onVisible() {
  if (document.hidden) { if (saveTimer) save(); return; }
  refresh();
  if (view() === 'qibla' && app.S.location) Compass.onShow();
  if (plat.isDesktop) { pollDesktop(); return; }
  applyUpdate();
  openedByTap();
  if (Date.now() - syncedAt > 6 * 3600000 || !plat.lastSync()?.ok) sync();
  if (Date.now() - checkedAt > 15 * 60000) lookForUpdate();
}

// ---------------- Start ----------------
const json = async (path, opts) => (await fetch(path, opts)).json();

async function start() {
  document.documentElement.classList.toggle('computer', plat.isComputer);
  fillScreen();
  translatePage();
  if (!plat.isDesktop) app.installedAt = plat.installedAt($('meta[name="athan-build"]').content);
  document.body.classList.add('ready');
  initSky();
  initPlayer();
  if (plat.isDesktop) {
    try {
      const st = await plat.api('/api/state');
      app.hasCustom = !!st.hasCustom;
      app.installedAt = st.installedAt || 0; // merkt sich das Programm
      app.desktop = { ...app.desktop, autostart: st.autostart, version: st.version };
      if (st.settings) replaceSettings(st.settings); else if (app.S.location) save();
      if (app.S.lang !== LANG) { location.reload(); return; } // im Programm steht eine andere Sprache
    } catch { /* der nächste Statusabruf versucht es wieder */ }
  }
  bindToday({ onEnable: async () => { await enableNotifications(); renderPrompts(); } });
  bindQibla(); bindMonth(); bindAthan(); bindPray();
  bindSettings({ onUpdateCheck });
  $$('#placeBtn, #obSearch, [data-pick]').forEach((b) => (b.onclick = pickPlace));
  $('#obGps').onclick = useGPS;
  window.addEventListener('hashchange', route);
  document.addEventListener('visibilitychange', onVisible);
  window.addEventListener('online', () => { if (!plat.lastSync()?.ok) sync(); });
  // Kein Zoomen (iOS ignoriert user-scalable=no, daher Gesten abfangen)
  for (const ev of ['gesturestart', 'gesturechange', 'gestureend']) document.addEventListener(ev, (e) => e.preventDefault(), { passive: false });
  // Die erste Berührung schaltet den Ton frei – dann darf der Athan später von selbst spielen
  const touch = () => { touchedAt = Date.now(); if (!player.unlocked && !player.playing) player.unlock(); };
  for (const ev of ['touchend', 'click', 'keydown']) document.addEventListener(ev, touch, { capture: true, passive: true });
  route();
  tick();
  background().catch((e) => console.error(e));
}

async function background() {
  try { app.voices = localVoices((await json('muezzins.json')).voices); } catch { /* dann bleibt der Gong */ }
  if (!plat.isDesktop) app.hasCustom = !!(await loadCustom());
  VIEWS[view()]?.();
  setInterval(tick, 1000);
  if (plat.isDesktop) {
    pollDesktop(); setInterval(pollDesktop, 2000);
    setTimeout(desktopUpdate, 5000);
    return;
  }
  navigator.serviceWorker?.addEventListener('message', (e) => { if (e.data?.type === 'athan') onPush(e.data); });
  navigator.serviceWorker?.startMessages?.();
  watchUpdates();
  const sw = plat.registerSW();
  openedByTap();
  // andere Adresse (z. B. GitHub Pages ohne Push-Server): auf die richtige hinweisen
  json('config.json', { cache: 'no-store' }).then((c) => {
    const url = new URL(c.appUrl);
    if (url.protocol === 'https:' && url.origin !== location.origin && !/^(localhost|127\.)/.test(location.hostname)) { $('#moveLink').href = url.href; $('#movePrompt').hidden = false; }
  }).catch(() => { /* keine Angabe */ });
  await sw;
  await sync();
  setTimeout(keepVoices, 8000);
}

export const ready = start();
