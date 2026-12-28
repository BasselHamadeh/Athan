// iPhone: Athan-Ton bei gesperrtem Bildschirm (Bark) und Home-Bildschirm-Widget (Scriptable)
import { barkKey } from './store.js';
import * as plat from './platform.js';
import { $, app, t as tx, tz, soundFor, setText, commit, toast } from './state.js';

let hooks = {};

// ---------------- Bark ----------------
export function renderIphone() {
  for (const id of ['#cardIphone', '#cardWidget']) $(id).hidden = !plat.isIPhone;
  if (!plat.isIPhone) return;
  loadWidget();
  const { key, critical, volume } = app.S.bark, last = plat.lastSync();
  const taken = !!key && last?.ok && last.taken;
  const form = !key || taken;
  $('#barkIntro').hidden = $('#barkSteps').hidden = !!key;
  $('#barkSave').parentElement.hidden = !form;
  $('#barkActions').hidden = !key || taken;
  $('#barkTakeover').hidden = !taken;
  $('#barkStatus').hidden = !key;
  $('#barkCritical').checked = critical;
  $('#barkDua').checked = app.S.bark.dua;
  $('#barkVolRow').hidden = !critical;
  if (document.activeElement !== $('#barkVol')) $('#barkVol').value = volume;
  setText($('#barkVolOut'), `${$('#barkVol').value} / 10`);
  $('#barkSound').href = `athan.caf?v=${encodeURIComponent(soundFor('dhuhr'))}`;
  if (!key) return;
  const show = (state, title, text) => { $('#barkStatus').dataset.state = state; setText($('#bsTitle'), tx(title)); setText($('#bsText'), text && tx(text)); };
  if (taken) show('bad', 'Dieser Schlüssel gehört schon zu einem Handy', 'Ist es dieses iPhone (Athan neu installiert), übernimm ihn. Sonst kopiere in Bark auf diesem iPhone den eigenen Schlüssel.');
  else if (plat.notifPermission() !== 'granted') show('wait', 'Fast fertig', 'Erlaube noch die Mitteilungen von Athan (Einstellungen → Mitteilungen).');
  else if (last?.ok && last.bark) show('ok', 'Bark ist verbunden', critical ? 'Der Athan erklingt zu jeder Gebetszeit, auch bei gesperrtem iPhone und bei Lautlos.' : 'Der Athan erklingt zu jeder Gebetszeit, auch bei gesperrtem iPhone.');
  else if (last && last.reason === 'no-server') show('bad', 'Hier nicht möglich', 'Öffne Athan über deine Cloudflare-Adresse.');
  else show('wait', 'Wird verbunden …', '');
}

async function saveBark() {
  const raw = $('#barkKey').value, key = barkKey(raw);
  if (!key) {
    toast(tx(/YOUR_KEY/i.test(raw) ? 'Erlaube in Bark zuerst die Mitteilungen – dann steht dort dein Schlüssel. Danach noch einmal „Copy“.' : 'Darin steht kein Bark-Schlüssel. Tippe in Bark auf „Copy“ und füge den Text hier ein.'), 6000);
    return;
  }
  $('#barkKey').value = ''; $('#barkKey').blur();
  commit({ bark: { ...app.S.bark, key } });
  if (plat.notifPermission() !== 'granted' && !(await hooks.enableNotifications())) return;
  const r = await hooks.syncNow();
  if (r.ok && r.bark) testBark();
  else if (!r.ok) toast(tx('Gespeichert. Der Server ist gerade nicht erreichbar.'), 4000);
}
async function testBark() {
  const r = await plat.testPush(0);
  toast(tx(r.wait ? 'Bitte kurz warten und noch einmal tippen.' : r.via === 'bark' && r.ok ? 'Gleich meldet sich Bark mit dem Athan.' : 'Bark hat nicht geantwortet. Prüfe in Bark, ob Mitteilungen erlaubt sind, und kopiere den Schlüssel neu.'), 5000);
}

// ---------------- Widget ----------------
// Vorlage vorab laden, damit das Kopieren direkt im Tippen passiert (iOS verlangt das)
let template = null;
async function loadWidget() {
  if (!template) try { const r = await fetch('widget/athan-widget.js'); if (r.ok) template = await r.text(); } catch { /* offline */ }
  return template;
}
// Das Widget übernimmt Ort und Einstellungen später selbst – über eine zufällige Kennung dieses Geräts
function widgetCode() {
  const l = app.S.location, link = {};
  if (plat.serverStatus() === 'ok') link.server = location.origin; // für neue Versionen
  if (link.server && plat.pushOn() && plat.widgetToken()) link.id = plat.widgetToken(); // für Ort und Einstellungen
  const cfg = { name: l.name, lat: l.lat, lon: l.lon, tz: tz(), calc: app.S.calc, clock: app.S.clock, hijriAdj: app.S.hijriAdj, lang: app.S.lang, ...link };
  return template.replace(/\/\*CONFIG\*\/[\s\S]*?\/\*END\*\//, () => `/*CONFIG*/${JSON.stringify(cfg)}/*END*/`);
}
async function copyWidget() {
  if (!app.S.location) { toast(tx('Wähle zuerst einen Ort')); return; }
  const done = () => toast(tx('Kopiert. Jetzt in Scriptable auf + tippen und einfügen.'), 4000);
  if (!template && window.ClipboardItem && navigator.clipboard?.write) {
    try { // Safari erlaubt hier nachgeladenen Inhalt
      await navigator.clipboard.write([new ClipboardItem({ 'text/plain': loadWidget().then(() => new Blob([widgetCode()], { type: 'text/plain' })) })]);
      return done();
    } catch { /* weiter unten */ }
  }
  if (!(await loadWidget())) { toast(tx('Widget-Code nicht erreichbar. Prüfe die Internetverbindung.')); return; }
  const code = widgetCode();
  try { await navigator.clipboard.writeText(code); done(); }
  catch {
    const ta = $('#widgetCode'); ta.value = code; ta.hidden = false; ta.focus(); ta.select();
    toast(tx('Markiert – tippe auf „Kopieren“'), 4000);
  }
}

export function bindIphone(h) {
  hooks = h;
  $('#barkSave').onclick = saveBark;
  $('#barkKey').addEventListener('keydown', (e) => { if (e.key === 'Enter') saveBark(); });
  $('#barkTakeover').onclick = async () => { const r = await hooks.syncNow({ takeover: true }); if (r.ok && r.bark) testBark(); };
  $('#barkCritical').onchange = (e) => {
    commit({ bark: { ...app.S.bark, critical: e.target.checked } });
    if (e.target.checked) toast(tx('iPhone-Einstellungen → Mitteilungen → Bark: „Kritische Hinweise“ erlauben.'), 5000);
  };
  $('#barkDua').onchange = (e) => commit({ bark: { ...app.S.bark, dua: e.target.checked } });
  $('#barkVol').oninput = () => setText($('#barkVolOut'), `${$('#barkVol').value} / 10`);
  $('#barkVol').onchange = (e) => commit({ bark: { ...app.S.bark, volume: +e.target.value } });
  $('#barkTest').onclick = async () => { await hooks.syncNow(); testBark(); };
  $('#barkRemove').onclick = () => { commit({ bark: { ...app.S.bark, key: '', critical: false } }); toast(tx('Bark getrennt')); };
  $('#widgetCopy').onclick = copyWidget;
}
