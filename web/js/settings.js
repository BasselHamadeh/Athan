// Ansicht „Einstellungen“
import { METHODS, PRAYERS, suggestMethod } from './praytimes.js';
import { DEFAULTS } from './store.js';
import { LANGS, LANG } from './i18n.js';
import { VERSION } from './version.js';
import { saveCustom } from './audio.js';
import { player, testAthan, forgetCustom } from './athan.js';
import { renderIphone, bindIphone } from './iphone.js';
import * as plat from './platform.js';
import { $, $$, app, t as tx, AR, COMMA, LOCALE, INFO, MODES, BUILTIN, esc, setHTML, setText, voiceById, voiceFor, pushSettings, commit, toast, openSheet, bindSheet } from './state.js';

// ---------------- Mitteilungen ----------------
const keyName = (key) => (key === 'test' ? tx('Die letzte Mitteilung') : key.startsWith('pre:') ? tx('Erinnerung {name}', { name: INFO[key.split(':')[1]]?.name || '' }) : INFO[key.split(':')[0]]?.name || '');

/** #einstellungen/<bereich>: dorthin rollen, unter „Mehr“ vorher aufklappen */
export function openSection(name) {
  const el = name && $(`.settings [data-set="${CSS.escape(name)}"]`);
  if (!el || el.hidden) return;
  if (el.tagName === 'DETAILS') el.open = true;
  window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 14);
}

/** Hinweis zu Mitteilungen: erscheint nur, wenn etwas zu tun ist oder nicht klappt. */
export function renderStatus() {
  const show = (state, title, text = '', enable = false, vars) => {
    $('#notifyStatus').hidden = !title;
    $('#notifyStatus').dataset.state = state;
    setText($('#nsTitle'), title && tx(title, vars)); setText($('#nsText'), text && tx(text));
    $('#notifyEnable').hidden = !enable;
  };
  const perm = plat.notifPermission(), last = plat.lastSync();
  $('#notifyTestBox').hidden = !(plat.isDesktop || perm === 'granted');
  $('#notifyTestNote').hidden = plat.isDesktop;
  if (plat.isDesktop) return show('ok', '');
  if (plat.isIOS && !plat.isStandalone) return show('bad', 'Erst zum Home-Bildschirm hinzufügen', 'Auf dem iPhone kommen Mitteilungen nur in der installierten App: in Safari auf Teilen, dann „Zum Home-Bildschirm“.');
  if (perm === 'unsupported') return show('bad', 'Hier nicht möglich', 'Dieser Browser kann keine Mitteilungen anzeigen.');
  if (perm === 'denied') return show('bad', 'Blockiert', plat.isIOS ? 'Erlaube sie unter iPhone-Einstellungen → Mitteilungen → Athan.' : plat.isAndroid ? 'Erlaube sie unter Einstellungen → Apps → Athan (oder Browser) → Benachrichtigungen.' : 'Erlaube sie in den Einstellungen deines Browsers für diese Seite.');
  if (perm === 'default') return show('wait', 'Noch nicht erlaubt', 'Damit du zu jeder Gebetszeit Bescheid bekommst.', true);
  if (!app.S.location) return show('wait', 'Ort fehlt noch', 'Wähle ihn unter „Ort und Zeiten“.');
  if (!last) return show('wait', ''); // meldet sich gerade an
  if (last.ok) return last.last?.ok === false ? show('bad', '{name} kam nicht an', 'Tippe auf „Mitteilung testen“.', false, { name: keyName(last.last.key) }) : show('ok', '');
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
  if (p === 'granted') { const r = await syncNow(); toast(tx(r.ok ? 'Mitteilungen sind aktiv' : 'Erlaubt')); }
  else if (p === 'denied') toast(tx('Mitteilungen wurden blockiert'));
  renderStatus();
  return p === 'granted';
}

let testing = 0;
async function testNotification() {
  if (plat.isDesktop) { plat.api('/api/test', { method: 'POST' }).catch(() => toast(tx('Test fehlgeschlagen'))); return; }
  if (testing) return;
  if (plat.notifPermission() !== 'granted' && !(await enableNotifications())) return;
  const btn = $('#notifyTest span'), note = $('#notifyTestNote'), text = note.textContent;
  const done = (msg) => { clearInterval(testing); testing = 0; setText(btn, tx('Mitteilung testen')); setText(note, tx(msg)); setTimeout(() => { if (!testing) setText(note, text); }, 20000); };
  testing = -1;
  const s = await syncNow();
  const r = s.ok ? await plat.testPush(10) : { ok: false };
  if (!r.ok) { done(r.wait ? 'Bitte kurz warten und noch einmal tippen.' : 'Der Server ist gerade nicht erreichbar. Versuche es gleich noch einmal.'); return; }
  setText(note, tx(plat.isIOS || plat.isAndroid ? 'Sperre jetzt dein Handy.' : 'Gleich kommt sie.'));
  testing = setInterval(async () => {
    const left = Math.ceil((r.at - Date.now()) / 1000);
    if (left > 0) { setText(btn, tx('Kommt in {n} s …', { n: left })); return; }
    setText(btn, tx('Sollte jetzt da sein …'));
    if (left > -5) return;
    clearInterval(testing);
    const l = (await syncNow()).last;
    done(l?.key === 'test' && Math.abs(l.at - r.at) < 2000 ? (l.ok ? 'Verschickt. Kam nichts an? Prüfe Fokus/Nicht stören und die Mitteilungen in den Handy-Einstellungen.' : 'Der Push-Dienst hat sie abgelehnt. Schließe Athan ganz, öffne es neu und teste noch einmal.') : 'Noch keine Bestätigung vom Server. Versuche es gleich noch einmal.');
  }, 500);
}

/** Deutsch | English | العربية – in den Einstellungen und beim ersten Start */
function buildLangs(box) {
  box.innerHTML = LANGS.map(([id, name]) => `<label><input type="radio" name="${box.id}" value="${id}"${id === LANG ? ' checked' : ''}><span lang="${id}">${name}</span></label>`).join('');
  box.addEventListener('change', (e) => commit({ lang: e.target.value }));
}
function buildMatrix() {
  const cols = Object.entries(MODES);
  $('#modes').innerHTML = `<span class="mx-head"></span>${cols.map(([m, M]) => `<span class="mx-head"><svg><use href="#${M.icon}"/></svg>${m === 'notify' ? tx('Hinweis') : M.name}</span>`).join('')}`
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
  setText($('#voiceCount'), tx('{n} zur Auswahl. Mit ▶\uFE0E anhören, antippen zum Wählen.', { n: list.length }));
  setHTML($('#voiceGroups'), groups.map((g) => `<button class="chip${chosen && g.id === groupOf(chosen) ? ' chosen' : ''}" type="button" data-group="${g.id}" aria-pressed="${g.id === group}">${esc(tx(g.name))}</button>`).join(''));
  setHTML($('#voices'), groups.find((g) => g.id === group).items.map((v) => `
    <div class="voice">
      <label class="mx"><input type="radio" name="voice" id="v-${v.id}" value="${v.id}"${app.S.voice === v.id ? ' checked' : ''}><i></i></label>
      <label class="voice-text" for="v-${v.id}"><b>${esc(v.name)}</b><small>${esc(v.place)}</small>${v.ar && !AR ? `<span lang="ar" dir="rtl">${v.ar}</span>` : ''}</label>
      <button class="icon-btn play${playing === v.id ? ' playing' : ''}" type="button" data-voice="${v.id}" aria-label="${esc(tx(playing === v.id ? '{name} stoppen' : '{name} anhören', v))}"><svg><use href="#${playing === v.id ? 'i-stop' : 'i-play'}"/></svg></button>
    </div>`).join(''));
  $('#ownBox').hidden = group !== 'more';
  setText($('#ownLabel'), tx(app.hasCustom ? 'Andere Aufnahme wählen' : 'Eigene Aufnahme hinzufügen'));
}
/** Hörprobe an/aus */
async function preview(id) {
  if (player.current?.id === id) { player.stop(); return; }
  player.unlock();
  try { if (!(await player.play(id, { volume: app.S.volume })) && !player.playing) toast(tx('Gerade nicht erreichbar. Prüfe die Internetverbindung.')); }
  catch { toast(tx('Tippe noch einmal, um abzuspielen')); }
}
function renderPlaying() {
  const cur = player?.current?.kind === 'preview' ? player.current.id : '';
  const on = (btn, yes) => { btn.classList.toggle('playing', yes); $('use', btn).setAttribute('href', yes ? '#i-stop' : '#i-play'); };
  on($('#voicePlay'), !!cur && cur === app.S.voice);
  $('#voicePlay').setAttribute('aria-label', tx(cur && cur === app.S.voice ? 'Stoppen' : 'Gewählte Stimme anhören'));
  on($('#duaPlay'), cur === 'dua');
  $('#duaPlay').classList.remove('playing');
  setText($('#duaPlay span'), tx(cur === 'dua' ? 'Stoppen' : 'Dua anhören'));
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
  const short = (name) => name.replace(AR ? /^أذان الفجر (?:والدعاء )?– / : /^Fajr athan,? |^Fajr-Athan /i, '').replace(/^(\S+).* – (?:Fajr mit|Fajr with) Dua$/i, (_, n) => tx('{name}, mit Dua', { name: n }));
  setHTML($('#fajrVoice'), options([['auto', auto ? tx('Passend ({name})', { name: short(auto.name) }) : tx('Wie die Stimme oben')]], S.fajrVoice)
    + `<optgroup label="${esc(tx('Fajr-Aufnahmen'))}">${options(fajr.map((x) => [x.id, short(x.name)]), S.fajrVoice)}</optgroup><optgroup label="${esc(tx('Andere'))}">${options(voiceList().map((x) => [x.id, x.name]), S.fajrVoice)}</optgroup>`);
  // Fajr im Ramadan: Vorgabe (Mishary Alafasy mit Dua) zuerst, dann die übrigen Fajr-Athane
  setHTML($('#ramadanFajr'), options([...fajr.sort((a, b) => (b.id === DEFAULTS.ramadanFajr) - (a.id === DEFAULTS.ramadanFajr)).map((x) => [x.id, short(x.name)]), ['off', tx('Wie sonst')]], voiceById(S.ramadanFajr) || S.ramadanFajr === 'off' ? S.ramadanFajr : DEFAULTS.ramadanFajr));
  $('#duaAfterAthan').checked = S.duaAfterAthan;

  setHTML($('#currentLoc'), l ? `<b>${esc(l.name)}</b><small>${esc([l.region, l.country].filter(Boolean).join(COMMA) || `${l.lat.toFixed(3)}, ${l.lon.toFixed(3)}`)}</small>` : `<small>${tx('Noch kein Ort gewählt.')}</small>`);
  $('#manLat').placeholder = l ? l.lat.toFixed(4) : '52.5200';
  $('#manLon').placeholder = l ? l.lon.toFixed(4) : '13.4050';

  const sug = l ? suggestMethod(l.cc).method : null;
  setHTML($('#method'), options(Object.entries(METHODS).map(([id, m]) => [id, id === sug ? tx('{name} (empfohlen)', { name: tx(m.name) }) : tx(m.name)]), S.calc.method));
  $('#customAngles').hidden = S.calc.method !== 'Custom';
  val('#cFajr', S.calc.custom.fajr); val('#cIsha', S.calc.custom.isha); val('#cIshaMin', S.calc.custom.ishaMin);
  check('asr', S.calc.asr);
  val('#highLat', S.calc.highLat);
  val('#hijriAdj', S.hijriAdj);
  check('clock', S.clock);
  for (const k of PRAYERS) val(`#adj-${k}`, S.calc.adjust[k]);

  $('#autostart').checked = !!app.desktop.autostart;
  $('#openOnAthan').checked = S.openOnAthan;
  const since = app.installedAt && ago(app.installedAt);
  setText($('#versionLine'), since ? tx(plat.isDesktop ? 'Version {v} für Windows, {time} installiert' : 'Version {v}, {time} installiert', { v: VERSION, time: since }) : tx(plat.isDesktop ? 'Version {v} für Windows' : 'Version {v}', { v: VERSION }));
  // Kurzfassung unter „Mehr“
  const moved = PRAYERS.filter((k) => S.calc.adjust[k]).map((k) => `${INFO[k].name} ${S.calc.adjust[k] > 0 ? '+' : '−'}${Math.abs(S.calc.adjust[k])}`);
  setText($('#sumAdjust'), moved.join(COMMA) || tx('Minuten, helle Nächte, Koordinaten'));
  const dawn = voiceById(S.fajrVoice) || auto || v;
  setText($('#sumFajr'), dawn ? tx('Zum Fajr: {name}', { name: short(dawn.name) }) : '');
  setText($('#sumShow'), tx(['{n} Stunden, Hidschri 1 Tag zurück', '{n} Stunden, Hidschri wie in Mekka', '{n} Stunden, Hidschri 1 Tag weiter'][S.hijriAdj + 1], { n: S.clock }));
  setText($('#sumIphone'), tx(S.bark.key ? 'Bark ist eingerichtet' : 'Mit der kostenlosen App Bark'));
  renderPlaying();
  renderIphone();
}

/** „vor 2 Stunden“, „gestern“, „letzte Woche“ */
export function ago(at, now = Date.now()) {
  const min = (now - at) / 60000;
  if (min < 1) return tx('gerade eben');
  const [unit, size] = [['minute', 1, 60], ['hour', 60, 1440], ['day', 1440, 10080], ['week', 10080, 43830], ['month', 43830, 525960], ['year', 525960, Infinity]].find((x) => min < x[2]);
  return new Intl.RelativeTimeFormat(LOCALE, { numeric: 'auto' }).format(-Math.floor(min / size), unit);
}

// ---------------- Ort ----------------
let searchSeq = 0, searchTimer;
async function searchCity(q) {
  const ul = $('#cityResults'), seq = ++searchSeq;
  if (q.trim().length < 2) { ul.innerHTML = ''; return; }
  const info = (t) => { ul.innerHTML = `<li class="empty-row">${t}</li>`; };
  try {
    const r = await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q.trim())}&count=8&language=${app.S.lang}&format=json`);
    const res = (await r.json()).results || [];
    if (seq !== searchSeq) return;
    if (!res.length) { info(tx('Kein Ort gefunden. Prüfe die Schreibweise.')); return; }
    ul.innerHTML = res.map((c, i) => `<li><button type="button" data-i="${i}"><b>${esc(c.name)}</b> <small>${esc([c.admin1, c.country].filter(Boolean).join(COMMA))}</small></button></li>`).join('');
    ul.onclick = (e) => {
      const c = res[+e.target.closest('[data-i]')?.dataset.i]; if (!c) return;
      ul.innerHTML = ''; $('#citySearch').value = '';
      setLocation({ name: c.name, region: c.admin1 || '', country: c.country || '', cc: c.country_code || '', lat: c.latitude, lon: c.longitude, tz: c.timezone || 'UTC' });
    };
  } catch { if (seq === searchSeq) info(tx('Ortssuche nicht erreichbar. Prüfe die Internetverbindung.')); }
}
function setLocation(loc) {
  const change = { location: loc };
  if (app.S.methodAuto) { const s = suggestMethod(loc.cc); change.calc = { ...app.S.calc, method: s.method, asr: s.asr }; }
  commit(change);
  toast(tx('Ort gespeichert: {name}', loc));
  location.hash = '#heute';
}
export function useGPS() {
  if (!navigator.geolocation) { toast(tx('Dieses Gerät gibt keinen Standort weiter')); return; }
  toast(tx('Standort wird ermittelt …'), 15000);
  navigator.geolocation.getCurrentPosition(async (pos) => {
    const lat = +pos.coords.latitude.toFixed(5), lon = +pos.coords.longitude.toFixed(5);
    let name = tx('Mein Standort'), region = '', country = '', cc = '';
    try {
      const r = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lon}&zoom=10&accept-language=${app.S.lang}`, { signal: AbortSignal.timeout?.(8000) });
      const a = (await r.json()).address || {};
      name = a.city || a.town || a.village || a.municipality || a.county || name;
      region = a.state || ''; country = a.country || ''; cc = (a.country_code || '').toUpperCase();
    } catch { /* ohne Namen */ }
    setLocation({ name, region, country, cc, lat, lon, tz: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC' });
  }, (err) => toast(tx(err.code === 1 ? 'Standort nicht erlaubt. Suche stattdessen deine Stadt.' : 'Standort nicht gefunden. Suche stattdessen deine Stadt.'), 4500), { enableHighAccuracy: false, timeout: 15000, maximumAge: 600000 });
}
export function pickPlace() {
  const go = () => { openSection('zeiten'); $('#citySearch').focus({ preventScroll: true }); };
  if (location.hash === '#einstellungen/zeiten') { go(); return; }
  window.addEventListener('hashchange', go, { once: true }); // läuft nach dem Wechsel der Ansicht (app.js)
  location.hash = '#einstellungen/zeiten';
}

// ---------------- Ereignisse ----------------
export function bindSettings({ onUpdateCheck }) {
  const { S } = app;
  buildMatrix();
  buildLangs($('#langs')); buildLangs($('#obLangs'));
  if (!plat.isIOS && !plat.isAndroid) setText($('#notifyTestNote'), tx('Kommt nach 10 Sekunden, auch bei geschlossenem Fenster.'));
  $('#adjustGrid').innerHTML = PRAYERS.map((k) => `<label>${INFO[k].name}<input type="number" id="adj-${k}" data-adj="${k}" min="-60" max="60" step="1" inputmode="text"></label>`).join('');
  $$('.desktop-only').forEach((e) => (e.hidden = !plat.isDesktop));

  // Mitteilungen
  $('#notifyEnable').onclick = enableNotifications;
  $('#notifyTest').onclick = testNotification;
  $('#modes').addEventListener('change', (e) => { const k = e.target.name.replace('mode-', ''); commit({ modes: { ...app.S.modes, [k]: e.target.value } }); });
  $('#preReminder').onchange = (e) => commit({ pre: +e.target.value });
  $('#autostart').onchange = (e) => plat.api('/api/autostart', { method: 'POST', body: { enabled: e.target.checked } }).then((r) => { app.desktop.autostart = r.autostart; }).catch(() => { e.target.checked = !e.target.checked; toast(tx('Autostart konnte nicht geändert werden')); });
  $('#openOnAthan').onchange = (e) => commit({ openOnAthan: e.target.checked });

  // Verweis innerhalb der Einstellungen: auch, wenn die Adresse schon dort steht
  $('.settings').addEventListener('click', (e) => { const a = e.target.closest('a[href^="#einstellungen/"]'); if (a?.hash === location.hash) openSection(a.hash.split('/')[1]); });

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
    if (f.size > 25 * 1024 * 1024) { toast(tx('Die Datei ist größer als 25 MB')); return; }
    try {
      if (plat.isDesktop) await plat.api('/api/custom-audio', { method: 'POST', body: f, raw: true });
      else await saveCustom(f);
      forgetCustom(); app.hasCustom = true; commit({ voice: 'custom' }); renderVoices(); toast(tx('Eigene Aufnahme gespeichert'));
    } catch { toast(tx('Diese Datei lässt sich nicht verwenden (MP3, M4A, OGG oder WAV)')); }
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
    if (!(lat >= -90 && lat <= 90) || !(lon >= -180 && lon <= 180)) { toast(tx('Breitengrad −90 bis 90, Längengrad −180 bis 180')); return; }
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
