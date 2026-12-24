// Testet den Cloudflare Worker lokal in Node (ohne Cloudflare): Verschlüsselung, Abo, Minuten-Planer,
// Sicherheitsprüfungen und Audio-Auslieferung. Ein nachgebauter Push-Dienst entschlüsselt wie ein Handy.
import http from 'node:http';
import nodeCrypto from 'node:crypto';
import assert from 'node:assert/strict';
import { encryptPayload, b64u } from '../cloudflare/webpush.js';
import { decryptPayload } from '../server/webpush.mjs';
import worker, { runMinute as runReal } from '../cloudflare/worker.js';

// Uhr nachgebaut: ein Lauf startet 1,5 s nach seiner Minute (Cloudflare ist nie ganz pünktlich);
// Warten geht sofort und wird nur gemerkt
let fakeNow = 0;
const slept = [];
const runMinute = (t, e, o = {}) => { fakeNow = t + 1500; return runReal(t, e, { clock: () => fakeNow, wait: async (ms) => { slept.push(ms); fakeNow += ms; }, ...o }); };
import { computeDay } from '../web/js/praytimes.js';
import { cleanSettings } from '../server/core.mjs';
import { sanitize } from '../web/js/store.js';

let failed = 0;
const ok = (name, cond, extra = '') => { console.log(`${cond ? '✓' : '✗'} ${name}${extra ? ' – ' + extra : ''}`); if (!cond) failed++; };

// 1) RFC 8291, Anhang A – identische Ausgabe mit WebCrypto
{
  const asPrivate = 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw';
  const ecdh = nodeCrypto.createECDH('prime256v1'); ecdh.setPrivateKey(Buffer.from(asPrivate, 'base64url'));
  const pub = ecdh.getPublicKey();
  const asJwk = { kty: 'EC', crv: 'P-256', d: asPrivate, x: b64u.enc(pub.subarray(1, 33)), y: b64u.enc(pub.subarray(33)) };
  const out = await encryptPayload('When I grow up, I want to be a watermelon',
    'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', 'BTBZMqHH6r4Tts7J_aSIgg',
    { asJwk, salt: 'DGv6ra1nlYgDCS1FRnbzlw' });
  ok('RFC-8291-Testvektor (WebCrypto)', b64u.enc(out) === 'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN');
}

// 2) Nachgebauter Push-Dienst
const ua = nodeCrypto.createECDH('prime256v1'); ua.generateKeys();
const auth = b64u.enc(nodeCrypto.randomBytes(16));
const inbox = [];
let respondStatus = 201;
const mock = http.createServer((req, res) => {
  const chunks = []; req.on('data', (c) => chunks.push(c));
  req.on('end', () => {
    try { inbox.push({ msg: JSON.parse(decryptPayload(Buffer.concat(chunks), b64u.enc(ua.getPrivateKey()), auth).toString()), ttl: req.headers.ttl, authz: req.headers.authorization }); }
    catch (e) { inbox.push({ error: e.message }); }
    res.writeHead(respondStatus); res.end();
  });
}).listen(0);
await new Promise((r) => mock.once('listening', r));
const endpoint = `http://127.0.0.1:${mock.address().port}/push/abc`;

// 3) Umgebung wie bei Cloudflare
class KV {
  m = new Map(); writes = 0;
  async get(k, type) { const v = this.m.get(k); if (v === undefined) return null; return type === 'json' ? JSON.parse(v) : v; }
  async put(k, v) { this.writes++; this.m.set(k, v); }
}
const env = { ATHAN: new KV(), ASSETS: { fetch: () => new Response('asset') }, VAPID_SUBJECT: 'https://example.org', ATHAN_TEST_ENDPOINTS: '1' };
const call = (path, opts = {}) => worker.fetch(new Request('https://athan.test' + path, opts), env);
// Merker „Minute schon verschickt“ löschen – die Tests spielen dieselben Minuten in mehreren Szenarien durch
const fresh = () => { for (const k of [...env.ATHAN.m.keys()]) if (k.startsWith('sent:')) env.ATHAN.m.delete(k); };
const post = (path, body, headers = {}) => call(path, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) });

const cfg = await (await call('/api/config')).json();
ok('/api/config liefert VAPID-Schlüssel', b64u.dec(cfg.vapidPublicKey).length === 65);
ok('VAPID-Schlüssel bleibt gleich', (await (await call('/api/config')).json()).vapidPublicKey === cfg.vapidPublicKey);

const berlin = { name: 'Berlin', lat: 52.52, lon: 13.405, tz: 'Europe/Berlin' };
const settings = { location: berlin, calc: { method: 'MWL' }, modes: { fajr: 'athan', sunrise: 'off', dhuhr: 'athan', asr: 'notify', maghrib: 'athan', isha: 'athan' }, pre: 10 };
ok('Dua-Vorlesen ist standardmäßig aus und wird nur als true aktiviert',
  sanitize(null).duaAfterAthan === false && sanitize({ duaAfterAthan: true }).duaAfterAthan === true
  && sanitize({ duaAfterAthan: 'true' }).duaAfterAthan === false);
ok('Dua-Vorlesen-Einstellung bleibt in Desktop-Einstellungen erhalten',
  cleanSettings({ ...settings, duaAfterAthan: true }).duaAfterAthan === true
  && cleanSettings(settings).duaAfterAthan === false);
const subscription = { endpoint, keys: { p256dh: b64u.enc(ua.getPublicKey()), auth } };
let r = await post('/api/subscribe', { subscription, settings });
ok('Abo angelegt', r.status === 200);
const w = env.ATHAN.writes;
r = await (await post('/api/subscribe', { subscription, settings })).json();
ok('Unverändertes Abo schreibt nicht erneut', r.unchanged === true && env.ATHAN.writes === w);
{ // iPhone-Widget holt Ort und Berechnung
  const { subId } = await import('../server/core.mjs');
  const id = await subId(new URL(endpoint).href);
  const wj = await (await call('/api/widget?id=' + id)).json();
  ok('Widget-Einstellungen abrufbar', wj.name === 'Berlin' && wj.lat === 52.52 && wj.tz === 'Europe/Berlin' && wj.calc.method === 'MWL' && !('modes' in wj) && !('bark' in wj));
  ok('Widget: unbekannte Kennung → 404', (await call('/api/widget?id=' + 'f'.repeat(32))).status === 404);
  ok('Widget: ungültige Kennung → 400', (await call('/api/widget?id=../x')).status === 400);
}

// 4) Planer: genau zur Gebetsminute (Freitag, 27.11.2026 – heißt trotzdem Dhuhr)
const t = computeDay({ y: 2026, m: 11, d: 27 }, berlin, { method: 'MWL' });
let res = await runMinute(t.dhuhr - 60000, env);
await new Promise((r) => setTimeout(r, 100));
const jum = inbox.find((x) => x.msg?.prayer === 'dhuhr');
ok('Lauf eine Minute vorher wartet bis Dhuhr und sendet pünktlich', res.sent === 1 && !!jum && slept.at(-1) === 60000 - 1500 - 700, `${slept.at(-1)} ms gewartet`);
res = await runMinute(t.dhuhr + 7000, env);
ok('Lauf zur Dhuhr-Minute: schon raus, nicht doppelt', res.sent === 0);
ok('Freitag heißt Dhuhr (nicht Jumu’a)', jum?.msg.title === 'Zeit für Dhuhr (الظهر)', jum?.msg.title);
ok('Athan-Kennzeichen gesetzt', jum?.msg.athan === true);
ok('VAPID-Kopf vorhanden', /^vapid t=[\w-]+\.[\w-]+\.[\w-]+, k=/.test(jum?.authz || ''));
res = await runMinute(t.asr - 10 * 60000, env);
await new Promise((r) => setTimeout(r, 100));
ok('Erinnerung 10 Min. vor Asr', res.sent === 1 && inbox.at(-1).msg.title === 'Asr in 10 Minuten', inbox.at(-1).msg?.title);
res = await runMinute(t.asr, env);
await new Promise((r) => setTimeout(r, 100));
ok('Asr nur als Hinweis (kein Athan-Kennzeichen)', res.sent === 1 && inbox.at(-1).msg.athan === false);
res = await runMinute(t.sunrise, env);
ok('Shuruq aus: kein Push', res.sent === 0);
// ganzer Tag: jede Gebetsminute genau einmal
fresh();
let count = 0;
for (let m = Math.floor(t.fajr / 60000) * 60000 - 3600000; m <= t.isha + 3600000; m += 60000) count += (await runMinute(m, env)).sent;
ok('Ganzer Tag: 4 Athan + 1 Hinweis + 5 Erinnerungen = 10 Pushes', count === 10, String(count));
{ // Pünktlich trotz verspätetem Takt: Lauf startet 45 s zu spät → wartet nur den Rest; fällt ein Lauf aus, sendet der nächste sofort
  const t2 = computeDay({ y: 2026, m: 11, d: 28 }, berlin, { method: 'MWL' });
  fresh();
  let now2 = t2.dhuhr - 60000 + 45000; const w2 = [];
  const r1 = await runReal(t2.dhuhr - 60000, env, { clock: () => now2, wait: async (ms) => { w2.push(ms); now2 += ms; } });
  ok('Takt 45 s zu spät: wartet nur noch den Rest bis Dhuhr', r1.sent === 1 && w2.length === 1 && w2[0] === 15000 - 700, String(w2));
  now2 = t2.asr + 20000;
  const r2 = await runReal(t2.asr, env, { clock: () => now2, wait: async () => { throw new Error('darf nicht warten'); } });
  ok('Lauf davor ausgefallen: zur Minute sofort', r2.sent === 1);
}

// 5) Test-Knopf
r = await post('/api/test', { endpoint });
ok('Test-Push', r.status === 200);
ok('Test-Push wird als Athan-Test markiert', inbox.at(-1)?.msg.test === true && inbox.at(-1)?.msg.athan === true);
r = await post('/api/test', { endpoint });
ok('Test-Push gedrosselt', r.status === 429);
await new Promise((r) => setTimeout(r, 10)); 
{ // Test in 1 Minute: Planer verschickt ihn in der nächsten Minute
  const { default: w2 } = await import('../cloudflare/worker.js?delay');
  const rr = await w2.fetch(new Request('https://athan.test/api/test', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ endpoint, delay: 60 }) }), env);
  const j = await rr.json();
  ok('Test in 1 Minute eingeplant', j.scheduled === true && j.at > Date.now());
  const before = inbox.length;
  ok('Vorher nichts', (await runMinute(j.at - 60000, env)).sent === 0);
  const r2 = await runMinute(j.at + 1000, env);
  await new Promise((r) => setTimeout(r, 100));
  ok('Test-Mitteilung nach 1 Minute (wie echtes Gebet)', r2.sent === 1 && inbox.length === before + 1 && inbox.at(-1).msg.title.startsWith('Zeit für') && inbox.at(-1).msg.athan === true, inbox.at(-1)?.msg.title);
  ok('Nur einmal', (await runMinute(j.at + 61000, env)).sent === 0);
}

// 6) Sicherheit
const strict = { ...env, ATHAN_TEST_ENDPOINTS: undefined };
const postStrict = (body) => worker.fetch(new Request('https://athan.test/api/subscribe', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }), strict);
ok('Fremder Push-Host abgelehnt', (await postStrict({ subscription: { ...subscription, endpoint: 'https://evil.example/x' }, settings })).status === 400);
ok('http-Endpoint abgelehnt', (await postStrict({ subscription: { ...subscription, endpoint: 'http://web.push.apple.com/x' }, settings })).status === 400);
ok('Apple-Endpoint erlaubt', (await postStrict({ subscription: { ...subscription, endpoint: 'https://web.push.apple.com/QGx' }, settings })).status === 200);
ok('Fremde Herkunft abgelehnt', (await post('/api/subscribe', { subscription, settings }, { Origin: 'https://evil.example' })).status === 403);
ok('Kein JSON abgelehnt', (await call('/api/subscribe', { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: 'x' })).status === 415);
ok('Zu große Anfrage abgelehnt', (await post('/api/subscribe', { pad: 'x'.repeat(20000) })).status === 413);
ok('Ungültiger Ort abgelehnt', (await post('/api/subscribe', { subscription, settings: { ...settings, location: { lat: 999 } } })).status === 400);
ok('GET auf POST-Route abgelehnt', (await call('/api/subscribe')).status === 405);
ok('Statische Dateien über ASSETS', (await (await call('/index.html')).text()) === 'asset');
{ const d = await call('/athan.caf?v=abdulbaset'); ok('Bark-Import: athan.caf zum Laden', d.status === 200 && d.headers.get('content-disposition') === 'attachment; filename="athan.caf"' && d.headers.get('content-type') === 'audio/x-caf'); }

// 7) Abgelaufenes Abo wird entfernt
fresh();
respondStatus = 410;
await runMinute(t.maghrib, env);
ok('410 → Abo gelöscht', (await env.ATHAN.get('subs', 'json')).every((s) => s.subscription.endpoint !== endpoint));
respondStatus = 201;

// 8) Audio: einmal laden, dann aus KV, mit Range (Safari)
const fake = new Uint8Array(5000); fake.set([0x49, 0x44, 0x33, 4]);
const realFetch = globalThis.fetch;
let audioFetches = 0;
globalThis.fetch = async (u, o) => (String(u).includes('islamweb') ? (audioFetches++, new Response(fake, { headers: { 'Content-Type': 'audio/mpeg' } })) : realFetch(u, o));
let a = await call('/audio/makkah_mulla');
ok('Audio geladen', a.status === 200 && a.headers.get('content-type') === 'audio/mpeg' && (await a.arrayBuffer()).byteLength === 5000);
a = await call('/audio/makkah_mulla', { headers: { Range: 'bytes=0-1' } });
ok('Range 0-1 → 206', a.status === 206 && a.headers.get('content-range') === 'bytes 0-1/5000' && (await a.arrayBuffer()).byteLength === 2);
a = await call('/audio/makkah_mulla', { headers: { Range: 'bytes=4000-' } });
ok('Range 4000- → 206', a.status === 206 && a.headers.get('content-range') === 'bytes 4000-4999/5000');
ok('Quelle nur einmal geladen', audioFetches === 1, String(audioFetches));
ok('Unbekannte Stimme → 404', (await call('/audio/gibtsnicht')).status === 404);
globalThis.fetch = realFetch;

// 9) iPhone mit Bark: Athan als Mitteilungston (soundUrl), Ersatz über Web-Push
{
  fresh();
  const bark = [];
  let barkOk = true;
  globalThis.fetch = async (u, o) => {
    if (String(u) === 'https://api.day.app/push') {
      bark.push(JSON.parse(o.body));
      return barkOk ? Response.json({ code: 200, message: 'success' }) : Response.json({ code: 400, message: 'failed to get device token' }, { status: 400 });
    }
    return realFetch(u, o);
  };
  const ep2 = endpoint.replace('/abc', '/bark');
  const sub2 = { ...subscription, endpoint: ep2 };
  const key = 'ynJ5Ft4atkMkWeo2PAvFhF';
  const st = { ...settings, pre: 10, sound: { fajr: 'makkah_fajr', other: 'abdulbaset' }, bark: { key, critical: false } };
  ok('Abo mit Bark angelegt', (await post('/api/subscribe', { subscription: sub2, settings: st })).status === 200);
  const saved = (await env.ATHAN.get('subs', 'json')).find((x) => x.subscription.endpoint === ep2);
  ok('Bark-Schlüssel gespeichert', saved?.settings.bark?.key === key && saved.settings.sound.other === 'abdulbaset');
  // nur dieses Abo betrachten
  const all = await env.ATHAN.get('subs', 'json');
  await env.ATHAN.put('subs', JSON.stringify(all.filter((x) => x.subscription.endpoint === ep2)));
  const pushes = inbox.length;
  let rr = await runMinute(t.dhuhr, env);
  const d = bark.at(-1);
  ok('Dhuhr über Bark', rr.sent === 1 && bark.length === 1 && inbox.length === pushes, d?.title);
  ok('Bark: Athan-Ton als soundUrl, Ersatz = importierter „athan“', d?.soundUrl === 'https://athan.basselhamadeh3.workers.dev/sounds/abdulbaset.caf' && d.sound === 'athan');
  ok('Bark: Mekka-Bild in der Mitteilung', d?.image === 'https://athan.basselhamadeh3.workers.dev/img/makkah.jpg');
  ok('Bark: zeitkritisch, Gruppe, Symbol', d?.level === 'timeSensitive' && d.group === 'Athan' && d.icon.endsWith('/icons/icon-192.png') && d.device_key === key);
  const tf = computeDay({ y: 2026, m: 11, d: 28 }, berlin, { method: 'MWL' });
  await runMinute(tf.fajr, env);
  ok('Fajr mit Fajr-Stimme', bark.at(-1)?.soundUrl.endsWith('/sounds/makkah_fajr.caf'), bark.at(-1)?.soundUrl);
  await runMinute(t.asr - 10 * 60000, env);
  ok('Erinnerung ohne Athan-Ton', bark.at(-1)?.title === 'Asr in 10 Minuten' && !bark.at(-1).soundUrl && bark.at(-1).level === 'active');
  await runMinute(t.asr, env);
  ok('Nur Hinweis: ohne Athan-Ton', bark.at(-1)?.title.startsWith('Zeit für Asr') && !bark.at(-1).soundUrl);
  // Test-Knopf → Bark mit Athan-Ton
  const tr = await (await post('/api/test', { endpoint: ep2 })).json();
  ok('Test wie echtes Gebet (Text + Athan-Ton)', tr.via === 'bark' && /^Zeit für \w+ \(/.test(bark.at(-1)?.title) && bark.at(-1).body.endsWith('· Berlin') && /\/(abdulbaset|makkah_fajr)\.caf$/.test(bark.at(-1).soundUrl), bark.at(-1)?.title);
  // auch bei Lautlos (kritischer Hinweis)
  await post('/api/subscribe', { subscription: sub2, settings: { ...st, volume: 0.7, bark: { key, critical: true } } });
  await runMinute(t.maghrib, env);
  ok('Kritisch: läutet auch bei Lautlos, Lautstärke aus den Einstellungen', bark.at(-1)?.level === 'critical' && bark.at(-1).volume === 7, String(bark.at(-1)?.volume));
  ok('Bark-ID stabil pro Gebet und Tag', bark.at(-1)?.id === 'athan-2026-11-27-maghrib', bark.at(-1)?.id);
  // Bark lehnt ab → Web-Push als Ersatz
  barkOk = false;
  const before = inbox.length;
  await runMinute(t.isha, env);
  await new Promise((r) => setTimeout(r, 100));
  ok('Bark-Fehler → Web-Push', inbox.length === before + 1 && inbox.at(-1).msg.prayer === 'isha');
  barkOk = true;
  // ungültiger Schlüssel wird verworfen
  await post('/api/subscribe', { subscription: sub2, settings: { ...st, bark: { key: 'https://evil.example/x' } } });
  ok('Ungültiger Bark-Schlüssel verworfen', (await env.ATHAN.get('subs', 'json')).find((x) => x.subscription.endpoint === ep2)?.settings.bark === null);
  globalThis.fetch = realFetch;
}

// 10) Nie doppelt: gleiches Gerät, gleiche Minute, gleicher Bark-Schlüssel, Bark ohne Antwort
{
  fresh();
  await env.ATHAN.put('subs', '[]');
  const dev = 'ab'.repeat(16);
  const subA = { ...subscription, endpoint: endpoint.replace('/abc', '/devA') };
  const subB = { ...subscription, endpoint: endpoint.replace('/abc', '/devB') };
  await post('/api/subscribe', { subscription: subA, settings, device: dev });
  await post('/api/subscribe', { subscription: subB, settings, device: dev });
  const list = await env.ATHAN.get('subs', 'json');
  ok('Neues Abo desselben Geräts ersetzt das alte', list.length === 1 && list[0].subscription.endpoint === subB.endpoint);
  await post('/api/subscribe', { subscription: subA, settings: { ...settings }, device: 'cd'.repeat(16) });
  const before = inbox.length;
  const r1 = await runMinute(t.maghrib + 5 * 60000, env); // keine Gebetszeit → nur Zähler setzen
  let r = await runMinute(t.isha, env);
  const r2 = await runMinute(t.isha, env);
  await new Promise((x) => setTimeout(x, 100));
  ok('Gleiche Minute nur einmal', r.sent === 2 && r2.skipped === true && inbox.length === before + 2, JSON.stringify([r1, r, r2]));
  // zwei Abos mit demselben Bark-Schlüssel → eine Bark-Mitteilung
  const bark = [];
  let mode = 'ok';
  globalThis.fetch = async (u, o) => {
    if (String(u) === 'https://api.day.app/push') {
      bark.push(JSON.parse(o.body));
      if (mode === 'timeout') throw new Error('The operation was aborted due to timeout');
      return Response.json({ code: 200, message: 'success' });
    }
    return realFetch(u, o);
  };
  const key = 'ynJ5Ft4atkMkWeo2PAvFhF';
  fresh();
  await env.ATHAN.put('subs', '[]');
  await post('/api/subscribe', { subscription: subA, settings: { ...settings, bark: { key } }, device: 'a1'.repeat(16) });
  await post('/api/subscribe', { subscription: subB, settings: { ...settings, bark: { key } }, device: 'b2'.repeat(16) });
  const pushes = inbox.length;
  await runMinute(t.dhuhr, env);
  ok('Gleicher Bark-Schlüssel: nur eine Mitteilung', bark.length === 1 && inbox.length === pushes, String(bark.length));
  mode = 'timeout';
  await runMinute(t.asr, env);
  await new Promise((x) => setTimeout(x, 100));
  ok('Bark ohne Antwort: kein zusätzlicher Web-Push', bark.length === 2 && inbox.length === pushes);
  globalThis.fetch = realFetch;
}

// 11) Frühere Installation mit demselben Bark-Schlüssel, anderer Ort (Isha eine Minute früher) → trotzdem nur eine Mitteilung
{
  fresh();
  const bark = [];
  globalThis.fetch = async (u, o) => {
    if (String(u) === 'https://api.day.app/push') { bark.push(JSON.parse(o.body)); return Response.json({ code: 200, message: 'success' }); }
    return realFetch(u, o);
  };
  const key = 'Qw7Fq9Lm2Zx8Vb4Np6Tr1Y';
  const near = { ...berlin, lat: 52.62, lon: 13.2 }; // einige Kilometer daneben
  const tn = computeDay({ y: 2026, m: 11, d: 27 }, near, { method: 'MWL' });
  // alter Eintrag direkt im Speicher (wie von einer früheren Installation, ohne Geräte-Kennung)
  const { cleanSettings } = await import('../server/core.mjs');
  const oldEntry = { id: 'f'.repeat(32), subscription: { ...subscription, endpoint: endpoint.replace('/abc', '/alt') }, settings: cleanSettings({ ...settings, location: near, bark: { key } }), updated: Date.now() - 86400000 };
  await env.ATHAN.put('subs', JSON.stringify([oldEntry]));
  await post('/api/subscribe', { subscription: { ...subscription, endpoint: endpoint.replace('/abc', '/neu') }, settings: { ...settings, bark: { key } }, device: 'e5'.repeat(16) });
  const list = await env.ATHAN.get('subs', 'json');
  ok('Altes Abo mit gleichem Bark-Schlüssel entfernt', list.length === 1 && list[0].device === 'e5'.repeat(16), String(list.length));
  // auch wenn das alte Abo noch im Speicher steht (z. B. vor dem Update angelegt): der Planer räumt selbst auf
  await env.ATHAN.put('subs', JSON.stringify([oldEntry, list[0]]));
  const pushes = inbox.length;
  for (let m = Math.min(t.isha, tn.isha) - 3 * 60000; m <= Math.max(t.isha, tn.isha) + 3 * 60000; m += 60000) await runMinute(m, env);
  await new Promise((x) => setTimeout(x, 100));
  ok('Isha nur einmal (nicht 18:25 und 18:26)', bark.filter((b) => b.title.startsWith('Zeit für Isha')).length === 1 && inbox.length === pushes, `${Math.round((t.isha - tn.isha) / 1000)} s Unterschied, ${bark.length} Bark`);
  ok('Planer hat das alte Abo entfernt', (await env.ATHAN.get('subs', 'json')).length === 1);
  globalThis.fetch = realFetch;
}

// 12) KV-Tageslimit (kostenlos: 1000 Schreibvorgänge): nur schreiben, wenn wirklich etwas verschickt wird
{
  await env.ATHAN.put('subs', JSON.stringify([]));
  await post('/api/subscribe', { subscription: { ...subscription, endpoint: endpoint.replace('/abc', '/kv') }, settings: { ...settings, pre: 0 }, device: 'f6'.repeat(16) });
  const w0 = env.ATHAN.writes;
  const day = Date.UTC(2026, 11, 2); // 2. Dezember, ganzer Tag
  let sent = 0;
  for (let m = day; m < day + 86400000; m += 60000) sent += (await runMinute(m, env)).sent;
  const w = env.ATHAN.writes - w0;
  ok('Ganzer Tag: höchstens ein Schreibvorgang pro Mitteilung', sent >= 4 && w <= sent, `${sent} Mitteilungen, ${w} Schreibvorgänge (vorher 1440)`);
}

// 13) Zweite Athan-App in der Nähe (z. B. alte Installation auf demselben iPhone): Server meldet sie,
//     „Nur dieses Gerät“ meldet sie ab – Apps weiter weg bleiben
{
  await env.ATHAN.put('subs', '[]');
  const near = { ...berlin, lat: 52.524, lon: 13.41 }; // gut 500 m daneben (zweite App auf demselben Handy)
  const far = { ...berlin, lat: 52.62, lon: 13.4 }; // 11 km weg (Kollege) – zählt nie dazu
  const ep = (x) => ({ ...subscription, endpoint: endpoint.replace('/abc', '/' + x) });
  await post('/api/subscribe', { subscription: ep('appC'), settings: { ...settings, location: far }, device: '11'.repeat(16) });
  await post('/api/subscribe', { subscription: ep('appA'), settings: { ...settings, location: near }, device: '22'.repeat(16) });
  const rb = await (await post('/api/subscribe', { subscription: ep('appB'), settings, device: '33'.repeat(16) })).json();
  ok('Zweite App am selben Ort gemeldet (Kollege 11 km weg nicht)', rb.others === 1, JSON.stringify(rb));
  const again = await (await post('/api/subscribe', { subscription: ep('appB'), settings, device: '33'.repeat(16) })).json();
  ok('Auch bei unverändertem Abo gemeldet', again.unchanged === true && again.others === 1, JSON.stringify(again));
  const pr = await (await post('/api/prune', { endpoint: ep('appB').endpoint })).json();
  const left = (await env.ATHAN.get('subs', 'json')).map((x) => x.subscription.endpoint);
  ok('„Nur dieses Gerät“ entfernt nur die App am selben Ort, nie den Kollegen', pr.removed === 1 && left.includes(ep('appB').endpoint) && left.includes(ep('appC').endpoint) && !left.includes(ep('appA').endpoint), JSON.stringify(pr));
  ok('Unbekanntes Abo darf nichts entfernen', (await post('/api/prune', { endpoint: 'https://x.invalid/y' })).status === 404);
}

// 14) Versand-Merker (Durable Object): auch parallele, doppelte Minutenläufe senden jede Mitteilung genau einmal
{
  const { Ledger } = await import('../cloudflare/worker.js');
  const rows = new Map();
  const sql = {
    exec(q, ...a) {
      if (/^SELECT 1/.test(q)) return { one: () => ({ one: 1 }) };
      if (/^CREATE/.test(q)) return { rowsWritten: 0 };
      if (/^INSERT OR IGNORE/.test(q)) { if (rows.has(a[0])) return { rowsWritten: 0 }; rows.set(a[0], a[1]); return { rowsWritten: 1 }; }
      if (/^DELETE/.test(q)) { let n = 0; for (const [k, v] of rows) if (v < a[0]) { rows.delete(k); n++; } return { rowsWritten: n }; }
      throw new Error('SQL? ' + q);
    },
  };
  const ledger = new Ledger({ storage: { sql } });
  const env2 = { ...env, LEDGER: { idFromName: (n) => n, get: () => ({ fetch: (u, o) => ledger.fetch(new Request(u, o)) }) } };
  fresh();
  await env.ATHAN.put('subs', '[]');
  await post('/api/subscribe', { subscription: { ...subscription, endpoint: endpoint.replace('/abc', '/merker') }, settings: { ...settings, pre: 0 }, device: 'a7'.repeat(16) });
  const before = inbox.length;
  const [r1, r2] = await Promise.all([runMinute(t.isha, env2), runMinute(t.isha, env2)]);
  await runMinute(t.isha, env2);
  await new Promise((x) => setTimeout(x, 100));
  ok('Merker: doppelter, paralleler Minutenlauf → Isha genau einmal', inbox.length - before === 1 && r1.sent + r2.sent === 1, `${inbox.length - before} Mitteilungen`);
  fresh(); // auch ohne KV-Minutenmerker (z. B. Tageslimit erreicht)
  await runMinute(t.isha, env2);
  await new Promise((x) => setTimeout(x, 50));
  ok('Merker: unabhängig vom KV-Speicher', inbox.length - before === 1);
  ok('Merker: Schlüssel pro Gerät, Gebet und Tag', [...rows.keys()].join() === `dev:${'a7'.repeat(16)}|isha:2026-11-27`, [...rows.keys()].join());
  const h = await (await worker.fetch(new Request('https://athan.test/api/health'), env2)).json();
  const h0 = await (await worker.fetch(new Request('https://athan.test/api/health'), env)).json();
  ok('Gesundheitsprüfung meldet den Merker', h.ok && h.ledger === true && h0.ledger === false, JSON.stringify([h, h0]));
  // nicht erreichbar → Ersatz über den Minutenmerker, die Mitteilung geht trotzdem raus
  const env3 = { ...env, LEDGER: { idFromName: (n) => n, get: () => ({ fetch: async () => { throw new Error('weg'); } }) } };
  fresh();
  const r3 = await runMinute(t.maghrib, env3);
  ok('Merker weg: Mitteilung geht trotzdem raus', r3.sent === 1, JSON.stringify(r3));
}

// 15) Ramadan: zum Fajr der Fajr-Athan mit Dua (Mishary, Bark-Ton), sonst der gewohnte; „Wie sonst“ abschaltbar; ohne Angabe = Vorgabe
{
  const bark = [];
  globalThis.fetch = async (u, o) => {
    if (String(u) === 'https://api.day.app/push') { bark.push(JSON.parse(o.body)); return Response.json({ code: 200, message: 'success' }); }
    return realFetch(u, o);
  };
  const key = 'Rm4Fq9Lm2Zx8Vb4Np6Tr1Y';
  const sound = { fajr: 'makkah_mulla', other: 'makkah_mulla', ramadanFajr: 'mishary_fajr' };
  const tr = computeDay({ y: 2027, m: 2, d: 20 }, berlin, { method: 'MWL' }); // 13. Ramadan 1448
  const tn = computeDay({ y: 2027, m: 4, d: 20 }, berlin, { method: 'MWL' }); // nach Ramadan
  fresh();
  await env.ATHAN.put('subs', '[]');
  await post('/api/subscribe', { subscription: { ...subscription, endpoint: endpoint.replace('/abc', '/ram') }, settings: { ...settings, sound, bark: { key } }, device: 'b8'.repeat(16) });
  await runMinute(tr.fajr, env);
  await runMinute(tn.fajr, env);
  ok('Ramadan-Fajr: Fajr-Athan mit Dua (Mishary)', bark[0]?.soundUrl?.endsWith('/sounds/mishary_fajr.caf') && /Suhoor/.test(bark[0].title), JSON.stringify(bark[0]?.soundUrl));
  ok('Nach Ramadan: wieder der gewohnte Fajr-Ton', bark[1]?.soundUrl?.endsWith('/sounds/makkah_mulla.caf'), JSON.stringify(bark[1]?.soundUrl));
  fresh();
  await post('/api/subscribe', { subscription: { ...subscription, endpoint: endpoint.replace('/abc', '/ram') }, settings: { ...settings, sound: { ...sound, ramadanFajr: 'off' }, bark: { key } }, device: 'b8'.repeat(16) });
  await runMinute(tr.fajr, env);
  ok('„Wie sonst“: auch im Ramadan der gewohnte Fajr-Ton', bark[2]?.soundUrl?.endsWith('/sounds/makkah_mulla.caf'), JSON.stringify(bark[2]?.soundUrl));
  fresh();
  await post('/api/subscribe', { subscription: { ...subscription, endpoint: endpoint.replace('/abc', '/ram') }, settings: { ...settings, sound: { fajr: 'makkah_mulla', other: 'makkah_mulla' }, bark: { key } }, device: 'b8'.repeat(16) });
  await runMinute(tr.fajr, env);
  ok('Ohne Angabe: im Ramadan die Vorgabe mit Dua', bark[3]?.soundUrl?.endsWith('/sounds/mishary_fajr.caf'), JSON.stringify(bark[3]?.soundUrl));
  globalThis.fetch = realFetch;
}

mock.close();
console.log(failed ? `\n${failed} Test(s) fehlgeschlagen` : '\nAlle Worker-Tests bestanden');
process.exit(failed ? 1 : 0);
