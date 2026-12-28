// Echtzeit-Test (rund 2 Minuten): Server → Push-Dienst → Entschlüsselung, mit echter Uhr und echtem Wecker.
//   node tests/e2e-push.mjs                      startet server/server.mjs selbst
//   node tests/e2e-push.mjs http://127.0.0.1:8787   gegen einen laufenden Server, z. B. „wrangler dev“ (echte Cloudflare-Laufzeit)
// Drei Handys am selben Ort bekommen zum nächsten Gebet je genau eine Mitteilung, auf die Sekunde.
import http from 'node:http';
import { spawn, execFileSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { decryptPayload, phoneKeys } from './tools.mjs';

let failed = 0;
const ok = (name, cond, extra = '') => { console.log(`${cond ? '✓' : '✗'} ${name}${extra !== '' ? ' – ' + extra : ''}`); if (!cond) failed++; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const phones = Object.fromEntries(['papa', 'mama', 'kind'].map((n, i) => [n, { ...phoneKeys(), device: String(i + 1).repeat(32), got: [] }]));
const mock = http.createServer((req, res) => {
  const chunks = []; req.on('data', (c) => chunks.push(c));
  req.on('end', () => {
    const p = phones[req.url.split('/').pop()];
    try { p.got.push({ at: Date.now(), msg: JSON.parse(decryptPayload(Buffer.concat(chunks), p.priv, p.keys.auth).toString()) }); res.writeHead(201); }
    catch (e) { console.log('Push-Dienst:', e.message); res.writeHead(400); }
    res.end();
  });
}).listen(9911, '127.0.0.1');

let base = process.argv[2], srv = null;
if (!base) {
  base = 'http://127.0.0.1:8099';
  srv = spawn(process.execPath, ['--no-warnings', 'server/server.mjs'], { env: { ...process.env, PORT: '8099', HOST: '127.0.0.1', DATA_DIR: mkdtempSync(join(tmpdir(), 'athan-')), ATHAN_TEST_ENDPOINTS: '1' }, stdio: 'inherit' });
}
const post = (path, body) => fetch(base + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
for (let i = 0; i < 60; i++) { try { if ((await fetch(base + '/api/config')).ok) break; } catch { /* startet noch */ } await sleep(500); }

const cfg = await (await fetch(base + '/api/config')).json();
ok('Schlüssel', cfg.push === true && cfg.vapidPublicKey.length > 80);
const f = JSON.parse(execFileSync(process.execPath, [new URL('find-prayer.mjs', import.meta.url).pathname]));
const settings = { location: { name: 'Testort', lat: 25, lon: f.lon, tz: 'UTC' }, calc: { method: 'MWL' }, modes: { fajr: 'athan', sunrise: 'off', dhuhr: 'athan', asr: 'athan', maghrib: 'athan', isha: 'athan' }, pre: 0 };
const rs = await Promise.all(Object.entries(phones).map(async ([n, p]) => (await post('/api/subscribe', { subscription: { endpoint: `http://127.0.0.1:9911/push/${n}`, keys: p.keys }, device: p.device, settings })).json()));
ok('Drei Handys gleichzeitig angemeldet', rs.every((r) => r.ok && r.next?.at === f.at), JSON.stringify(rs[0]));
const h = await (await fetch(base + '/api/health')).json();
ok('Zentrale läuft, Wecker gestellt', h.ledger === true && h.planned === true, JSON.stringify(h));

// Test nach 5 Sekunden
const tr = await (await post('/api/test', { endpoint: 'http://127.0.0.1:9911/push/papa', delay: 5 })).json();
await sleep(8000);
ok('Test nach 5 Sekunden', phones.papa.got.length === 1 && Math.abs(phones.papa.got[0].at - tr.at) < 1500, `${phones.papa.got[0]?.at - tr.at} ms`);
phones.papa.got.length = 0;

// Sicherheit
ok('Ungültige Schlüssel abgelehnt', (await post('/api/subscribe', { subscription: { endpoint: 'https://x.y/', keys: { p256dh: 'abc', auth: 'x' } }, settings })).status === 400);
const page = await fetch(base + '/');
ok('Startseite mit Sicherheits-Kopfzeilen', page.ok && !!page.headers.get('content-security-policy') && page.headers.get('x-content-type-options') === 'nosniff');
ok('Pfad außerhalb der Web-App gesperrt', (await fetch(base + '/..%2f..%2fserver%2fserver.mjs')).status !== 200);

console.log(`warte auf ${f.prayer} in ${Math.round((f.at - Date.now()) / 1000)} s …`);
await sleep(f.at - Date.now() + 65000); // eine Minute länger: der Minutentakt darf nichts doppelt schicken
for (const [n, p] of Object.entries(phones)) {
  ok(`${n}: genau eine Mitteilung, auf die Sekunde`, p.got.length === 1 && p.got[0].msg.prayer === f.prayer && Math.abs(p.got[0].at - f.at) < 1500, p.got.map((g) => `${g.msg.title} ${g.at - f.at} ms`).join(', '));
}
srv?.kill('SIGTERM'); mock.close();
console.log(failed ? `\n${failed} Prüfung(en) fehlgeschlagen` : '\nEchtzeit-Test bestanden');
process.exit(failed ? 1 : 0);
