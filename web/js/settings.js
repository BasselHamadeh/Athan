// Ansicht „Einstellungen“
import { METHODS, PRAYERS, suggestMethod } from './praytimes.js';
import { DEFAULTS } from './store.js';
import { VERSION } from './version.js';
import { saveCustom } from './audio.js';
import { player, testAthan, forgetCustom } from './athan.js';
import { renderIphone, bindIphone } from './iphone.js';
import * as plat from './platform.js';
import { $, $$, app, INFO, MODES, BUILTIN, esc, setHTML, setText, fmtTime, tz, voiceById, voiceFor, pushSettings, commit, toast, openSheet, bindSheet } from './state.js';

// ---------------- Mitteilungen ----------------
const sameDay = (a, b) => new Date(a).toLocaleDateString('de-DE', { timeZone: tz() }) === new Date(b).toLocaleDateString('de-DE', { timeZone: tz() });
function when(at) {
  const now = Date.now(), day = 86400000;
  const d = sameDay(at, now) ? 'heute' : sameDay(at, now + day) ? 'morgen' : sameDay(at, now - day) ? 'gestern' : new Intl.DateTimeFormat('de-DE', { timeZone: tz(), weekday: 'short', day: 'numeric', month: 'numeric' }).format(at);
  return `${d} um ${fmtTime(at)}`;
}
const keyName = (key) => (key === 'test' ? 'Test' : key.startsWith('pre:') ? `Erinnerung ${INFO[key.split(':')[1]]?.name || ''}` : INFO[key.split(':')[0]]?.name || '');

// ---------------- Bereiche: Übersicht und Unterseiten ----------------
const PAGES = { mitteilungen: 'Mitteilungen', athan: 'Athan und Dua', zeiten: 'Ort und Zeiten', iphone: 'iPhone-Ton und Widget', info: 'Über Athan' };
const wide = matchMedia('(min-width: 900px)');
let page = '';
/** Bereich zeigen. Handy: '' = nur die Übersicht, Computer: Übersicht links, daneben immer ein Bereich. */
export function showPage(name) {
  page = name in PAGES && (name !== 'iphone' || plat.isIPhone) ? name : '';
  const open = page || (wide.matches ? 'mitteilungen' : '');
  $('#settings').dataset.open = open;
  for (const el of $$('.set-page')) el.hidden = el.dataset.page !== open;
  for (const a of $$('[data-set]')) a.dataset.set === open ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current');
  $('#setBack').hidden = !page || wide.matches;
  setText($('#settings-title'), page && !wide.matches ? PAGES[page] : 'Einstellungen');
}
wide.addEventListener?.('change', () => showPage(page));
function renderSummary() {
  const { S } = app, v = voiceById(S.voice), l = S.location, d = $('#notifyStatus').dataset.state;
  const next = plat.lastSync()?.ok && plat.lastSync().next;
  $('[data-set="mitteilungen"]').dataset.state = d;
  setText($('#sumNotify'), d === 'ok' && next ? `Aktiv, nächste ${when(next.at)}` : $('#nsTitle').textContent);
  setText($('#sumAthan'), [v?.name, { short: 'ein Vers', medium: 'zwei Verse', full: 'ganz' }[S.athanLength], S.duaAfterAthan ? 'mit Dua' : 'ohne Dua'].filter(Boolean).join(', '));
  setText($('#sumPlace'), l ? `${l.name}, ${(METHODS[S.calc.method] || METHODS.MWL).name}` : 'Noch kein Ort gewählt');
  setText($('#sumIphone'), S.bark.key ? 'Bark ist eingerichtet' : 'Athan bei gesperrtem Bildschirm');
  setText($('#sumInfo'), `Version ${VERSION}`);
}

/** Zeile „Aktiv …“: sagt ehrlich, was gerade gilt und was zu tun ist. */
export function renderStatus() {
  const show = (state, title, text = '', enable = false) => {
    $('#notifyStatus').dataset.state = state;
    setText($('#nsTitle'), title); setText($('#nsText'), text);
    $('#notifyEnable').hidden = !enable;
    renderSummary();
  };
  const perm = plat.notifPermission(), last = plat.lastSync(), S = app.S;
  $('#notifyTestBox').hidden = !(plat.isDesktop || perm === 'granted');
  $('#notifyTestNote').hidden = plat.isDesktop;
  if (plat.isDesktop) return show('ok', 'Aktiv', 'Athan läuft im Hintergrund – das Symbol liegt unten rechts neben der Uhr (Pfeil nach oben).');
  if (plat.isIOS && !plat.isStandalone) return show('bad', 'Erst zum Home-Bildschirm hinzufügen', 'Auf dem iPhone kommen Mitteilungen nur in der installierten App: in Safari auf Teilen, dann „Zum Home-Bildschirm“.');
  if (perm === 'unsupported') return show('bad', 'Hier nicht möglich', 'Dieser Browser kann keine Mitteilungen anzeigen.');
  if (perm === 'denied') return show('bad', 'Blockiert', plat.isIOS ? 'Erlaube sie unter iPhone-Einstellungen → Mitteilungen → Athan.' : plat.isAndroid ? 'Erlaube sie unter Einstellungen → Apps → Athan (oder Browser) → Benachrichtigungen.' : 'Erlaube sie in den Einstellungen deines Browsers für diese Seite.');
  if (perm === 'default') return show('wait', 'Noch nicht erlaubt', 'Damit du zu jeder Gebetszeit Bescheid bekommst.', true);
  if (!S.location) return show('wait', 'Ort fehlt noch', 'Wähle ihn unter „Ort und Zeiten“.');
  if (!last) return show('wait', 'Wird verbunden …');
  if (last.ok) {
    if (!last.next) return show('wait', 'Alles ausgeschaltet', 'Wähle unten, zu welchen Gebeten du eine Mitteilung möchtest.');
    const n = `Nächste: ${last.next.pre ? 'Erinnerung ' : ''}${INFO[last.next.prayer].name}, ${when(last.next.at)}.`;
    const l = last.last ? (last.last.ok ? ` Zuletzt zugestellt: ${keyName(last.last.key)}, ${when(last.last.at)}.` : ` ${keyName(last.last.key)} kam nicht an – tippe auf „Mitteilung testen“.`) : '';
    return show('ok', 'Aktiv, auch bei geschlossener App', n + l);
  }
  if (last.reason === 'no-server') return show('wait', 'Nur bei geöffneter App', 'Für Mitteilungen bei geschlossener App öffne Athan über deine Cloudflare-Adresse.');
  return show('wait', 'Gerade keine Verbindung', 'Athan meldet sich an, sobald der Server wieder erreichbar ist.');
}

/** Gerät beim Server anmelden und die Anzeige auffrischen. */
export async function syncNow(opts) {
  const r = await plat.syncPush(pushSettings(), opts);
  renderStatus(); renderIphone();
  return r;
}

/** Mitteilungen erlauben (braucht eine Berührung). */
export async function enableNotifications() {
  player?.unlock();
  const p = await plat.requestNotifications();
  if (p === 'granted') { const r = await syncNow(); toast(r.ok ? 'Mitteilungen sind aktiv' : 'Erlaubt'); }
  else if (p === 'denied') toast('Mitteilungen wurden blockiert');
  renderStatus();
  return p === 'granted';
}

let testing = 0;
async function testNotification() {
  if (plat.isDesktop) { plat.api('/api/test', { method: 'POST' }).catch(() => toast('Test fehlgeschlagen')); return; }
  if (testing) return;
  if (plat.notifPermission() !== 'granted' && !(await enableNotifications())) return;
  const btn = $('#notifyTest span'), note = $('#notifyTestNote'), text = note.textContent;
  const done = (msg) => { clearInterval(testing); testing = 0; setText(btn, 'Mitteilung testen'); setText(note, msg); setTimeout(() => { if (!testing) setText(note, text); }, 20000); };
  testing = -1;
  const s = await syncNow();
  const r = s.ok ? await plat.testPush(10) : { ok: false };
  if (!r.ok) { done(r.wait ? 'Bitte kurz warten und noch einmal tippen.' : 'Der Server ist gerade nicht erreichbar. Versuche es gleich noch einmal.'); return; }
  setText(note, plat.isIOS || plat.isAndroid ? 'Sperre jetzt dein Handy.' : 'Gleich kommt sie.');
  testing = setInterval(async () => {
    const left = Math.ceil((r.at - Date.now()) / 1000);
    if (left > 0) { setText(btn, `Kommt in ${left} s …`); return; }
    setText(btn, 'Sollte jetzt da sein …');
    if (left > -5) return;
    clearInterval(testing);
    const l = (await syncNow()).last;
    done(l?.key === 'test' && Math.abs(l.at - r.at) < 2000 ? (l.ok ? `Verschickt${l.via === 'bark' ? ' über Bark' : ''}. Kam nichts an? Prüfe Fokus/Nicht stören und die Mitteilungen in den Handy-Einstellungen.` : 'Der Push-Dienst hat sie abgelehnt. Schließe Athan ganz, öffne es neu und teste noch einmal.') : 'Noch keine Bestätigung vom Server. Versuche es gleich noch einmal.');
  }, 500);
}

function buildMatrix() {
  const cols = Object.entries(MODES);
  $('#modes').innerHTML = `<span class="mx-head"></span>${cols.map(([m, M]) => `<span class="mx-head"><svg><use href="#${M.icon}"/></svg>${m === 'notify' ? 'Hinweis' : M.name}</span>`).join('')}`
    + PRAYERS.map((k) => `<span class="mx-name">${INFO[k].name}</span>${cols.map(([m, M]) => (k === 'sunrise' && m === 'athan' ? '<span></span>'
      : `<label class="mx"><input type="radio" name="mode-${k}" value="${m}" aria-label="${INFO[k].name}: ${M.name}"><i></i></label>`)).join('')}`).join('');
}

// ---------------- Stimmen, nach Herkunft gruppiert ----------------
const VOICE_GROUPS = [
  ['saudi', 'Mekka & Medina', ['Saudi-Arabien']],
  ['quds', 'Palästina', ['Palästina']],
  ['egypt', 'Ägypten', ['Ägypten']],
  ['gulf', 'Golf', ['Kuwait', 'Vereinigte Arabische Emirate', 'Oman', 'Katar', 'Bahrain']],
  ['levant', 'Levante & Türkei', ['Syrien', 'Libanon', 'Jordanien', 'Türkei']],
  ['maghreb', 'Maghreb', ['Marokko', 'Algerien', 'Tunesien', 'Libyen']],
  ['asia', 'Asien', ['Malaysia', 'Indonesien', 'Pakistan', 'Indien', 'Bangladesch']],
  ['more', 'Gong & eigene', null],
];
const groupOf = (v) => (VOICE_GROUPS.find(([, , r]) => r?.includes(v.region)) || VOICE_GROUPS[VOICE_GROUPS.length - 1])[0];
let group = '';
function voiceList() { return [...app.voices.filter((v) => !v.fajrOnly), ...BUILTIN, ...(app.hasCustom ? [voiceById('custom')] : [])]; }
function renderVoices() {
  const list = voiceList(), chosen = list.find((v) => v.id === app.S.voice), playing = player?.current?.id;
  const groups = VOICE_GROUPS.map(([id, name]) => ({ id, name, items: list.filter((v) => groupOf(v) === id) })).filter((g) => g.items.length);
  if (!groups.some((g) => g.id === group)) group = chosen ? groupOf(chosen) : groups[0].id;
  setText($('#voiceCount'), `${list.length} zur Auswahl. Mit ▶\uFE0E anhören, antippen zum Wählen.`);
  setHTML($('#voiceGroups'), groups.map((g) => `<button class="chip${chosen && g.id === groupOf(chosen) ? ' chosen' : ''}" type="button" data-group="${g.id}" aria-pressed="${g.id === group}">${esc(g.name)}</button>`).join(''));
  setHTML($('#voices'), groups.find((g) => g.id === group).items.map((v) => `
    <div class="voice">
      <label class="mx"><input type="radio" name="voice" id="v-${v.id}" value="${v.id}"${app.S.voice === v.id ? ' checked' : ''}><i></i></label>
      <label class="voice-text" for="v-${v.id}"><b>${esc(v.name)}</b><small>${esc(v.place)}</small>${v.ar ? `<span lang="ar" dir="rtl">${v.ar}</span>` : ''}</label>
      <button class="icon-btn play${playing === v.id ? ' playing' : ''}" type="button" data-voice="${v.id}" aria-label="${esc(v.name)} ${playing === v.id ? 'stoppen' : 'anhören'}"><svg><use href="#${playing === v.id ? 'i-stop' : 'i-play'}"/></svg></button>
    </div>`).join(''));
  $('#ownBox').hidden = group !== 'more';
  setText($('#ownLabel'), app.hasCustom ? 'Andere Aufnahme wählen' : 'Eigene Aufnahme hinzufügen');
}
/** Hörprobe an/aus */
async function preview(id) {
  if (player.current?.id === id) { player.stop(); return; }
  player.unlock();
  try { if (!(await player.play(id, { volume: app.S.volume })) && !player.playing) toast('Gerade nicht erreichbar. Prüfe die Internetverbindung.'); }
  catch { toast('Tippe noch einmal, um abzuspielen'); }
}
function renderPlaying() {
  const cur = player?.current?.kind === 'preview' ? player.current.id : '';
  const on = (btn, yes) => { btn.classList.toggle('playing', yes); $('use', btn).setAttribute('href', yes ? '#i-stop' : '#i-play'); };
  on($('#voicePlay'), !!cur && cur === app.S.voice);
  $('#voicePlay').setAttribute('aria-label', cur && cur === app.S.voice ? 'Stoppen' : 'Gewählte Stimme anhören');
  on($('#duaPlay'), cur === 'dua');
  $('#duaPlay').classList.remove('playing');
  setText($('#duaPlay span'), cur === 'dua' ? 'Stoppen' : 'Dua anhören');
  if ($('#voiceSheet').open) renderVoices();
}

// ---------------- Alles auf den Stand der Einstellungen bringen ----------------
const options = (list, value) => list.map(([v, n]) => `<option value="${esc(v)}"${v === value ? ' selected' : ''}>${esc(n)}</option>`).join('');
export function renderSettings() {
  const { S } = app, l = S.location;
  const check = (name, value) => $$(`input[name="${name}"]`).forEach((r) => (r.checked = r.value === value));
  const val = (id, v) => { const el = $(id); if (document.activeElement !== el) el.value = String(v); };

  for (const k of PRAYERS) check(`mode-${k}`, S.modes[k]);
  val('#preReminder', S.pre);
  renderStatus();

  const v = voiceById(S.voice);
  setText($('#voiceName'), v?.name || ''); setText($('#voicePlace'), v?.place || '');
  check('athanLength', S.athanLength);
  // iPhone/iPad: Lautstärke regeln die Tasten am Gerät – ein Regler hier hätte keine Wirkung
  $('#volumeRow').hidden = plat.isIOS;
  val('#volume', S.volume); setText($('#volumeOut'), `${Math.round(S.volume * 100)} %`);
  const fajr = app.voices.filter((x) => x.fajrOnly), auto = voiceById(v?.fajr);
  const short = (name) => name.replace(/^Fajr-Athan /, '').replace(/^(\S+).* – Fajr mit Dua$/, '$1, mit Dua');
  setHTML($('#fajrVoice'), options([['auto', auto ? `Passend (${short(auto.name)})` : 'Wie die Stimme oben']], S.fajrVoice)
    + `<optgroup label="Fajr-Aufnahmen">${options(fajr.map((x) => [x.id, short(x.name)]), S.fajrVoice)}</optgroup><optgroup label="Andere">${options(voiceList().map((x) => [x.id, x.name]), S.fajrVoice)}</optgroup>`);
  // Fajr im Ramadan: Vorgabe (Mishary Alafasy mit Dua) zuerst, dann die übrigen Fajr-Athane
  setHTML($('#ramadanFajr'), options([...fajr.sort((a, b) => (b.id === DEFAULTS.ramadanFajr) - (a.id === DEFAULTS.ramadanFajr)).map((x) => [x.id, short(x.name)]), ['off', 'Wie sonst']], voiceById(S.ramadanFajr) || S.ramadanFajr === 'off' ? S.ramadanFajr : DEFAULTS.ramadanFajr));
  $('#duaAfterAthan').checked = S.duaAfterAthan;

  setHTML($('#currentLoc'), l ? `<b>${esc(l.name)}</b><small>${esc([l.region, l.country].filter(Boolean).join(', ') || `${l.lat.toFixed(3)}, ${l.lon.toFixed(3)}`)}</small>` : '<small>Noch kein Ort gewählt.</small>');
  $('#manLat').placeholder = l ? l.lat.toFixed(4) : 'z. B. 52.5200';
  $('#manLon').placeholder = l ? l.lon.toFixed(4) : 'z. B. 13.4050';

  const sug = l ? suggestMethod(l.cc).method : null;
  setHTML($('#method'), options(Object.entries(METHODS).map(([id, m]) => [id, `${m.name}${id === sug ? ' (empfohlen)' : ''}`]), S.calc.method));
  $('#customAngles').hidden = S.calc.method !== 'Custom';
  val('#cFajr', S.calc.custom.fajr); val('#cIsha', S.calc.custom.isha); val('#cIshaMin', S.calc.custom.ishaMin);
  check('asr', S.calc.asr);
  val('#highLat', S.calc.highLat);
  val('#hijriAdj', S.hijriAdj);
  check('clock', S.clock);
  for (const k of PRAYERS) val(`#adj-${k}`, S.calc.adjust[k]);

  $('#autostart').checked = !!app.desktop.autostart;
  $('#openOnAthan').checked = S.openOnAthan;
  const build = $('meta[name="athan-build"]')?.content || '';
  setText($('#versionLine'), `Version ${VERSION}${plat.isDesktop ? ' für Windows' : ''}${/^[0-9a-f]{6,}$/.test(build) ? ` (${build.slice(0, 6)})` : ''}`);
  renderPlaying();
  renderIphone();
  renderSummary();
}

// ---------------- Ort ----------------
let searchSeq = 0, searchTimer;
async function searchCity(q) {
  const ul = $('#cityResults'), seq = ++searchSeq;
  if (q.trim().length < 2) { ul.innerHTML = ''; return; }
  const info = (t) => { ul.innerHTML = `<li class="empty-row">${t}</li>`; };
  try {
    const r = await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q.trim())}&count=8&language=de&format=json`);
    const res = (await r.json()).results || [];
    if (seq !== searchSeq) return;
    if (!res.length) { info('Kein Ort gefunden. Prüfe die Schreibweise.'); return; }
    ul.innerHTML = res.map((c, i) => `<li><button type="button" data-i="${i}"><b>${esc(c.name)}</b> <small>${esc([c.admin1, c.country].filter(Boolean).join(', '))}</small></button></li>`).join('');
    ul.onclick = (e) => {
      const c = res[+e.target.closest('[data-i]')?.dataset.i]; if (!c) return;
      ul.innerHTML = ''; $('#citySearch').value = '';
      setLocation({ name: c.name, region: c.admin1 || '', country: c.country || '', cc: c.country_code || '', lat: c.latitude, lon: c.longitude, tz: c.timezone || 'UTC' });
    };
  } catch { if (seq === searchSeq) info('Ortssuche nicht erreichbar. Prüfe die Internetverbindung.'); }
}
function setLocation(loc) {
  const change = { location: loc };
  if (app.S.methodAuto) { const s = suggestMethod(loc.cc); change.calc = { ...app.S.calc, method: s.method, asr: s.asr }; }
  commit(change);
  toast(`Ort gespeichert: ${loc.name}`);
  location.hash = '#heute';
}
export function useGPS() {
  if (!navigator.geolocation) { toast('Dieses Gerät gibt keinen Standort weiter'); return; }
  toast('Standort wird ermittelt …', 15000);
  navigator.geolocation.getCurrentPosition(async (pos) => {
    const lat = +pos.coords.latitude.toFixed(5), lon = +pos.coords.longitude.toFixed(5);
    let name = 'Mein Standort', region = '', country = '', cc = '';
    try {
      const r = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lon}&zoom=10&accept-language=de`, { signal: AbortSignal.timeout?.(8000) });
      const a = (await r.json()).address || {};
      name = a.city || a.town || a.village || a.municipality || a.county || name;
      region = a.state || ''; country = a.country || ''; cc = (a.country_code || '').toUpperCase();
    } catch { /* ohne Namen */ }
    setLocation({ name, region, country, cc, lat, lon, tz: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC' });
  }, (err) => toast(err.code === 1 ? 'Standort nicht erlaubt. Suche stattdessen deine Stadt.' : 'Standort nicht gefunden. Suche stattdessen deine Stadt.', 4500), { enableHighAccuracy: false, timeout: 15000, maximumAge: 600000 });
}
export function pickPlace() {
  const go = () => { $('#cardPlace').scrollIntoView({ block: 'start' }); window.scrollBy(0, -14); $('#citySearch').focus({ preventScroll: true }); };
  if (location.hash === '#einstellungen/zeiten') { go(); return; }
  window.addEventListener('hashchange', go, { once: true }); // läuft nach dem Wechsel der Ansicht (app.js)
  location.hash = '#einstellungen/zeiten';
}

// ---------------- Ereignisse ----------------
export function bindSettings({ onUpdateCheck }) {
  const { S } = app;
  buildMatrix();
  if (!plat.isIOS && !plat.isAndroid) setText($('#notifyTestNote'), 'Kommt nach 10 Sekunden, auch bei geschlossenem Fenster.');
  $('#adjustGrid').innerHTML = PRAYERS.map((k) => `<label>${INFO[k].name}<input type="number" id="adj-${k}" data-adj="${k}" min="-60" max="60" step="1" inputmode="text"></label>`).join('');
  $$('.desktop-only').forEach((e) => (e.hidden = !plat.isDesktop));

  // Mitteilungen
  $('#notifyEnable').onclick = enableNotifications;
  $('#notifyTest').onclick = testNotification;
  $('#modes').addEventListener('change', (e) => { const k = e.target.name.replace('mode-', ''); commit({ modes: { ...app.S.modes, [k]: e.target.value } }); });
  $('#preReminder').onchange = (e) => commit({ pre: +e.target.value });
  $('#autostart').onchange = (e) => plat.api('/api/autostart', { method: 'POST', body: { enabled: e.target.checked } }).then((r) => { app.desktop.autostart = r.autostart; }).catch(() => { e.target.checked = !e.target.checked; toast('Autostart konnte nicht geändert werden'); });
  $('#openOnAthan').onchange = (e) => commit({ openOnAthan: e.target.checked });

  // Athan und Dua
  $('#ownBark').hidden = $('#duaPhone').hidden = !plat.isIPhone;
  const sheet = $('#voiceSheet');
  bindSheet(sheet, () => { if (player.current?.kind === 'preview') player.stop(); });
  $('#voiceChange').onclick = () => { group = ''; renderVoices(); openSheet(sheet); $('#voices input:checked')?.closest('.voice').scrollIntoView({ block: 'nearest' }); };
  $('#voicePlay').onclick = () => preview(app.S.voice);
  $('#voiceGroups').addEventListener('click', (e) => { const b = e.target.closest('[data-group]'); if (b) { group = b.dataset.group; renderVoices(); $('#voices').scrollTop = 0; } });
  $('#voices').addEventListener('change', (e) => { if (e.target.name === 'voice') { commit({ voice: e.target.value }); renderVoices(); } });
  $('#voices').addEventListener('click', (e) => { const b = e.target.closest('[data-voice]'); if (b) preview(b.dataset.voice); });
  $('#customFile').onchange = async (e) => {
    const f = e.target.files?.[0]; e.target.value = ''; if (!f) return;
    if (f.size > 25 * 1024 * 1024) { toast('Die Datei ist größer als 25 MB'); return; }
    try {
      if (plat.isDesktop) await plat.api('/api/custom-audio', { method: 'POST', body: f, raw: true });
      else await saveCustom(f);
      forgetCustom(); app.hasCustom = true; commit({ voice: 'custom' }); renderVoices(); toast('Eigene Aufnahme gespeichert');
    } catch { toast('Diese Datei lässt sich nicht verwenden (MP3, M4A, OGG oder WAV)'); }
  };
  $$('input[name="athanLength"]').forEach((r) => (r.onchange = () => commit({ athanLength: r.value })));
  // Lautstärke: sofort hörbar (läuft etwas, wird es lauter/leiser; sonst kurze Hörprobe)
  $('#volume').oninput = (e) => { player.setVolume(+e.target.value); setText($('#volumeOut'), `${Math.round(e.target.value * 100)} %`); };
  $('#volume').onchange = (e) => {
    commit({ volume: +e.target.value });
    if (!player.playing && !app.desktop.playing) { player.unlock(); player.play(app.S.voice, { volume: +e.target.value, limit: 6 }).catch(() => {}); }
  };
  $('#fajrVoice').onchange = (e) => { commit({ fajrVoice: e.target.value }); player.unlock(); player.play(voiceFor('fajr', Date.now(), { ramadan: false }), { volume: app.S.volume, limit: 8 }).catch(() => {}); };
  $('#ramadanFajr').onchange = (e) => {
    commit({ ramadanFajr: e.target.value });
    if (e.target.value !== 'off') { player.unlock(); player.play(e.target.value, { volume: app.S.volume, limit: 8 }).catch(() => {}); }
  };
  $('#athanTest').onclick = testAthan;
  $('#duaAfterAthan').onchange = (e) => commit({ duaAfterAthan: e.target.checked });
  $('#duaPlay').onclick = () => preview('dua');
  player.on(renderPlaying);

  // Ort
  const city = $('#citySearch');
  city.addEventListener('input', () => { clearTimeout(searchTimer); searchTimer = setTimeout(() => searchCity(city.value), 300); });
  city.addEventListener('keydown', (e) => { if (e.key === 'Enter') { clearTimeout(searchTimer); searchCity(city.value); } });
  $('#gpsBtn').onclick = useGPS;
  const zones = [...new Set([...(Intl.supportedValuesOf?.('timeZone') || [Intl.DateTimeFormat().resolvedOptions().timeZone]), 'UTC'])].sort();
  $('#manTz').innerHTML = zones.map((z) => `<option>${esc(z)}</option>`).join('');
  $('#manTz').value = S.location?.tz || Intl.DateTimeFormat().resolvedOptions().timeZone;
  $('#manSave').onclick = () => {
    const num = (id) => parseFloat($(id).value.replace(',', '.')), lat = num('#manLat'), lon = num('#manLon');
    if (!(lat >= -90 && lat <= 90) || !(lon >= -180 && lon <= 180)) { toast('Breitengrad −90 bis 90, Längengrad −180 bis 180'); return; }
    setLocation({ name: $('#manName').value.trim() || `${lat.toFixed(3)}, ${lon.toFixed(3)}`, region: '', country: '', cc: '', lat, lon, tz: $('#manTz').value });
  };

  // Zeiten und Kalender
  const calc = (change) => commit({ calc: { ...app.S.calc, ...change } });
  $('#method').onchange = (e) => commit({ calc: { ...app.S.calc, method: e.target.value }, methodAuto: false });
  for (const [id, key] of [['#cFajr', 'fajr'], ['#cIsha', 'isha'], ['#cIshaMin', 'ishaMin']]) $(id).onchange = (e) => calc({ custom: { ...app.S.calc.custom, [key]: +e.target.value } });
  $$('input[name="asr"]').forEach((r) => (r.onchange = () => commit({ calc: { ...app.S.calc, asr: r.value }, methodAuto: false })));
  $('#highLat').onchange = (e) => calc({ highLat: e.target.value });
  $('#adjustGrid').addEventListener('change', (e) => calc({ adjust: { ...app.S.calc.adjust, [e.target.dataset.adj]: +e.target.value } }));
  $('#hijriAdj').onchange = (e) => commit({ hijriAdj: +e.target.value });
  $$('input[name="clock"]').forEach((r) => (r.onchange = () => commit({ clock: r.value })));

  $('#updateCheck').onclick = onUpdateCheck;
  bindIphone({ syncNow, enableNotifications });
}
