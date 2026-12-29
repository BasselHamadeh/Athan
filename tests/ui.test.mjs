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
import { computeDay, qiblaBearing, upcomingEvents } from '../web/js/praytimes.js';
import { declination } from '../web/js/magnet.js';
import { sunPosition } from '../web/js/sonne.js';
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
  if (/islamic\.network|everyayah/.test(String(u))) return voices ? new Response(wav) : new Response('', { status: 503 });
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
  if (p.startsWith('/audio/') && p !== '/audio/gebet.mp3') { if (!voices && !p.includes('dua')) { res.writeHead(502); return res.end(); } res.writeHead(200, { 'Content-Type': 'audio/wav', 'Content-Length': wav.length }); return res.end(wav); }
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
  kurz: null, // iPhone beim Öffnen vom Startbildschirm: iOS zeigt erst eine Statusleiste zu wenig (unten gesetzt)
  android: { viewport: { width: 412, height: 915 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36' },
  computer: { viewport: { width: 1180, height: 780 } },
};
PHONES.kurz = { ...PHONES.iphone, viewport: { width: 393, height: 793 }, screen: { width: 393, height: 852 } };
const place = { name: 'Saarbrücken', region: 'Saarland', country: 'Deutschland', cc: 'DE', lat: 49.2354, lon: 6.9965, tz: 'Europe/Berlin' };
const launch = async (args = []) => {
  const o = { args, env: { ...process.env, LC_ALL: 'C.UTF-8' } }; // Umlaute in Dateinamen
  try { return await chromium.launch({ ...o, channel: process.env.BROWSER_CHANNEL || 'chrome' }); } catch { return chromium.launch(o); }
};
const browser = await launch(['--autoplay-policy=no-user-gesture-required']);
let users = 0;

// Kompass-Erlaubnis wie in WebKit: ohne Berührung keine Nachfrage, danach gilt die Antwort, bis die App ganz geschlossen wird
const webkitCompass = () => {
  let tap = false; const end = new MessageChannel(); end.port1.onmessage = () => { tap = false; };
  addEventListener('click', () => { tap = true; end.port2.postMessage(0); }, true);
  if (window.DeviceOrientationEvent) DeviceOrientationEvent.requestPermission = async () => {
    const s = sessionStorage;
    if (s.answer) return s.answer;
    if (!tap) throw new DOMException('', 'NotAllowedError');
    s.asked = (+s.asked || 0) + 1;
    if (window.__open) await new Promise((r) => { window.__close = r; }); // Apples Fenster bleibt offen, bis jemand antwortet
    return (s.answer = window.__no ? 'denied' : 'granted');
  };
};
async function open({ phone = 'iphone', locale = 'de-DE', at, settings = {}, view = 'heute', perm = 'granted', standalone = true, query = '', init = null } = {}) {
  const ctx = await browser.newContext({ ...PHONES[phone], locale, timezoneId: 'Europe/Berlin', serviceWorkers: 'block' });
  const page = await ctx.newPage(), errors = [];
  page.setDefaultTimeout(8000);
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|ERR_/.test(m.text())) errors.push(m.text().slice(0, 300)); });
  await page.route(/islamweb|archive\.org|open-meteo|openstreetmap/, (r) => r.abort());
  await page.clock.install({ time: at });
  const k = phoneKeys(), id = `ui-${++users}`;
  if (!['android', 'computer'].includes(phone)) await page.addInitScript(webkitCompass);
  await page.addInitScript(([loc, extra, perm, standalone, endpoint, keys]) => {
    if (extra !== 'neu' && !localStorage.getItem('athan.settings.v1')) localStorage.setItem('athan.settings.v1', JSON.stringify({ v: 5, ...(loc ? { location: loc } : {}), ...extra }));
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
  }, [settings === null || settings === 'neu' ? null : place, settings || {}, perm, standalone && phone !== 'computer', `https://push.test/${id}`, k.keys]);
  if (init) await page.addInitScript(init);
  await page.goto(`${URL0}${query}#${view}`);
  await page.waitForFunction(() => document.querySelector('#nextName').textContent !== 'Athan' && document.body.classList.contains('ready'), null, { timeout: 10000 });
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
    const a = await open({ at: t.asr + 5 * MIN, view: 'einstellungen/athan' });
    await a.page.tap('#athanTest'); await a.until('athan');
    await a.page.tap('#ovBack');
    ok('Läuft in der Leiste weiter, Übersicht offen', (await a.phase()) === 'leiste' && (await a.sound()).startsWith('athan') && a.page.url().endsWith('#heute'));
    ok('Dua folgt auch dort', await (async () => { for (let i = 0; i < 60; i++) { if ((await a.sound()) === 'dua:dua') return (await a.phase()) === 'leiste'; await a.run(50); } return false; })());
    await a.page.tap('#miniMain');
    ok('Stoppen beendet alles', (await a.phase()) === '-' && (await a.sound()) === '-');
    await a.page.evaluate(() => { location.hash = '#einstellungen/athan'; });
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
    let a = await open({ at: t.asr + 5 * MIN, view: 'einstellungen/athan', settings: { duaAfterAthan: false } });
    ok('Schalter aus', !(await a.page.isChecked('#duaAfterAthan')));
    await a.page.tap('#athanTest'); await a.until('athan');
    ok('Ausgeschaltet: nach dem Athan ist Schluss', (await a.until('-')) === '-' && (await a.sound()) === '-');
    await a.page.tap('#duaAfterAthan');
    await a.page.tap('[data-set="dua"] > summary'); await a.page.tap('#duaPlay'); await sleep(200);
    ok('Dua anhören, noch einmal tippen stoppt', (await a.sound()) === 'preview:dua' && (await a.text('#duaPlay')).includes('Stoppen'));
    await a.page.tap('#duaPlay');
    ok('Gestoppt', (await a.sound()) === '-');
    await a.done('Schalter');
    a = await open({ at: t.asr + 5 * MIN, view: 'einstellungen/athan', settings: { voice: 'chime' } });
    await a.page.tap('#athanTest'); await a.until('athan'); await a.run(9000);
    ok('Nach dem Gong keine Dua', (await a.until('-')) === '-');
    await a.done('Gong');
    voices = false;
    a = await open({ at: t.asr + 5 * MIN, view: 'einstellungen/athan', settings: { voice: 'husary' } });
    await a.page.tap('#athanTest'); await a.run(300); await sleep(500);
    ok('Aufnahme nicht erreichbar: Gong als Ersatz', (await a.sound()) === 'athan:chime');
    voices = true;
    await a.done('Ohne Internet');
  },
  async 'Alte Einstellungen'() {
    const a = await open({ at: t.asr + 5 * MIN, view: 'einstellungen/athan', settings: { v: 3, duaAfterAthan: false, voice: 'quds', bark: { key: '', critical: false } } });
    ok('Version 1.10: Dua wird eingeschaltet, Rest bleibt', (await a.page.isChecked('#duaAfterAthan')) && (await a.text('#voiceName')) === 'Athan von al-Quds');
    await a.done('Alte Einstellungen');
  },
  async 'Mitteilungen'() {
    const a = await open({ at: now(), view: 'einstellungen/mitteilungen', perm: 'default' });
    ok('Noch nicht erlaubt: Knopf da', (await a.text('#nsTitle')) === 'Noch nicht erlaubt' && (await a.page.isVisible('#notifyEnable')));
    await a.page.tap('#notifyEnable'); await sleep(500);
    ok('Erlaubt: Hinweis und Knopf verschwinden, kein „Aktiv …“', !(await a.page.isVisible('#notifyStatus')) && !(await a.page.isVisible('#notifyEnable')) && !/Aktiv|Zuletzt zugestellt/.test(await a.text('[data-view="einstellungen"]')));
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
    ok('Erloschenes Abo: automatisch erneuert', mine()?.subscription.endpoint.endsWith('-2') && !(await a.page.isVisible('#notifyStatus')));
    // kam die letzte nicht an, steht es da
    await a.page.route('**/api/subscribe', (r) => r.fulfill({ json: { v: 2, ok: true, next: null, last: { key: 'asr:2026-12-28', at: now() - MIN, ok: false } } }));
    await a.page.evaluate(async () => { const m = await import('/js/settings.js'); await m.syncNow(); });
    ok('Letzte Mitteilung kam nicht an: Hinweis', (await a.page.isVisible('#notifyStatus')) && (await a.text('#nsTitle')) === 'Asr kam nicht an', await a.text('#nsTitle'));
    await a.done('Mitteilungen');
    const s = await open({ at: now(), view: 'einstellungen/mitteilungen', perm: 'default', standalone: false });
    ok('Safari ohne Installation: Anleitung', (await s.text('#nsTitle')).includes('Home-Bildschirm'));
    await s.done('Safari');
  },
  async 'Zwei Handys mit derselben Kennung'() {
    // eins wurde aus der Sicherung des anderen eingerichtet: früher hätte immer nur eins Mitteilungen bekommen
    const a = await open({ at: t.asr + 5 * MIN, view: 'einstellungen/mitteilungen' });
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
    await a.page.tap('#times li:nth-child(5) .t-mode');
    ok('Tippen öffnet die Auswahl', (await a.page.isVisible('#modeSheet')) && (await a.text('#modeTitle')) === 'Maghrib');
    await a.page.tap('#modeList [data-mode="off"]');
    ok('Gewählt und geschlossen', !(await a.page.isVisible('#modeSheet')) && (await a.page.getAttribute('#times li:nth-child(5) .t-mode', 'data-mode')) === 'off');
    await a.page.tap('#times li:nth-child(2) .t-mode');
    ok('Sonnenaufgang: ohne Athan', (await a.page.locator('#modeList .choice').count()) === 2);
    await a.page.tap('#modeSheet [data-close]');
    await a.page.clock.fastForward(t.maghrib - t.asr - 5 * MIN - 10000); await a.run(20000);
    ok('Ausgeschaltet: Maghrib bleibt still', (await a.phase()) === '-');
    await a.done('Auswahl');
  },
  async 'Stimme wählen'() {
    const a = await open({ at: t.asr + 5 * MIN, view: 'einstellungen/athan' });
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
    const a = await open({ at: now(), view: 'einstellungen/iphone' });
    await a.page.fill('#barkKey', `https://api.day.app/${key}/Text`);
    await a.page.tap('#barkSave'); await sleep(700);
    ok('Verbunden', (await a.text('#bsTitle')) === 'Bark ist verbunden' && (await a.page.isVisible('#barkActions')) && !(await a.page.isVisible('#barkKey')));
    await a.page.tap('#barkCritical'); await a.run(800); await sleep(300);
    ok('Auch bei Lautlos: Lautstärke wählbar und beim Server', (await a.page.isVisible('#barkVol')) && object.all().find((s) => s.settings.bark?.key === key)?.settings.bark.critical === true);
    ok('Danach die Dua: zunächst aus', !(await a.page.isChecked('#barkDua')) && object.all().find((s) => s.settings.bark?.key === key)?.settings.bark.dua === false);
    await a.page.tap('#barkDua'); await a.run(800); await sleep(300);
    ok('… eingeschaltet, beim Server angekommen', (await a.page.isChecked('#barkDua')) && object.all().find((s) => s.settings.bark?.key === key)?.settings.bark.dua === true);
    // zweites Handy mit demselben Schlüssel
    const b = await open({ at: now(), view: 'einstellungen/iphone' });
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
      for (const v of [...(phone === 'computer' ? [] : ['qibla']), 'beten', 'einstellungen', 'monat', 'heute']) {
        await a.page.click(`.nav [data-tab="${v}"]`); await a.run(200);
        const wide = await a.page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
        if (wide > 0 || !(await a.page.isVisible(`[data-view="${v}"]`))) ok(`${phone} ${v}: passt`, false, `${wide}px zu breit`);
      }
      ok(`${phone}: alle Ansichten passen, Monat mit 31 Tagen`, (await a.page.locator('.cal-day').count()) === 31);
      if (phone === 'computer') {
        await a.page.evaluate(() => { location.hash = '#qibla'; }); await a.run(300);
        ok('Computer: kein Kompass, dafür die Richtung nach der Sonne bei „Beten“', !(await a.page.isVisible('.nav [data-tab="qibla"]')) && (await a.page.isVisible('#qiblaCard')) && (await a.text('#qcDeg')) === '125°, Südost' && /^(Heute|Morgen) um \d\d:\d\d Uhr steht die Sonne genau/.test(await a.text('#qcSun')), await a.text('#qcSun'));
        await a.page.click('.nav [data-tab="einstellungen"]'); await a.run(100);
        ok('Computer: Einstellungen in zwei Spalten', await a.page.evaluate(() => { const [x, y] = [...document.querySelectorAll('.set-col')].map((e) => e.getBoundingClientRect()); return y.left > x.right && Math.abs(x.top - y.top) < 2; }));
      }
      await a.done(phone);
    }
    const w = await open({ at: t.asr, settings: null });
    ok('Neu: „Wo betest du?“', (await w.text('#nextName')) === 'Wo betest du?' && (await w.page.isVisible('#obGps')) && !(await w.page.isVisible('#times')));
    await w.page.tap('#obSearch'); await w.run(200);
    ok('Stadt suchen führt zum Ort', (await w.page.evaluate(() => document.activeElement.id)) === 'citySearch');
    await w.done('Willkommen');
  },
  async 'Einstellungen auf einer Seite'() {
    const a = await open({ at: t.asr + 5 * MIN, view: 'einstellungen' });
    const seen = async (list) => { for (const x of list) if (!(await a.page.isVisible(x))) return x; return ''; };
    ok('Das Wichtige steht direkt da', (await seen(['#modes', '#preReminder', '#notifyTest', '#voiceChange', 'input[name="athanLength"]', '#duaAfterAthan', '#athanTest', '#citySearch', '#gpsBtn', '#method', 'input[name="asr"]'])) === '');
    ok('Selteneres ist zugeklappt, mit dem jetzigen Stand', !(await a.page.isVisible('#adjustGrid')) && !(await a.page.isVisible('#barkKey')) && (await a.text('#sumFajr')) === 'Zum Fajr: Mekka' && (await a.text('#sumShow')) === '24 Stunden, Hidschri wie in Mekka' && (await a.text('#versionLine')).startsWith('Version '));
    for (const [part, id] of [['anpassen', '#adjustGrid'], ['fajr', '#ramadanFajr'], ['dua', '#duaPlay'], ['anzeige', '#hijriAdj'], ['iphone', '#barkKey'], ['widget', '#widgetCopy'], ['info', '#updateCheck']]) {
      await a.page.tap(`[data-set="${part}"] > summary`); await a.run(60);
      if (!(await a.page.isVisible(id)) || (await a.page.evaluate(() => document.documentElement.scrollWidth > innerWidth))) ok(`Aufklappen: ${part}`, false);
    }
    ok('Jeder Teil lässt sich aufklappen und passt', true);
    await a.page.fill('#adj-isha', '3'); await a.page.dispatchEvent('#adj-isha', 'change'); await a.run(100);
    ok('Änderung steht in der Kurzfassung', (await a.text('#sumAdjust')) === 'Isha +3');
    await a.page.tap('.nav [data-tab="heute"]'); await a.page.tap('#placeBtn'); await a.run(300);
    ok('Ort oben antippen führt direkt zur Suche', (await a.page.evaluate(() => document.activeElement.id)) === 'citySearch' && a.page.url().endsWith('/zeiten') && (await a.page.evaluate(() => { const r = document.querySelector('[data-set="zeiten"]').getBoundingClientRect(); return r.top >= 0 && r.top < 60; })));
    await a.page.evaluate(() => { location.hash = '#einstellungen/iphone'; }); await a.run(200);
    ok('Verweis klappt den Teil auf und rollt dorthin', (await a.page.isVisible('#barkKey')) && (await a.page.evaluate(() => { const r = document.querySelector('#cardIphone').getBoundingClientRect(); return r.top >= 0 && r.bottom > 0 && r.top < innerHeight / 2; })));
    await a.done('Einstellungen');
  },
  async 'Monat'() {
    const a = await open({ at: t.asr + 5 * MIN, view: 'monat' });
    const card = () => a.page.evaluate(() => `${document.querySelector('.dc-num').textContent} ${document.querySelector('#dayCard strong').textContent}, ${document.querySelector('#dayCard p span').textContent}`);
    ok('Heute steht groß oben, mit seinen Zeiten', (await card()) === '28 Heute, Montag, 19. Radschab 1448' && (await a.text('.dc-times .next')).trim() === 'Maghrib16:40' && !(await a.page.isVisible('#thisMonth')), await card());
    ok('Kalender beginnt am richtigen Wochentag, heute ist hervorgehoben', (await a.page.evaluate(() => { const g = [...document.querySelector('#calGrid').children]; return g.slice(7).findIndex((x) => x.dataset.day === '1'); })) === 1 && (await a.page.locator('.cal-day').count()) === 31 && (await a.text('.cal-day.today')) === '28');
    ok('Sonst nur zwei Zeilen: keine Tabelle, keine Knöpfe', !(await a.page.isVisible('#monthTable')) && !(await a.page.isVisible('#pngBtn')) && (await a.page.locator('.month-body summary:visible').count()) === 2);
    await a.page.tap('#monthAll > summary'); await sleep(100);
    ok('Auf Wunsch alle Zeiten, heute hervorgehoben', (await a.page.locator('#monthTable tbody tr').count()) === 31 && (await a.text('#monthTable .today th')).startsWith('Mo 28.') && (await a.page.evaluate(() => { const w = document.querySelector('.table-wrap'); return w.scrollWidth <= w.clientWidth; })));
    await a.page.tap('[data-day="11"]');
    ok('Tag antippen zeigt ihn', (await card()) === '11 Freitag, 2. Radschab 1448' && (await a.page.getAttribute('[data-day="11"]', 'aria-pressed')) === 'true' && (await a.text('.dc-times')).includes('Fajr06:20'));
    await a.page.tap('#nextMonth'); ok('Nächster Monat', (await a.text('#month-title')) === 'Januar 2027' && (await card()).startsWith('1 Freitag') && (await a.page.locator('#monthTable .past').count()) === 0);
    await a.page.tap('#thisMonth'); ok('„Heute“ führt zurück', (await a.text('#month-title')) === 'Dezember 2026' && (await card()).startsWith('28 Heute') && !(await a.page.isVisible('#thisMonth')));
    await a.page.clock.fastForward(t.maghrib - t.asr - 4 * MIN); await a.run(1500);
    ok('Nächstes Gebet rückt mit', (await a.text('.dc-times .next')).trim() === 'Isha18:31');
    await a.page.clock.fastForward(Date.parse('2026-12-29T00:01:00+01:00') - t.maghrib); await a.run(1500);
    ok('Nach Mitternacht steht der neue Tag da', (await card()).startsWith('29 Heute, Dienstag') && (await a.text('.cal-day.today')) === '29', await card());
    await a.done('Monat');
    const b = await open({ at: day(2027, 2, 28).asr, view: 'monat', settings: { clock: '12' } });
    ok('Ramadan: Tage markiert, letzte zehn Nächte', (await b.page.locator('.cal-day.ram').count()) === 21 && (await b.text('#dayCard em')) === 'Die letzten zehn Nächte' && (await b.page.evaluate(() => [...document.querySelectorAll('.dc-times li')].every((x) => x.scrollWidth <= x.clientWidth + 1))));
    await b.done('Monat im Ramadan');
  },
  async 'Vorschau'() {
    const init = () => { window.__shared = []; navigator.canShare = () => true; navigator.share = async ({ files }) => { if (window.__cancel) throw new DOMException('', 'AbortError'); window.__shared.push(...files); }; };
    const ready = (a) => a.page.waitForFunction(() => document.querySelector('#pvPage canvas') && !document.querySelector('#pvSave').disabled);
    const file = (a) => a.page.evaluate(async () => { const f = window.__shared.pop(); return f ? `${f.name} ${f.type} ${new TextDecoder().decode((await f.arrayBuffer()).slice(1, 4))}` : '-'; });
    const light = (a, s) => a.page.evaluate((s) => { const c = document.querySelector(s), [r, g, b] = c.getContext('2d').getImageData(c.width * 0.05, c.height * 0.5, 1, 1).data; return (r + g + b) / 3; }, s);
    const a = await open({ at: t.asr + 5 * MIN, view: 'monat', init });
    await a.page.tap('#ramadanCard > summary'); await a.page.waitForFunction(() => document.querySelector('#rcPdf canvas').width > 300);
    ok('Ramadan aufgeklappt: beide Blätter klein zu sehen, dunkel und hell', (await light(a, '#rcPng canvas')) < 60 && (await light(a, '#rcPdf canvas')) > 240, `${await light(a, '#rcPng canvas')} ${await light(a, '#rcPdf canvas')}`);
    await a.page.tap('#rcPng'); await ready(a);
    const fits = () => a.page.evaluate(() => { const b = document.querySelector('#pvBox').getBoundingClientRect(), c = document.querySelector('#pvPage canvas').getBoundingClientRect(), s = document.querySelector('#pvSave').getBoundingClientRect(); return c.width > 250 && c.top >= b.top && c.bottom <= b.bottom && c.left >= 0 && c.right <= innerWidth && s.bottom <= innerHeight; });
    ok('Vorschau: ganzes Blatt zu sehen, Knopf darunter', (await a.text('#pvTitle')) === 'Ramadan 1448' && (await fits()) && (await a.text('#pvSave')) === 'Speichern oder teilen' && !(await a.page.isVisible('#pvShare')));
    const spot = await a.page.evaluate(() => { const c = document.querySelector('#pvPage canvas').getBoundingClientRect(), p = document.querySelector('#pvPage').getBoundingClientRect(); return { x: c.left - p.left + c.width * 0.6, y: c.top - p.top + c.height * 0.5 }; });
    await a.page.tap('#pvPage', { position: spot });
    const mid = await a.page.evaluate(() => { const b = document.querySelector('#pvBox').getBoundingClientRect(), c = document.querySelector('#pvPage canvas').getBoundingClientRect(); return [c.width, (b.left + b.width / 2 - c.left) / c.width, (b.top + b.height / 2 - c.top) / c.height]; });
    ok('Antippen vergrößert genau diese Stelle', mid[0] > 900 && Math.abs(mid[1] - 0.6) < 0.03 && Math.abs(mid[2] - 0.5) < 0.03 && (await a.text('#pvHint')) === 'Antippen zum Verkleinern.', mid.map((x) => x.toFixed(2)).join(' '));
    await a.page.tap('#pvPage'); ok('Noch einmal: wieder das ganze Blatt', await fits());
    await a.page.evaluate(() => { window.__cancel = true; }); await a.page.tap('#pvSave'); await sleep(100);
    ok('Teilen abgebrochen: Vorschau bleibt offen', await a.page.isVisible('#previewSheet'));
    await a.page.evaluate(() => { window.__cancel = false; }); await a.page.tap('#pvSave'); await sleep(100);
    ok('Bild geteilt, Vorschau zu', (await file(a)) === 'Ramadan-1448-Saarbrücken.png image/png PNG' && !(await a.page.isVisible('#previewSheet')));
    await a.page.tap('#rcPdf'); await ready(a);
    ok('PDF: helles Blatt', (await a.page.isChecked('[name="pvKind"][value="pdf"]')) && (await light(a, '#pvPage canvas')) > 240);
    await a.page.tap('.pv-kind label:first-child'); await a.page.waitForFunction(() => { const c = document.querySelector('#pvPage canvas'); return c.getContext('2d').getImageData(60, 900, 1, 1).data[0] < 60; }); await ready(a);
    await a.page.tap('.pv-kind label:last-child'); await sleep(50); await ready(a); await a.page.tap('#pvSave'); await sleep(100);
    ok('Umschalten geht, geteilt wird das PDF', (await file(a)) === 'Ramadan-1448-Saarbrücken.pdf application/pdf PDF');
    await a.page.tap('#monthAll > summary'); await a.page.tap('#pngBtn'); await ready(a);
    ok('Auch der Monat hat eine Vorschau', (await a.text('#pvTitle')) === 'Dezember 2026' && (await fits()));
    await a.page.tap('#previewSheet [data-close]'); await sleep(150); // „close“ meldet der Browser einen Moment später
    ok('Schließen gibt den Speicher frei', (await a.page.locator('#pvPage canvas').count()) === 0);
    await a.done('Vorschau auf dem iPhone');
    const b = await open({ phone: 'android', at: t.asr + 5 * MIN, view: 'monat', init });
    await b.page.tap('#ramadanCard > summary'); await b.page.tap('#rcPng'); await ready(b);
    const [got] = await Promise.all([b.page.waitForEvent('download'), b.page.tap('#pvSave')]);
    await sleep(100);
    ok('Android: speichern mit einem Tipp', got.suggestedFilename() === 'Ramadan-1448-Saarbrücken.png' && (await b.text('#toast')) === 'Bild gespeichert' && !(await b.page.isVisible('#previewSheet')), `${got.suggestedFilename()} ${await b.text('#toast')}`);
    await b.page.tap('#rcPdf'); await ready(b); await b.page.tap('#pvShare'); await sleep(100);
    ok('Android: teilen', (await file(b)).startsWith('Ramadan-1448-Saarbrücken.pdf application/pdf'));
    await b.done('Vorschau auf Android');
    const c = await open({ phone: 'computer', at: t.asr + 5 * MIN, view: 'monat', init });
    await c.page.click('#monthAll > summary'); await c.page.click('#pdfBtn'); await ready(c);
    ok('Computer: PDF speichern', (await c.text('#pvSave')) === 'PDF speichern' && !(await c.page.isVisible('#pvShare')) && (await c.page.evaluate(() => document.querySelector('#pvSave').getBoundingClientRect().bottom < innerHeight)));
    await c.done('Vorschau am Computer');
  },
  async 'Version'() {
    const a = await open({ at: t.isha + 60 * MIN, view: 'einstellungen' });
    const line = async () => (await a.text('#versionLine')).replace(/\d+\.\d+\.\d+/, 'X');
    ok('Erster Start: gerade eben installiert', (await line()) === 'Version X, gerade eben installiert', await line());
    const later = async (min) => { await a.page.clock.fastForward(min * MIN); await a.page.reload(); await a.page.waitForFunction(() => document.body.classList.contains('ready') && document.querySelector('#versionLine').textContent); return line(); };
    ok('Zwei Stunden später', (await later(125)) === 'Version X, vor 2 Stunden installiert', await line());
    await a.page.evaluate(() => localStorage.setItem('athan.installed', localStorage.getItem('athan.installed').replace(/^\w+/, 'aelter')));
    ok('Nach einem Update zählt es neu', (await later(1)) === 'Version X, gerade eben installiert', await line());
    const list = await a.page.evaluate(async () => { const { ago } = await import('/js/settings.js'); return [0.5, 1, 59.9, 60, 1439, 1441, 3 * 1440, 8 * 1440, 40 * 1440, 400 * 1440].map((m) => ago(0, m * 60000)); });
    ok('Verständliche Zeitangaben', list.join(', ') === 'gerade eben, vor 1 Minute, vor 59 Minuten, vor 1 Stunde, vor 23 Stunden, gestern, vor 3 Tagen, letzte Woche, letzten Monat, letztes Jahr', list.join(', '));
    await a.done('Version');
  },
  async 'Beten: Auswahl'() {
    const a = await open({ at: t.isha + 30 * MIN });
    ok('Startseite ohne „beten“ – dafür gibt es den Reiter unten', !/\bbeten\b/i.test(await a.text('[data-view="heute"]')) && !(await a.text('#athanOverlay')).includes('beten'));
    await a.page.tap('.nav [data-tab="beten"]'); await a.page.waitForSelector('.sura-tile');
    const pick = (p) => a.page.click(`input[name="pray"][value="${p}"]`, { force: true }), info = async () => `${await a.text('#prayName')}, ${await a.text('#prayInfo')}`;
    ok('Isha vorgewählt, beide Suren stehen da', (await info()).startsWith('Isha, 4 Rak’a, etwa ') && (await a.page.isChecked('input[value="isha"]')) && (await a.page.locator('.sura-tile').count()) === 2 && !(await a.page.isVisible('#prayHint')) && (await a.text('#prayStart')).trim() === 'Isha beten', await info());
    ok('Vorgabe: kein Athan davor, keine zusätzlichen Pausen', !(await a.page.isChecked('#prayAthan')) && !(await a.page.isChecked('#prayRepeat')) && (await a.page.inputValue('#prayReciter')) === 'alafasy');
    await pick('maghrib'); ok('Maghrib: drei Rak’a, Hinweis aufs Nachholen', (await info()).startsWith('Maghrib, 3 Rak’a') && (await a.text('#prayHint')).includes('vorbei') && (await a.text('#prayRest')).includes('in der 3. Rak’a nur al-Fatiha'));
    await pick('fajr'); ok('Fajr: zwei Rak’a', (await info()).startsWith('Fajr, 2 Rak’a') && !(await a.text('#prayRest')).includes('nur al-Fatiha'));
    await a.page.tap('[data-rakat="0"]');
    ok('Suren zur Auswahl, gewählte markiert', (await a.text('#suraTitle')) === 'Sure für die 1. Rak’a' && (await a.page.isChecked('#s-109')) && (await a.page.locator('#suras .voice').count()) === 23);
    await a.page.tap('[data-hear="108"]'); await sleep(300);
    ok('Sure anhören', (await a.sound()) === 'preview:sura');
    await a.page.tap('label[for="s-114"]'); await sleep(100);
    ok('Übernommen, Hinweis zur Reihenfolge', !(await a.page.isVisible('#suraSheet')) && (await a.text('[data-rakat="0"]')).includes('an-Nas') && (await a.page.isVisible('#orderHint')) && (await a.sound()) === '-');
    await a.page.tap('[data-rakat="1"]'); await a.page.tap('#suras label[for="s-mix"]'); await a.page.reload(); await a.page.waitForSelector('.sura-tile');
    ok('Bleibt gespeichert', (await a.text('[data-rakat="0"]')).includes('an-Nas') && (await a.text('[data-rakat="1"]')).includes('Abwechselnd') && !(await a.page.isVisible('#orderHint')));
    await a.done('Auswahl fürs Gebet');
    const b = await open({ at: t.sunrise + 60 * MIN, view: 'beten' }); await b.page.waitForSelector('.sura-tile');
    ok('Zwischen Sonnenaufgang und Mittag: Dhuhr mit Uhrzeit', (await b.page.isChecked('input[value="dhuhr"]')) && (await b.text('#prayHint')) === 'Dhuhr beginnt erst um 12:34.');
    await b.done('Vormittag');
    const n = await open({ at: t.fajr - 90 * MIN, view: 'beten' }); await n.page.waitForSelector('.sura-tile');
    await n.page.tap('#prayStart'); await n.page.waitForFunction(() => document.querySelector('#prayer').dataset.state === 'run', null, { timeout: 20000 });
    ok('Vor Fajr ist noch Isha dran – auch beim Beginnen', (await n.page.isChecked('input[value="isha"]')) && (await n.text('#prName')) === 'Isha' && (await n.page.locator('#prRakat svg').count()) === 4);
    await n.done('Nachts');
  },
  async 'Beten: Ablauf'() {
    const a = await open({ at: t.maghrib + 5 * MIN, view: 'beten' });
    await a.page.waitForSelector('.sura-tile');
    const state = () => a.page.evaluate(() => (document.querySelector('#prayer').hidden ? '-' : document.querySelector('#prayer').dataset.state)), ready = () => a.page.waitForFunction(() => document.querySelector('#prayer').dataset.state === 'run', null, { timeout: 20000 });
    const look = () => a.page.evaluate(() => `${document.querySelector('#prCount').textContent} ${document.querySelector('#prStep').textContent}`);
    await sleep(300); await a.run(600); await sleep(1500); // auf der Seite wird schon alles vorbereitet
    const t0 = Date.now(); await a.page.tap('#prayStart'); await ready();
    ok('Beginnt sofort', Date.now() - t0 < 1500, `${Date.now() - t0} ms`);
    await sleep(300);
    ok('Kein Athan davor, Ton läuft von selbst', (await a.sound()) === 'pray:pray' && (await look()) === '3 Rak’a Gleich geht es los' && !(await a.page.evaluate(async () => (await import('/js/athan.js')).player.paused)));
    const cues = await a.page.evaluate(async () => { const { inspect } = await import('/js/gebet.js'), x = inspect(); return x.cues.slice(0, 4).map((c) => [c.t, x.steps[c.step].items[c.item].tr]); });
    ok('Nach drei Sekunden der Takbir, gleich danach al-Fatiha', cues[1][0] < 3.5 && cues[1][1] === 'Allahu akbar' && cues[2][1].startsWith('Bismi llah') && cues[2][0] - cues[1][0] < 2.6, cues.map((c) => c[0].toFixed(1)).join(', '));
    // Schlussgruß: von hinten gesehen erst nach rechts, dann nach links
    const face = async (k) => { await a.page.evaluate(async (k) => { const { inspect } = await import('/js/gebet.js'), x = inspect(); inspect(x.cues.findIndex((c) => x.steps[c.step].title === 'Schlussgruß') + k); }, k); await a.run(2500); return a.page.evaluate(() => { const [h, f] = ['.f-hood', 'ellipse.f-skin'].map((s) => document.querySelector(`#prFigure ${s}`)); return [Math.round(f.getAttribute('cx') - h.getAttribute('cx')), document.querySelector('#prDe').textContent].join(' '); }); };
    const greet = [await face(0), await face(1)]; ok('Schlussgruß erst rechts, dann links – auch auf dem Bild', /^[4-9] Kopf nach rechts drehen\.$/.test(greet[0]) && /^-[4-9] Kopf nach links drehen\.$/.test(greet[1]), greet.join(' | '));
    await a.page.evaluate(async () => (await import('/js/gebet.js')).inspect(0)); await a.run(100);
    // Bildschirm für Bildschirm bis zum Ende – muss genau die Folge des Maghrib-Gebets sein
    const seen = [];
    for (let i = 0; i < 40 && (await state()) === 'run'; i++) { seen.push(await look()); await a.page.tap('#prNext'); await sleep(60); }
    const rakat = (n, sura, sit) => [`${n}. Rak’a von 3 al-Fatiha`, ...(sura ? [`${n}. Rak’a von 3 ${sura}`] : []), ...['Verbeugung', 'Aufrichten', 'Erste Niederwerfung', 'Sitzen', 'Zweite Niederwerfung', ...sit].map((x) => `${n}. Rak’a von 3 ${x}`)];
    const want = ['3 Rak’a Gleich geht es los', '1. Rak’a von 3 Beginn', ...rakat(1, 'al-Kafirun', []), ...rakat(2, 'al-Ikhlas', ['Erstes Sitzen']), ...rakat(3, null, ['Letztes Sitzen', 'Schlussgruß'])];
    ok('Maghrib vollständig in der richtigen Reihenfolge', seen.join('|') === want.join('|'), seen.join('|') === want.join('|') ? `${seen.length} Schritte` : seen.find((x, i) => x !== want[i]));
    ok('Nach dem Schlussgruß ist Schluss: ein Satz, auch gesprochen', (await state()) === 'done' && (await a.sound()) === 'pray:pray' && (await a.text('.pr-done .pr-ar')) === 'تَقَبَّلَ اللَّهُ مِنَّا وَمِنْكُمْ' && (await a.page.isVisible('#prFinish')) && (await a.page.locator('#prRakat .done').count()) === 3);
    const said = Date.now(); while ((await a.sound()) !== '-' && Date.now() - said < 8000) await sleep(100);
    ok('Gut drei Sekunden später ist es still', (await a.sound()) === '-' && (await state()) === 'done' && Date.now() - said > 2000, `${((Date.now() - said) / 1000).toFixed(1)} s`);
    await a.page.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await a.page.keyboard.press('ArrowLeft');
    ok('… auch, wenn man die App noch einmal hervorholt', (await state()) === 'done' && (await a.text('#prCount')) === 'Gebet beendet' && (await a.sound()) === '-');
    await a.run(6500); ok('… und von selbst zurück zur Startseite', (await state()) === '-' && a.page.url().endsWith('#heute'));
    await a.page.tap('.nav [data-tab="beten"]');
    // anhalten, zurück, abbrechen
    await a.page.tap('#prayStart'); await ready(); await sleep(200);
    await a.page.tap('#prNext'); await a.page.tap('#prNext'); await a.page.tap('#prPause'); await sleep(300);
    const at = await a.page.evaluate(async () => (await import('/js/athan.js')).player.time); await sleep(300);
    ok('Pause hält Ton und Schritt an', (await a.page.evaluate(async () => (await import('/js/athan.js')).player.time)) === at && (await a.page.getAttribute('#prPause', 'aria-label')) === 'Weiter');
    await a.run(4000); ok('… auch länger', (await a.sound()) === 'pray:pray');
    await a.page.tap('#prPrev'); ok('Schritt zurück', (await look()).endsWith('Beginn'));
    await a.page.tap('#prPause'); await sleep(250); ok('Weiter', !(await a.page.evaluate(async () => (await import('/js/athan.js')).player.paused)));
    await a.page.tap('#prClose'); ok('✕ fragt nach und hält an', (await a.page.isVisible('#endSheet')) && (await a.page.evaluate(async () => (await import('/js/athan.js')).player.paused)));
    await a.page.tap('#endSheet [data-close]'); await sleep(250); ok('Weiterbeten', (await state()) === 'run' && !(await a.page.evaluate(async () => (await import('/js/athan.js')).player.paused)));
    // zur nächsten Gebetszeit fällt kein Athan ins Gebet
    await a.page.clock.fastForward(t.isha - t.maghrib - 5 * MIN - 2000); await a.run(5000);
    ok('Kein Athan mitten im Gebet', (await a.sound()) === 'pray:pray' && (await a.phase()) === '-');
    await a.page.tap('#prClose'); await a.page.tap('#endYes'); ok('Beenden', (await state()) === '-' && (await a.sound()) === '-');
    await a.done('Gebet');
    // Rezitation nicht erreichbar: sagen, was los ist, und ohne Stimme anbieten
    voices = false;
    const b = await open({ at: t.maghrib + 5 * MIN, view: 'beten', settings: { pray: { reciter: 'sudais', suras: ['78', '79'], athan: false } } });
    await b.page.waitForSelector('.sura-tile'); await b.page.tap('#prayStart');
    await b.page.waitForSelector('#prayError:not([hidden])', { timeout: 20000 });
    ok('Ohne Verbindung: Hinweis statt halbem Gebet', await b.page.isVisible('#praySilent') && (await b.page.evaluate(() => document.querySelector('#prayer').hidden)));
    await b.page.tap('#praySilent'); await b.page.waitForFunction(() => document.querySelector('#prayer').dataset.state === 'run', null, { timeout: 20000 });
    ok('Ohne Stimme: Text und Haltung laufen trotzdem', (await b.text('#prStep')) === 'Gleich geht es los' && (await b.sound()) === 'pray:pray');
    await b.page.setViewportSize({ width: 360, height: 740 });
    const cut = await b.page.evaluate(async () => { const { inspect } = await import('/js/gebet.js'), x = inspect(), box = document.querySelector('#prText'), out = []; for (let i = 0; i < x.cues.length; i++) { inspect(i); if (box.scrollHeight > box.clientHeight) out.push(document.querySelector('#prTr').textContent || document.querySelector('#prAr').textContent); } return [x.cues.length, out]; });
    ok('Kleines Handy: jeder Text ganz zu sehen, ohne zu scrollen', cut[0] > 150 && !cut[1].length, cut[1].length ? cut[1].slice(0, 3).join(' | ') : `${cut[0]} Teile`);
    voices = true; await b.done('Ohne Stimme');
    // auf Wunsch: Athan davor und Zeit zum Nachsprechen; Einstellungen aus 1.12.0 werden übernommen, der Athan davor aber abgeschaltet
    const c = await open({ at: t.maghrib + 5 * MIN, view: 'beten', settings: { v: 4, pray: { suras: ['110', '113'], athan: true, hear: 'imam', pace: 'swift', reciter: 'husary' } } });
    await c.page.waitForSelector('.sura-tile');
    ok('Aus 1.12.0: Suren und Rezitator bleiben, Athan davor ist aus', (await c.text('[data-rakat="0"]')).includes('an-Nasr') && (await c.page.inputValue('#prayReciter')) === 'husary' && !(await c.page.isChecked('#prayAthan')), await c.page.inputValue('#prayReciter'));
    await c.page.tap('label:has(#prayAthan)'); await c.page.tap('label:has(#prayRepeat)'); await c.run(500); await c.page.tap('#prayStart'); await c.page.waitForFunction(() => document.querySelector('#prayer').dataset.state === 'run', null, { timeout: 20000 });
    const gap = await c.page.evaluate(async () => { const { inspect } = await import('/js/gebet.js'), x = inspect(), i = x.cues.findIndex((q) => x.steps[q.step].title === 'Verbeugung') + 1; return [x.steps[0].title, x.cues[i + 1].t - x.cues[i].t]; });
    ok('Eingeschaltet: Athan zuerst, Pausen zum Nachsprechen', gap[0] === 'Athan' && gap[1] > 5, gap.join(', '));
    await c.done('Auf Wunsch');
  },
  async 'Volle Höhe auf dem iPhone'() {
    // iOS öffnet die App eine Statusleiste zu kurz und zieht sie erst auf, wenn die Seite höher ist als dieser Ausschnitt.
    // Dort ist 100vh schon der ganze Bildschirm; der Testbrowser kennt den Unterschied nicht, also bekommt er den Wert gesagt.
    const init = () => { const s = new CSSStyleSheet(); s.replaceSync('html.installed:not(.low) { --vh: 852px !important; }'); document.adoptedStyleSheets = [s]; };
    const look = (a) => a.page.evaluate(() => { const n = document.querySelector('.nav'); return `${n.getBoundingClientRect().bottom} ${getComputedStyle(n).opacity} ${document.documentElement.scrollHeight}`; });
    const a = await open({ phone: 'kurz', at: t.asr + 5 * MIN, init });
    ok('Beim Öffnen ist die Seite höher als der Ausschnitt, die Leiste wartet', (await look(a)) === '793 0 852', await look(a));
    await a.page.setViewportSize({ width: 393, height: 852 }); await sleep(500); // das tut iOS daraufhin
    ok('Dann sitzt sie ganz unten', (await look(a)) === '852 1 852', await look(a));
    for (const v of ['monat', 'heute']) { await a.page.tap(`.nav [data-tab="${v}"]`); await a.run(200); }
    ok('Und bleibt dort', (await look(a)) === '852 1 852', await look(a));
    await a.done('Volle Höhe');
    const b = await open({ phone: 'kurz', at: t.asr + 5 * MIN, init });
    await b.run(1000); ok('Tut iOS nichts, wird die Seite deutlich höher', (await look(b)).endsWith(' 1092'), await look(b));
    await b.run(2500); await sleep(400); ok('Hilft auch das nicht: alles passt in den Ausschnitt', (await look(b)) === '793 1 793', await look(b));
    await b.done('Volle Höhe, Notlösung');
    const c = await open({ phone: 'android', at: t.asr + 5 * MIN });
    ok('Android: unverändert', (await look(c)) === '915 1 915', await look(c)); await c.done('Android');
  },
  async 'Qibla fragt beim Antippen'() {
    const q = qiblaBearing(place.lat, place.lon), off = declination(place.lat, place.lon, t.asr);
    const asked = (a) => a.page.evaluate(() => +sessionStorage.asked || 0), on = (a) => a.page.isVisible('#compassBtn');
    const head = async (a, h) => { for (let i = 0; i < 30; i++) { await a.page.evaluate((h) => { const e = new Event('deviceorientation'); e.webkitCompassHeading = h; e.webkitCompassAccuracy = 10; dispatchEvent(e); }, h); await a.page.clock.runFor(40); } await sleep(50); };
    const a = await open({ at: t.asr + 5 * MIN });
    await a.page.evaluate(() => { window.__open = true; });
    ok('Vorher fragt nichts nach', (await asked(a)) === 0);
    await a.page.tap('.nav [data-tab="qibla"]'); await a.run(3000);
    ok('Reiter angetippt: einmal gefragt, darunter bleibt die Seite ruhig', (await asked(a)) === 1 && !(await on(a)) && (await a.text('#qiblaStatus')) === '' && (await a.text('#compassHint')) === '');
    const sun = await a.page.evaluate(() => { const [x, y] = document.querySelector('.dial-sun').getAttribute('transform').match(/[\d.]+/g).map(Number); return ((Math.atan2(x - 160, 160 - y) * 180) / Math.PI + 360) % 360; }), real = sunPosition(t.asr + 5 * MIN, place.lat, place.lon).azimuth;
    ok('Ohne Kompass: Sonne auf der Scheibe, wo sie wirklich steht', Math.abs(sun - real) < 0.5 && /^Ohne Kompass: Dreh dich/.test(await a.text('#qiblaSun')), `${sun.toFixed(1)}° ${real.toFixed(1)}°`);
    ok('Alles passt ohne Scrollen', await a.page.evaluate(() => document.documentElement.scrollHeight === innerHeight && document.querySelector('#qiblaSun').getBoundingClientRect().bottom <= document.querySelector('.nav').getBoundingClientRect().top));
    const top = () => a.page.evaluate(() => Math.round(document.querySelector('.deg').getBoundingClientRect().top)), before = await top();
    await a.page.evaluate(() => { window.__open = false; window.__close(); }); await a.run(200);
    ok('Erlaubt: sucht den Kompass', !(await on(a)) && (await a.text('#qiblaStatus')) === 'Kompass wird gesucht …', await a.text('#qiblaStatus'));
    await head(a, q - off);
    ok('Der Kompass läuft, nichts ist verrutscht', !(await on(a)) && (await a.text('#qiblaStatus')) === 'Du schaust in Richtung Qibla' && (await top()) === before, `${await a.text('#qiblaStatus')}, ${before} ${await top()}`);
    await a.page.tap('#compass'); await a.run(200); ok('Die Scheibe antippen fragt nicht noch einmal', (await asked(a)) === 1 && (await a.text('#qiblaStatus')) === 'Du schaust in Richtung Qibla');
    await head(a, q + 60); await head(a, q); ok('Magnetisch Nord ist nicht echt Nord: 3° Unterschied', /^Dreh dich [34]° nach links$/.test(await a.text('#qiblaStatus')), await a.text('#qiblaStatus'));
    await a.page.tap('.nav [data-tab="heute"]'); await a.run(300); await a.page.tap('.nav [data-tab="qibla"]'); await a.run(300); await head(a, q - off);
    ok('Zurück zur Qibla: läuft weiter', (await asked(a)) === 1 && !(await on(a)) && (await a.text('#qiblaStatus')) === 'Du schaust in Richtung Qibla');
    await a.page.reload(); await a.page.waitForFunction(() => document.body.classList.contains('ready')); await a.run(300); await head(a, q - off);
    ok('Neu geladen, aber nicht geschlossen: läuft ohne Nachfrage', (await asked(a)) === 1 && !(await on(a)) && (await a.text('#qiblaStatus')) === 'Du schaust in Richtung Qibla', await a.text('#qiblaStatus'));
    await a.done('Kompass beim Antippen');
    const b = await open({ at: t.isha + 30 * MIN, view: 'qibla' });
    await b.run(2000); ok('Ohne Antippen hier gelandet: kein Fenster, dafür ein Knopf; nachts keine Sonne', (await asked(b)) === 0 && (await on(b)) && (await b.text('#compassBtn')) === 'Kompass einschalten' && (await b.text('#qiblaStatus')) === '' && !(await b.page.locator('.dial-sun').count()) && /^(Heute|Morgen) um/.test(await b.text('#qiblaSun')));
    await b.page.evaluate(() => { window.__no = true; }); await b.page.tap('#compassBtn'); await b.run(2000);
    ok('Abgelehnt: erklärt, wie es doch geht', (await asked(b)) === 1 && !(await on(b)) && /^Kompass nicht erlaubt/.test(await b.text('#qiblaStatus')));
    await b.page.tap('.nav [data-tab="heute"]'); await b.run(300); await b.page.tap('.nav [data-tab="qibla"]'); await b.run(2000);
    ok('Danach kein zweites Fenster', (await asked(b)) === 1 && !(await on(b)) && /^Kompass nicht erlaubt/.test(await b.text('#qiblaStatus')));
    await b.done('Kompass abgelehnt');
    const c = await open({ at: t.asr + 5 * MIN, settings: { location: null } });
    await c.page.tap('.nav [data-tab="qibla"]'); await c.run(500); ok('Noch kein Ort: erst den Ort wählen, keine Frage', (await asked(c)) === 0 && (await c.page.isVisible('#qiblaEmpty')));
    await c.done('Ohne Ort');
  },
  async 'Qibla spürbar'() {
    const q = qiblaBearing(place.lat, place.lon) - declination(place.lat, place.lon, t.asr); // so meldet es der Sensor: von magnetisch Nord aus
    const turn = async (a, h, n = 30) => { for (let i = 0; i < n; i++) { await a.page.evaluate((h) => { const e = new Event(/Android/.test(navigator.userAgent) ? 'deviceorientationabsolute' : 'deviceorientation'); e.alpha = 360 - h; if (e.type === 'deviceorientation') { e.webkitCompassHeading = h; e.webkitCompassAccuracy = 10; } dispatchEvent(e); }, h); await a.finger?.(); await a.page.clock.runFor(40); } await sleep(50); };
    // Android vibriert, einmal je Treffer
    const an = await open({ phone: 'android', at: t.asr + 5 * MIN, init: () => { window.__buzz = []; Navigator.prototype.vibrate = (x) => { window.__buzz.push(x.join()); return true; }; } });
    await an.page.tap('.nav [data-tab="qibla"]'); await an.run(300);
    await turn(an, q + 60); const before = await an.page.evaluate(() => window.__buzz.length); await turn(an, q); await turn(an, q + 2);
    ok('Android vibriert, sobald die Richtung stimmt, und nur einmal', before === 0 && (await an.page.evaluate(() => window.__buzz.join('|'))) === '70,60,70' && (await an.text('#qiblaStatus')) === 'Du schaust in Richtung Qibla');
    await an.done('Android');
    // iPhone: ein Schalter tickt unter dem ruhenden Finger, wenn er umspringt – hier so ausgewertet wie in WebKit (CheckboxSwitch.cpp)
    const init = () => {
      delete Navigator.prototype.vibrate; window.__ticks = 0; window.__tones = 0;
      Object.defineProperty(HTMLInputElement.prototype, 'switch', { get() { return this.hasAttribute('switch'); } });
      const osc = BaseAudioContext.prototype.createOscillator; BaseAudioContext.prototype.createOscillator = function () { window.__tones++; return osc.call(this); };
      const all = new WeakMap(), x = (el, p) => p.pageX - scrollX - el.getBoundingClientRect().left;
      addEventListener('touchstart', (e) => { const el = e.target; if (!el.matches('input[switch]') || e.targetTouches.length !== 1) return; const s = { p: e.targetTouches[0] }; all.set(el, s); setTimeout(() => { s.start = x(el, s.p); s.on = el.checked; }, 200); });
      addEventListener('touchmove', (e) => {
        const el = e.target, s = all.get(el); if (!s) return; s.p = e.targetTouches[0]; if (s.start === undefined || el.disabled) return;
        const rtl = getComputedStyle(el).direction === 'rtl', thumbLeft = rtl ? !!s.on : !s.on, w = el.offsetWidth, free = w - el.offsetHeight;
        const mid = s.changed ? w / 2 : thumbLeft && s.start > free ? s.start + w * 0.4 : !thumbLeft && s.start < free ? s.start - w * 0.4 : w / 2;
        if ((x(el, s.p) < mid) !== thumbLeft) { s.changed = true; s.on = !s.on; window.__ticks++; }
      });
      addEventListener('touchend', (e) => { const el = e.target, s = all.get(el); if (s && !e.defaultPrevented && !el.disabled && !(s.changed && s.on === el.checked)) window.__ticks += 100; }); // Loslassen schaltet um
    };
    for (const lang of ['de', 'ar']) {
      const a = await open({ at: t.asr + 5 * MIN, init, settings: { lang } });
      const cdp = await a.page.context().newCDPSession(a.page), ticks = () => a.page.evaluate(() => window.__ticks), pos = { x: 130, y: 520 };
      const touch = (type) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [pos] });
      const down = async () => { await touch('touchStart'); pos.x += 25; await touch('touchMove'); let i = 0; a.finger = async () => { pos.x += i++ % 2 ? 1 : -1; await touch('touchMove'); }; }; // ein ruhender Daumen wackelt immer ein wenig
      const up = async () => { a.finger = null; await touch('touchEnd'); await a.run(50); };
      await a.page.tap('.nav [data-tab="qibla"]'); await a.run(300);
      ok(`iPhone (${lang}): Fläche für den Daumen erst mit laufendem Kompass`, !(await a.page.isVisible('#qiblaFeel')));
      await turn(a, q + 60); await down(); await turn(a, q + 60); await turn(a, q + 9);
      ok(`iPhone (${lang}): falsche Richtung bleibt still`, (await ticks()) === 0 && (await a.page.isVisible('#qiblaFeel')) && (await a.page.evaluate(() => window.__tones)) === 0, await ticks());
      await turn(a, q); ok(`iPhone (${lang}): dreimal Ticken und ein Ton, sobald sie stimmt`, (await ticks()) === 3 && (await a.page.evaluate(() => window.__tones)) === 4, `${await ticks()} ${await a.page.evaluate(() => window.__tones)}`);
      await turn(a, q + 1); await up(); ok(`iPhone (${lang}): danach still, auch beim Loslassen`, (await ticks()) === 3, await ticks());
      await down(); await turn(a, q); ok(`iPhone (${lang}): Daumen erst später aufgelegt: tickt auch`, (await ticks()) === 6, await ticks());
      await turn(a, q + 60); await up(); ok(`iPhone (${lang}): Loslassen in falscher Richtung bleibt still`, (await ticks()) === 6, await ticks());
      ok(`iPhone (${lang}): Seite passt, nichts ragt heraus`, await a.page.evaluate(() => document.documentElement.scrollWidth === innerWidth && document.documentElement.scrollHeight === innerHeight));
      await a.done(`iPhone (${lang})`);
    }
  },
  async 'Sprachen'() {
    // jede Ansicht in Englisch und Arabisch: nichts Deutsches bleibt stehen, alles passt
    const german = /[äöüß„]|\b(der|die|das|und|oder|nicht|ist|wird|dein|dich|zum|zur|nach|vor|mit|für|Uhr|Tag|Gebet|Rak’a von|Heute|Monat|Minuten|noch|Stunden)\b/i;
    const names = /\b(Saarbrücken|Saarland|Deutschland|Deutsch|English|Sprache|Language|Athan|Bark|Copy|Custom|Sounds|Scriptable|PDF|MP3|Widget|App|Store|Tanzil|Project|CC|BY|islamweb|net|archive|org|alquran|cloud|hisnmuslim|com|Islamic|Network|EveryAyah|Open|Meteo|OpenStreetMap|SIL|Font|License|Cloudflare|ISNA|JAKIM|UOIF|DUM|UTC|GMT)\b/g;
    for (const lang of ['en', 'ar']) {
      const a = await open({ at: t.asr + 5 * MIN, settings: { lang } });
      // Text und Beschriftungen, die gerade zu sehen sind
      const rest = () => a.page.evaluate(() => {
        const out = [], seen = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden'; };
        const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
        while (walk.nextNode()) { const n = walk.currentNode, p = n.parentElement; if (n.data.trim() && !p.closest('script, style, noscript, symbol, [lang="ar"], [lang="ar-Latn"], .langs, #manTz, .current-loc') && seen(p)) out.push(n.data.trim()); }
        for (const el of document.querySelectorAll('[aria-label], [placeholder], [title]')) if (seen(el) && !el.closest('.langs, .lang-card')) out.push(...['aria-label', 'placeholder', 'title'].map((x) => el.getAttribute(x)).filter(Boolean));
        return out;
      });
      const bad = (list) => list.map((x) => x.replace(names, '')).filter((x) => (lang === 'en' ? german.test(x) : /[A-Za-zäöüß]{2}/.test(x.replace(/#\S+/g, ''))));
      const look = async (where) => { const left = bad(await rest()), wide = await a.page.evaluate(() => document.documentElement.scrollWidth - innerWidth); if (left.length || wide > 0) ok(`${lang} ${where}`, false, `${left.slice(0, 5).join(' | ')} ${wide > 0 ? wide + 'px zu breit' : ''}`); };
      ok(`${lang}: Richtung und Sprache der Seite`, await a.page.evaluate((l) => document.documentElement.lang === l && document.documentElement.dir === (l === 'ar' ? 'rtl' : 'ltr'), lang));
      await look('Heute');
      await a.page.tap('#times li:nth-child(5) .t-mode'); await look('Auswahl'); await a.page.tap('#modeSheet [data-close]');
      for (const v of ['qibla', 'beten', 'monat', 'einstellungen']) {
        await a.page.tap(`.nav [data-tab="${v}"]`); await a.run(300);
        await a.page.evaluate(() => document.querySelectorAll('.view:not([hidden]) details').forEach((d) => { d.open = true; })); await a.run(100); await sleep(100);
        await look(v);
        if (v === 'monat') { await a.page.evaluate(() => document.querySelector('#rcPng').click()); await sleep(400); await look('Vorschau'); await a.page.tap('#pvPage'); await look('Vorschau groß'); await a.page.tap('#previewSheet [data-close]'); }
        if (v === 'beten') { await a.page.waitForSelector('.sura-tile'); await look('beten'); for (const g of ['short', 'long', 'special']) { await a.page.evaluate((g) => { const s = document.querySelector('#suraSheet'); if (!s.open) document.querySelector('.sura-tile').click(); document.querySelector(`#suraGroups [data-group="${g}"]`).click(); }, g); await look(`Suren ${g}`); } await a.page.tap('#suraSheet [data-close]'); }
      }
      await a.page.evaluate(() => document.querySelector('#voiceChange').click());
      for (const g of await a.page.evaluate(() => [...document.querySelectorAll('#voiceGroups [data-group]')].map((x) => x.dataset.group))) { await a.page.evaluate((g) => document.querySelector(`#voiceGroups [data-group="${g}"]`).click(), g); await look(`Stimmen ${g}`); }
      await a.page.tap('#voiceSheet [data-close]');
      // ein ganzes Gebet
      await a.page.evaluate(() => { location.hash = '#beten'; }); await a.run(200); await a.page.tap('#prayStart');
      await a.page.waitForFunction(() => document.querySelector('#prayer').dataset.state === 'run', null, { timeout: 20000 });
      const n = await a.page.evaluate(async () => (await import('/js/gebet.js')).inspect().cues.length);
      const words = new Set();
      for (let i = 0; i < n - 1; i++) for (const x of bad(await a.page.evaluate(async (i) => { (await import('/js/gebet.js')).inspect(i); return ['#prName', '#prCount', '#prStep', '#prTr', '#prDe', '#prN', '#prSoon'].map((s) => document.querySelector(s)).filter((e) => e.offsetParent && !(e.id === 'prTr' && !e.dataset.own && e.lang)).map((e) => e.textContent); }, i))) words.add(x);
      ok(`${lang}: ${n} Teile des Gebets`, words.size === 0, [...words].slice(0, 5).join(' | '));
      await look('Gebet'); await a.page.tap('#prClose'); await look('Beenden?'); await a.page.tap('#endSheet [data-close]');
      await a.page.evaluate(async (i) => (await import('/js/gebet.js')).inspect(i), n - 1); ok(`${lang}: Gebet beendet`, await a.page.isVisible('#prFinish')); await look('Gebet beendet'); await a.page.tap('#prFinish');
      // Athan-Bildschirm und Dua
      await a.page.evaluate(() => { location.hash = '#einstellungen'; }); await a.run(100);
      await a.page.evaluate(() => document.querySelector('#athanTest').click()); await a.until('athan'); await look('Athan'); await a.until('dua'); await look('Dua'); await a.until('-');
      ok(`${lang}: alle Ansichten übersetzt und passend`, true);
      // Bilder zum Speichern entstehen
      const size = await a.page.evaluate(async () => { const e = await import('/js/export.js'); const c = await e.ramadanCanvas({ year: 1448, place: 'X', method: 'Y', range: 'Z', url: 'u', rows: [{ n: 1, day: 'a', date: 'b', fajr: '1', sunrise: '2', dhuhr: '3', asr: '4', maghrib: '5', isha: '6', fast: '7', qadr: true }] }); return c.width; });
      ok(`${lang}: Ramadan-Kalender als Bild`, size === 1984);
      await a.done(lang);
    }
    // umschalten: alles neu, bleibt gewählt, der Server weiß es
    const a = await open({ at: now(), view: 'einstellungen' });
    await a.page.click('#langs input[value="ar"]', { force: true }); await a.page.waitForFunction(() => document.documentElement.lang === 'ar' && document.body.classList.contains('ready'), null, { timeout: 8000 }); await sleep(500); await a.run(500); await sleep(300);
    ok('Umschalten auf Arabisch: Seite von rechts nach links, bleibt bei den Einstellungen', (await a.text('#settings-title')) === 'الإعدادات' && (await a.page.isChecked('#langs input[value="ar"]')) && a.page.url().endsWith('#einstellungen'));
    ok('Mitteilungen kommen auf Arabisch', object.all().find((s) => s.subscription.endpoint.includes(a.id))?.settings.lang === 'ar');
    await a.done('Umschalten');
    for (const [locale, want] of [['ar-SY', 'ar'], ['en-US', 'en'], ['de-AT', 'de'], ['fr-FR', 'en']]) {
      const n = await open({ at: t.asr, settings: 'neu', locale });
      if ((await n.page.evaluate(() => document.documentElement.lang)) !== want || !(await n.page.isVisible('#obLangs'))) ok(`Neu mit ${locale}`, false);
      await n.done(`Neu, Handy auf ${locale}: ${want}`);
    }
    const old = await open({ at: t.asr, settings: { v: 4 }, locale: 'en-US' });
    ok('Bisherige Nutzer behalten Deutsch', (await old.page.evaluate(() => document.documentElement.lang)) === 'de'); await old.done('Bisher');
  },
  async 'Neue Version'() {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'athan-web-'));
    fs.cpSync(WEB, dir, { recursive: true });
    fs.writeFileSync(`${dir}/js/state.js`, fs.readFileSync(`${dir}/js/state.js`, 'utf8').replace("info('Maghrib'", "info('NEU'"));
    execFileSync(process.execPath, [fileURLToPath(new URL('../scripts/build.mjs', import.meta.url)), dir], { stdio: 'ignore' });
    const ctx = await browser.newContext({ ...PHONES.android, locale: 'de-DE', timezoneId: 'Europe/Berlin' });
    const page = await ctx.newPage(), errors = []; page.on('pageerror', (e) => errors.push(e.message));
    await page.addInitScript((l) => { if (!localStorage.getItem('athan.settings.v1')) localStorage.setItem('athan.settings.v1', JSON.stringify({ v: 5, location: l })); }, place);
    const build = () => page.getAttribute('meta[name="athan-build"]', 'content');
    await page.goto(URL0); await page.waitForFunction(() => navigator.serviceWorker.controller, null, { timeout: 15000 });
    const one = await build();
    web = assets(dir);
    await page.reload(); await page.waitForSelector('#times li');
    ok('Öffnet sofort aus dem Speicher', (await build()) === one);
    await page.waitForFunction((b) => document.querySelector('meta[name="athan-build"]').content !== b, one, { timeout: 25000 }).catch(() => {});
    await page.waitForSelector('#times li');
    ok('Lädt die neue Version von selbst, vollständig', (await build()) !== one && (await page.textContent('#times')).includes('NEU'));
    await ctx.setOffline(true); await page.reload(); await page.waitForSelector('#times li');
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
