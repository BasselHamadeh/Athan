// Prüft die App im echten Browser (Chrome) gegen den echten Server-Code: Athan zur Gebetszeit, Dua danach, zurück zur
// Übersicht, Mitteilungen, Einstellungen, Bark, Ramadan, Updates. Uhr und Push-Abo sind nachgebaut.
//   npm install --no-save playwright-core@1.63.0 && node tests/ui.test.mjs [Name…]
// In GitHub Actions läuft das vor jedem Veröffentlichen – ein Fehler kommt so nicht auf die Handys.
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import worker, { Ledger } from '../cloudflare/worker.js';
import { localEnv, assets } from '../server/local.mjs';
import { computeDay, upcomingEvents } from '../web/js/praytimes.js';
import { phoneKeys } from './tools.mjs';

const require = createRequire(process.env.PLAYWRIGHT_DIR ? path.join(process.env.PLAYWRIGHT_DIR, 'x.js') : import.meta.url);
const { chromium } = (() => { try { return require('playwright-core'); } catch { return require('playwright'); } })();
const WEB = fileURLToPath(new URL('../web', import.meta.url));
let failed = 0;
const ok = (name, cond, extra = '') => { console.log(`  ${cond ? '✓' : '✗'} ${name}${extra !== '' ? ' – ' + extra : ''}`); if (!cond) failed++; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------------- Server: echter Worker, nur Aufnahmen und Bark nachgebaut ----------------
process.env.TZ = 'Europe/Berlin';
const log = console.log;
const { env, object } = localEnv(Ledger, { root: WEB, vars: { ATHAN_TEST_ENDPOINTS: '1', APP_URL: 'https://athan.test' } });
let web = assets(WEB), voices = true;
env.ASSETS = { fetch: (r) => web.fetch(r) };
const realFetch = globalThis.fetch;
globalThis.fetch = async (u, o) => {
  if (String(u).includes('api.day.app')) return Response.json({ code: 200, message: 'success' });
  if (String(u).startsWith('https://push.test/')) return new Response('', { status: 201 });
  return realFetch(u, o);
};
// 1,2 Sekunden leiser Ton als WAV
const wav = (() => {
  const rate = 8000, n = 1.2 * rate, b = Buffer.alloc(44 + n * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(800 * Math.sin(i / 3)), 44 + i * 2);
  return b;
})();
const server = http.createServer(async (req, res) => {
  const chunks = []; for await (const c of req) chunks.push(c);
  const p = new URL(req.url, 'http://x').pathname;
  if (p.startsWith('/audio/')) { if (!voices && !p.includes('dua')) { res.writeHead(502); return res.end(); } res.writeHead(200, { 'Content-Type': 'audio/wav', 'Content-Length': wav.length }); return res.end(wav); }
  const headers = new Headers(); for (const [k, v] of Object.entries(req.headers)) if (!/^(connection|host)$/.test(k)) headers.set(k, String(v));
  headers.set('cf-connecting-ip', `10.1.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`);
  const r = await worker.fetch(new Request(`http://${req.headers.host}${req.url}`, { method: req.method, headers, body: req.method === 'POST' ? Buffer.concat(chunks) : undefined }), env);
  res.writeHead(r.status, Object.fromEntries(r.headers)); res.end(r.body ? Buffer.from(await r.arrayBuffer()) : undefined);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const URL0 = `http://127.0.0.1:${server.address().port}/`;

// ---------------- Browser ----------------
const PHONES = {
  iphone: { viewport: { width: 393, height: 852 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1' },
  android: { viewport: { width: 412, height: 915 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36' },
  computer: { viewport: { width: 1180, height: 780 } },
};
const place = { name: 'Saarbrücken', region: 'Saarland', country: 'Deutschland', cc: 'DE', lat: 49.2354, lon: 6.9965, tz: 'Europe/Berlin' };
const launch = async (args = []) => {
  const o = { args };
  try { return await chromium.launch({ ...o, channel: process.env.BROWSER_CHANNEL || 'chrome' }); } catch { return chromium.launch(o); }
};
const browser = await launch(['--autoplay-policy=no-user-gesture-required']);
let users = 0;

async function open({ phone = 'iphone', at, settings = {}, view = 'heute', perm = 'granted', standalone = true, query = '' } = {}) {
  const ctx = await browser.newContext({ ...PHONES[phone], locale: 'de-DE', timezoneId: 'Europe/Berlin', serviceWorkers: 'block' });
  const page = await ctx.newPage(), errors = [];
  page.setDefaultTimeout(8000);
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|ERR_/.test(m.text())) errors.push(m.text().slice(0, 300)); });
  await page.route(/islamweb|archive\.org|open-meteo|openstreetmap/, (r) => r.abort());
  await page.clock.install({ time: at });
  const k = phoneKeys(), id = `ui-${++users}`;
  await page.addInitScript(([loc, extra, perm, standalone, endpoint, keys]) => {
    if (!localStorage.getItem('athan.settings.v1')) localStorage.setItem('athan.settings.v1', JSON.stringify({ v: 4, ...(loc ? { location: loc } : {}), ...extra }));
    if (standalone) Object.defineProperty(navigator, 'standalone', { value: true });
    window.__perm = perm; window.__notes = []; window.__sub = 1;
    Object.defineProperty(Notification, 'permission', { get: () => window.__perm });
    Notification.requestPermission = async () => (window.__perm = 'granted');
    const sub = () => ({ endpoint: `${endpoint}-${window.__sub}`, options: {}, toJSON() { return { endpoint: this.endpoint, keys }; }, unsubscribe: async () => { window.__sub++; return true; } });
    const reg = { pushManager: { getSubscription: async () => sub(), subscribe: async () => sub() }, update: async () => {}, showNotification: async (t, o) => { window.__notes.push([t, o]); } };
    const sw = Object.assign(new EventTarget(), { register: async () => reg, getRegistration: async () => reg, ready: Promise.resolve(reg), controller: null, startMessages() {} });
    Object.defineProperty(navigator, 'serviceWorker', { get: () => sw });
    // Tonsperre wie auf dem iPhone: ein <audio> darf erst spielen, nachdem es direkt in einer Berührung gestartet wurde
    const free = new WeakSet(), channel = new MessageChannel(), play = HTMLMediaElement.prototype.play;
    let touching = false;
    channel.port1.onmessage = () => { touching = false; };
    for (const ev of ['touchend', 'click', 'keydown']) window.addEventListener(ev, (e) => { if (e.isTrusted) { touching = true; channel.port2.postMessage(0); } }, true);
    HTMLMediaElement.prototype.play = function () {
      if (touching) free.add(this);
      return free.has(this) ? play.call(this) : Promise.reject(new DOMException('Berührung nötig', 'NotAllowedError'));
    };
    window.__sw = (data) => sw.dispatchEvent(Object.assign(new Event('message'), { data }));
  }, [settings === null ? null : place, settings || {}, perm, standalone && phone !== 'computer', `https://push.test/${id}`, k.keys]);
  await page.goto(`${URL0}${query}#${view}`);
  await page.waitForFunction(() => document.querySelector('#nextName').textContent !== 'Athan', null, { timeout: 10000 });
  await sleep(250);
  const a = {
    page, errors, id,
    run: async (ms) => { await page.clock.runFor(ms); await sleep(60); },
    phase: () => page.evaluate(() => (document.querySelector('#athanOverlay').hidden ? (document.querySelector('#athanMini').hidden ? '-' : 'leiste') : document.querySelector('#athanOverlay').dataset.phase)),
    until: async (want, ms = 6000) => { const t = Date.now(); let p; while ((p = await a.phase()) !== want && Date.now() - t < ms) { await page.clock.runFor(100); await sleep(50); } return p; },
    sound: () => page.evaluate(async () => { const { player } = await import('/js/athan.js'); return player.current ? `${player.current.kind}:${player.current.id}` : '-'; }),
    text: (s) => page.textContent(s),
    done: async (name) => { ok(`${name}: keine Fehler im Browser`, errors.length === 0, errors.join(' | ')); await ctx.close(); },
  };
  return a;
}
const day = (y, m, d) => computeDay({ y, m, d }, place, { method: 'MWL' });
const t = day(2026, 12, 28), MIN = 60000;
// Uhr für Prüfungen mit dem Server: jetzt, aber nie um eine Gebetszeit herum – sonst liegt der Athan-Bildschirm über den Knöpfen
const shift = (() => { for (let s = 0; ; s += 5 * MIN) { const x = Date.now() + s; if (!upcomingEvents(place, { method: 'MWL' }, x - 3 * MIN, 1).some((e) => e.at < x + 5 * MIN)) return s; } })();
const now = () => Date.now() + shift;
object.clock = now;

// ---------------- Prüfungen ----------------
const tests = {
  async 'Gebetszeit bei offener App'() {
    const a = await open({ at: t.maghrib - 20000 });
    await a.page.tap('#nextLabel'); // eine Berührung gibt den Ton frei
    await sleep(200);
    ok('Vorher ruhig', (await a.phase()) === '-');
    await a.run(21000);
    ok('Athan-Bildschirm mit Ton', (await a.until('athan')) === 'athan' && (await a.sound()) === 'athan:makkah_mulla' && (await a.text('#ovName')) === 'Maghrib', await a.sound());
    ok('Danach die Dua, groß angezeigt', (await a.until('dua')) === 'dua' && (await a.sound()) === 'dua:dua' && (await a.page.isVisible('#ovDua')) && !(await a.page.isVisible('#ovName')));
    ok('Nach der Dua zurück zur Übersicht', (await a.until('-')) === '-');
    await a.run(60000);
    ok('Kommt nicht noch einmal', (await a.phase()) === '-');
    await a.page.evaluate((at) => window.__sw({ type: 'athan', prayer: 'maghrib', at }), t.maghrib);
    ok('Auch nicht durch die Mitteilung vom Server', (await a.phase()) === '-');
    await a.page.reload(); await sleep(400); await a.run(1500);
    ok('Auch nicht nach Neustart der App', (await a.phase()) === '-');
    ok('iPhone: die App zeigt keine eigene Mitteilung', (await a.page.evaluate(() => window.__notes.length)) === 0);
    await a.done('Gebetszeit');
  },
  async 'Zurück zur Übersicht, stoppen'() {
    const a = await open({ at: t.asr + 5 * MIN, view: 'einstellungen' });
    await a.page.tap('#athanTest'); await a.until('athan');
    await a.page.tap('#ovBack');
    ok('Läuft in der Leiste weiter, Übersicht offen', (await a.phase()) === 'leiste' && (await a.sound()).startsWith('athan') && a.page.url().endsWith('#heute'));
    ok('Dua folgt auch dort', await (async () => { for (let i = 0; i < 60; i++) { if ((await a.sound()) === 'dua:dua') return (await a.phase()) === 'leiste'; await a.run(50); } return false; })());
    await a.page.tap('#miniMain');
    ok('Stoppen beendet alles', (await a.phase()) === '-' && (await a.sound()) === '-');
    await a.page.evaluate(() => { location.hash = '#einstellungen'; });
    await a.page.tap('#athanTest'); await a.until('athan'); await a.page.tap('#ovMain'); await a.run(3000); await sleep(1500);
    ok('Athan gestoppt: keine Dua danach', (await a.phase()) === '-' && (await a.sound()) === '-');
    await a.page.tap('#athanTest'); await a.until('athan'); await a.page.tap('#ovClose');
    ok('✕ schließt ebenfalls', (await a.phase()) === 'leiste');
    await a.done('Übersicht');
  },
  async 'Mitteilung angetippt'() {
    // gleich nach dem Gebet, App war zu: der Browser verlangt eine Berührung
    let a = await open({ at: t.maghrib + 2 * MIN, query: `?athan=maghrib&at=${t.maghrib}` });
    ok('Kurz danach: „Athan abspielen“', (await a.until('ready')) === 'ready' && (await a.text('#ovMain')).includes('Athan abspielen'));
    ok('Adresse aufgeräumt', !a.page.url().includes('athan='));
    await a.page.tap('#ovMain');
    ok('Antippen spielt', (await a.until('athan')) === 'athan' && (await a.sound()) === 'athan:makkah_mulla');
    await a.page.tap('#ovMain'); await a.done('Antippen');
    // eine Viertelstunde nach dem Gebet angetippt, nichts gedrückt: bleibt zehn Minuten stehen und räumt sich dann weg
    a = await open({ at: t.maghrib + 15 * MIN, query: `?athan=maghrib&at=${t.maghrib}` });
    await a.until('ready'); await a.run(5000);
    ok('Eine Viertelstunde später: „Athan abspielen“ bleibt stehen', (await a.phase()) === 'ready');
    await a.page.clock.fastForward(11 * MIN); await a.run(1500);
    ok('Nach zehn Minuten verschwindet er von selbst', (await a.phase()) === '-');
    await a.done('Gewartet');
    a = await open({ at: t.maghrib + 2 * MIN, query: `?athan=maghrib&at=${t.maghrib}` });
    await a.until('ready'); await a.page.tap('#ovBack');
    ok('Zur Übersicht ohne abzuspielen', (await a.phase()) === '-' && (await a.page.isVisible('#times')));
    // eine Stunde später: gleich die Übersicht (früher blieb man auf dem Mekka-Bild hängen)
    await a.page.evaluate((at) => window.__sw({ type: 'athan', tap: true, prayer: 'asr', at }), t.asr);
    ok('Alte Mitteilung angetippt: nur die Übersicht', (await a.phase()) === '-');
    await a.page.evaluate((at) => window.__sw({ type: 'athan', prayer: 'asr', at }), t.asr);
    ok('Verspätete Nachricht (App war eingefroren): nichts', (await a.phase()) === '-');
    await a.done('Alte Mitteilung');
    a = await open({ at: t.maghrib + 65 * MIN, query: `?athan=maghrib&at=${t.maghrib}` });
    ok('Eine Stunde später geöffnet: Übersicht', (await a.phase()) === '-' && (await a.text('#nextName')) === 'Isha');
    await a.done('Eine Stunde später');
  },
  async 'Dua-Einstellungen'() {
    let a = await open({ at: t.asr + 5 * MIN, view: 'einstellungen', settings: { duaAfterAthan: false } });
    ok('Schalter aus', !(await a.page.isChecked('#duaAfterAthan')));
    await a.page.tap('#athanTest'); await a.until('athan');
    ok('Ausgeschaltet: nach dem Athan ist Schluss', (await a.until('-')) === '-' && (await a.sound()) === '-');
    await a.page.tap('#duaAfterAthan');
    await a.page.tap('#duaPlay'); await sleep(200);
    ok('Dua anhören, noch einmal tippen stoppt', (await a.sound()) === 'preview:dua' && (await a.text('#duaPlay')).includes('Stoppen'));
    await a.page.tap('#duaPlay');
    ok('Gestoppt', (await a.sound()) === '-');
    await a.done('Schalter');
    a = await open({ at: t.asr + 5 * MIN, view: 'einstellungen', settings: { voice: 'chime' } });
    await a.page.tap('#athanTest'); await a.until('athan'); await a.run(9000);
    ok('Nach dem Gong keine Dua', (await a.until('-')) === '-');
    await a.done('Gong');
    voices = false;
    a = await open({ at: t.asr + 5 * MIN, view: 'einstellungen', settings: { voice: 'husary' } });
    await a.page.tap('#athanTest'); await a.run(300); await sleep(500);
    ok('Aufnahme nicht erreichbar: Gong als Ersatz', (await a.sound()) === 'athan:chime');
    voices = true;
    await a.done('Ohne Internet');
  },
  async 'Alte Einstellungen'() {
    const a = await open({ at: t.asr + 5 * MIN, view: 'einstellungen', settings: { v: 3, duaAfterAthan: false, voice: 'quds', bark: { key: '', critical: false } } });
    ok('Version 1.10: Dua wird eingeschaltet, Rest bleibt', (await a.page.isChecked('#duaAfterAthan')) && (await a.text('#voiceName')) === 'Athan von al-Quds');
    await a.done('Alte Einstellungen');
  },
  async 'Mitteilungen'() {
    const a = await open({ at: now(), view: 'einstellungen', perm: 'default' });
    ok('Noch nicht erlaubt: Knopf da', (await a.text('#nsTitle')) === 'Noch nicht erlaubt' && (await a.page.isVisible('#notifyEnable')));
    await a.page.tap('#notifyEnable'); await sleep(500);
    ok('Erlaubt: aktiv, nächste Mitteilung steht da', (await a.text('#nsTitle')).startsWith('Aktiv') && /^Nächste: \S+, (heute|morgen) um \d\d:\d\d/.test(await a.text('#nsText')), await a.text('#nsText'));
    const mine = () => object.all().find((s) => s.subscription.endpoint.includes(a.id));
    ok('Server kennt Gerät, Ort und Töne', mine()?.settings.location.name === 'Saarbrücken' && /^[0-9a-f]{32}$/.test(mine().device) && mine().settings.sound.ramadanFajr === 'mishary_fajr');
    const token = await a.page.evaluate(() => localStorage.getItem('athan.widget'));
    ok('Widget-Kennung bekannt', (await (await realFetch(`${URL0}api/widget?id=${token}`)).json()).name === 'Saarbrücken');
    ok('Kein Hinweis auf „Nur dieses Gerät“', !(await a.page.content()).includes('Nur dieses Gerät'));
    await a.page.click('input[name="mode-asr"][value="notify"]'); await a.run(800); await sleep(300);
    ok('Änderung kommt beim Server an', mine().settings.modes.asr === 'notify');
    await a.page.tap('#notifyTest'); await sleep(400); await a.run(600);
    ok('Test: Countdown läuft', /Kommt in \d+ s/.test(await a.text('#notifyTest')), await a.text('#notifyTest'));
    // Abo beim Push-Dienst erloschen → App holt selbst ein neues
    object.drop(mine().id, true);
    await a.page.evaluate(async () => { const m = await import('/js/settings.js'); await m.syncNow(); });
    ok('Erloschenes Abo: automatisch erneuert', mine()?.subscription.endpoint.endsWith('-2') && (await a.text('#nsTitle')).startsWith('Aktiv'));
    await a.done('Mitteilungen');
    const s = await open({ at: now(), view: 'einstellungen', perm: 'default', standalone: false });
    ok('Safari ohne Installation: Anleitung', (await s.text('#nsTitle')).includes('Home-Bildschirm'));
    await s.done('Safari');
  },
  async 'Zwei Handys mit derselben Kennung'() {
    // eins wurde aus der Sicherung des anderen eingerichtet: früher hätte immer nur eins Mitteilungen bekommen
    const a = await open({ at: t.asr + 5 * MIN, view: 'einstellungen' });
    await a.run(800); await sleep(400);
    const device = () => a.page.evaluate(() => localStorage.getItem('athan.device')), before = await device();
    const mine = () => object.all().filter((s) => s.subscription.endpoint.includes(a.id) || s.subscription.endpoint.endsWith('/klon'));
    await realFetch(`${URL0}api/subscribe`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ device: before, subscription: { endpoint: 'https://push.test/klon', keys: phoneKeys().keys }, settings: { location: place, calc: { method: 'MWL' }, modes: { maghrib: 'athan' } } }) });
    ok('Vorher verdrängt', mine().length === 1);
    await a.page.selectOption('#preReminder', '10'); await a.run(800); await sleep(400);
    const now = await device();
    ok('Eigene Kennung geholt, beide angemeldet', now !== before && /^[0-9a-f]{32}$/.test(now) && mine().length === 2 && mine().some((s) => s.device === now) && mine().some((s) => s.device === before));
    await a.done('Gleiche Kennung');
  },
  async 'Auswahl pro Gebet'() {
    const a = await open({ at: t.asr + 5 * MIN });
    await a.page.tap('.time-row:nth-child(5) .t-mode');
    ok('Tippen öffnet die Auswahl', (await a.page.isVisible('#modeSheet')) && (await a.text('#modeTitle')) === 'Maghrib');
    await a.page.tap('#modeList [data-mode="off"]');
    ok('Gewählt und geschlossen', !(await a.page.isVisible('#modeSheet')) && (await a.page.getAttribute('.time-row:nth-child(5) .t-mode', 'data-mode')) === 'off');
    await a.page.tap('.time-row:nth-child(2) .t-mode');
    ok('Sonnenaufgang: ohne Athan', (await a.page.locator('#modeList .choice').count()) === 2);
    await a.page.tap('#modeSheet [data-close]');
    await a.page.clock.fastForward(t.maghrib - t.asr - 5 * MIN - 10000); await a.run(20000);
    ok('Ausgeschaltet: Maghrib bleibt still', (await a.phase()) === '-');
    await a.done('Auswahl');
  },
  async 'Stimme wählen'() {
    const a = await open({ at: t.asr + 5 * MIN, view: 'einstellungen' });
    await a.page.tap('#voiceChange');
    await a.page.tap('#voiceGroups [data-group="egypt"]');
    await a.page.tap('#voices [data-voice="husary"]'); await sleep(250);
    ok('Hörprobe', (await a.sound()) === 'preview:husary' && (await a.page.getAttribute('#voices [data-voice="husary"]', 'class')).includes('playing'));
    await a.page.click('#v-husary', { force: true });
    await a.page.tap('#voiceSheet [data-close]');
    ok('Übernommen, Hörprobe aus', (await a.text('#voiceName')) === 'Mahmoud Khalil Al-Husary' && (await a.sound()) === '-');
    ok('Fajr passt sich an', (await a.page.evaluate(() => document.querySelector('#fajrVoice').selectedOptions[0].textContent)) === 'Passend (Kairo)');
    await a.done('Stimme');
  },
  async 'iPhone mit Bark'() {
    const key = 'Ui4Fq9Lm2Zx8Vb4Np6Tr1Y';
    const a = await open({ at: now(), view: 'einstellungen' });
    await a.page.fill('#barkKey', `https://api.day.app/${key}/Text`);
    await a.page.tap('#barkSave'); await sleep(700);
    ok('Verbunden', (await a.text('#bsTitle')) === 'Bark ist verbunden' && (await a.page.isVisible('#barkActions')) && !(await a.page.isVisible('#barkKey')));
    await a.page.tap('#barkCritical'); await a.run(800); await sleep(300);
    ok('Auch bei Lautlos: Lautstärke wählbar und beim Server', (await a.page.isVisible('#barkVol')) && object.all().find((s) => s.settings.bark?.key === key)?.settings.bark.critical === true);
    ok('Danach die Dua: zunächst aus', !(await a.page.isChecked('#barkDua')) && object.all().find((s) => s.settings.bark?.key === key)?.settings.bark.dua === false);
    await a.page.tap('#barkDua'); await a.run(800); await sleep(300);
    ok('… eingeschaltet, beim Server angekommen', (await a.page.isChecked('#barkDua')) && object.all().find((s) => s.settings.bark?.key === key)?.settings.bark.dua === true);
    // zweites Handy mit demselben Schlüssel
    const b = await open({ at: now(), view: 'einstellungen' });
    await b.page.fill('#barkKey', key); await b.page.tap('#barkSave'); await sleep(700);
    ok('Zweites Handy: Nachfrage statt stiller Übernahme', (await b.text('#bsTitle')).includes('gehört schon') && (await b.page.isVisible('#barkTakeover')));
    await b.page.tap('#barkTakeover'); await sleep(700);
    ok('Nach der Bestätigung verbunden', (await b.text('#bsTitle')) === 'Bark ist verbunden');
    await b.page.tap('#barkRemove'); await b.run(800); await sleep(300);
    ok('Trennen', (await b.page.isVisible('#barkKey')) && !object.all().some((s) => s.settings.bark?.key === key));
    await b.done('Zweites Handy'); await a.done('Bark');
    // zur Gebetszeit läutet Bark – die App legt keinen zweiten Athan darüber
    const c = await open({ at: t.maghrib - 5000, settings: { bark: { key: 'Zz4Fq9Lm2Zx8Vb4Np6Tr1Y' } } });
    await c.page.tap('#nextLabel'); await sleep(400); await c.run(7000);
    ok('Gebetszeit: App bleibt still, Knopf für den ganzen Athan', (await c.phase()) === 'bark' && (await c.sound()) === '-' && (await c.text('#ovMain')).includes('Ganzen Athan'));
    await c.page.tap('#ovMain');
    ok('Auf Wunsch der ganze Athan', (await c.until('athan')) === 'athan');
    await c.done('Bark zur Gebetszeit');
  },
  async 'Ramadan'() {
    const r = day(2027, 2, 20);
    const a = await open({ at: r.fajr - 5000 });
    ok('Violettes Design, Laterne als Logo, Suhoor und Iftar', await a.page.evaluate(() => document.documentElement.classList.contains('ramadan') && [...document.querySelectorAll('.brand-logo')].every((i) => i.src.includes('icon-ramadan')) && document.querySelector('link[rel=icon]').href.includes('ramadan') && !document.querySelector('#ramadanBar').hidden));
    await a.page.tap('#nextLabel'); await sleep(300); await a.run(6000); await a.until('athan');
    ok('Fajr: Mishary mit Dua', (await a.sound()) === 'athan:mishary_fajr' && (await a.text('#ovRamadan')).startsWith('Ramadan, Tag 13'));
    ok('Dua steckt schon in der Aufnahme: keine zweite', (await a.until('-')) === '-' && (await a.sound()) === '-');
    await a.done('Ramadan');
    const card = async (iso) => { const x = await open({ at: Date.parse(iso), view: 'monat' }); await sleep(100); const v = (await x.page.isVisible('#ramadanCard')) ? await x.text('#rcTitle') : 'weg'; await x.done(`Monat ${iso.slice(0, 10)}`); return v; };
    ok('Karte Ramadan 1448: jetzt und im Ramadan', (await card('2026-12-28T15:00:00+01:00')) === 'Ramadan 1448' && (await card('2027-02-20T15:00:00+01:00')) === 'Ramadan 1448');
    ok('Danach weg, ab einem Monat vor 1449 wieder da', (await card('2027-03-20T15:00:00+01:00')) === 'weg' && (await card('2027-12-20T15:00:00+01:00')) === 'weg' && (await card('2028-01-02T15:00:00+01:00')) === 'Ramadan 1449');
  },
  async 'Alle Ansichten, alle Geräte'() {
    for (const phone of Object.keys(PHONES)) {
      const a = await open({ phone, at: t.asr + 5 * MIN });
      for (const v of ['qibla', 'monat', 'einstellungen', 'heute']) {
        await a.page.click(`.nav [data-tab="${v}"]`); await a.run(200);
        const wide = await a.page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
        if (wide > 0 || !(await a.page.isVisible(`[data-view="${v}"]`))) ok(`${phone} ${v}: passt`, false, `${wide}px zu breit`);
      }
      ok(`${phone}: alle Ansichten passen, Monat mit 31 Tagen`, (await a.page.locator('#monthTable tbody tr').count()) === 31);
      await a.done(phone);
    }
    const w = await open({ at: t.asr, settings: null });
    ok('Neu: „Wo betest du?“', (await w.text('#nextName')) === 'Wo betest du?' && (await w.page.isVisible('#obGps')) && !(await w.page.isVisible('#times')));
    await w.page.tap('#obSearch'); await w.run(200);
    ok('Stadt suchen führt zum Ort', (await w.page.evaluate(() => document.activeElement.id)) === 'citySearch');
    await w.done('Willkommen');
  },
  async 'Neue Version'() {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'athan-web-'));
    fs.cpSync(WEB, dir, { recursive: true });
    fs.writeFileSync(`${dir}/js/state.js`, fs.readFileSync(`${dir}/js/state.js`, 'utf8').replace("de: 'Abendgebet'", "de: 'NEU'"));
    execFileSync(process.execPath, [fileURLToPath(new URL('../scripts/build.mjs', import.meta.url)), dir], { stdio: 'ignore' });
    const ctx = await browser.newContext({ ...PHONES.android, locale: 'de-DE', timezoneId: 'Europe/Berlin' });
    const page = await ctx.newPage(), errors = []; page.on('pageerror', (e) => errors.push(e.message));
    await page.addInitScript((l) => { if (!localStorage.getItem('athan.settings.v1')) localStorage.setItem('athan.settings.v1', JSON.stringify({ v: 4, location: l })); }, place);
    const build = () => page.getAttribute('meta[name="athan-build"]', 'content');
    await page.goto(URL0); await page.waitForFunction(() => navigator.serviceWorker.controller, null, { timeout: 15000 });
    const one = await build();
    web = assets(dir);
    await page.reload(); await page.waitForSelector('.time-row');
    ok('Öffnet sofort aus dem Speicher', (await build()) === one);
    await page.waitForFunction((b) => document.querySelector('meta[name="athan-build"]').content !== b, one, { timeout: 25000 }).catch(() => {});
    await page.waitForSelector('.time-row');
    ok('Lädt die neue Version von selbst, vollständig', (await build()) !== one && (await page.textContent('#times')).includes('NEU'));
    await ctx.setOffline(true); await page.reload(); await page.waitForSelector('.time-row');
    ok('Startet auch ohne Internet', (await page.textContent('#times')).includes('NEU') && errors.length === 0, errors.join(' | '));
    web = assets(WEB); await ctx.close(); fs.rmSync(dir, { recursive: true, force: true });
  },
};

const only = process.argv.slice(2);
for (const [name, run] of Object.entries(tests)) {
  if (only.length && !only.some((o) => name.toLowerCase().includes(o.toLowerCase()))) continue;
  const t0 = Date.now();
  try { log(name); await run(); } catch (e) { failed++; log(`  ✗ abgebrochen: ${e.message.split('\n')[0]}`); }
  if (process.env.TIMES) log(`  (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
}
await browser.close(); server.close();
log(failed ? `\n${failed} Prüfung(en) der Oberfläche fehlgeschlagen` : '\nOberfläche: alle Prüfungen bestanden');
process.exit(failed ? 1 : 0);
