#!/usr/bin/env node
// Athan-Server zum Selbst-Hosten (VPS, Raspberry Pi): dieselbe Logik wie auf Cloudflare (cloudflare/worker.js),
// nur mit Dateien statt KV und SQLite aus Node. Keine Pakete – Node 22.13 oder neuer.
//
//   node server/server.mjs                 (Port 8080, Daten in ./data)
//   PORT=443 TLS_CERT=cert.pem TLS_KEY=key.pem VAPID_SUBJECT=mailto:du@example.org node server/server.mjs
//   node server/server.mjs --fetch-audio   (alle Aufnahmen vorab laden)
//   PUBLIC_URL=https://athan.example.org   (für den Athan-Ton auf dem iPhone über Bark; Töne vorher mit
//                                           node scripts/athan-sounds.mjs --out web/sounds erzeugen)
import http from 'node:http';
import https from 'node:https';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import worker, { Ledger, tick } from '../cloudflare/worker.js';
import { localEnv } from './local.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(process.env.PUBLIC_DIR || path.join(HERE, '..', 'web'));
const data = path.resolve(process.env.DATA_DIR || path.join(HERE, '..', 'data'));
const PORT = +(process.env.PORT || 8080), HOST = process.env.HOST || '0.0.0.0';
const TLS = process.env.TLS_CERT && process.env.TLS_KEY;
const PROXY = process.env.TRUST_PROXY === '1'; // hinter Caddy/nginx: echte Adresse steht in X-Forwarded-For
fs.mkdirSync(data, { recursive: true, mode: 0o700 });

const { env } = localEnv(Ledger, { root, data, vars: {
  VAPID_SUBJECT: process.env.VAPID_SUBJECT, APP_URL: process.env.PUBLIC_URL, BARK_URL: process.env.BARK_URL,
  ATHAN_TEST_ENDPOINTS: process.env.ATHAN_TEST_ENDPOINTS ? '1' : undefined,
} });

async function handler(req, res) {
  try {
    const chunks = []; let size = 0;
    for await (const c of req) { size += c.length; if (size > 64 * 1024) { res.writeHead(413); return res.end(); } chunks.push(c); }
    const headers = new Headers();
    for (const [k, v] of Object.entries(req.headers)) if (!/^(connection|host|transfer-encoding|cf-connecting-ip)$/.test(k)) headers.set(k, String(v));
    headers.set('cf-connecting-ip', (PROXY && String(req.headers['x-forwarded-for'] || '').split(',').at(-1).trim()) || req.socket.remoteAddress || '?');
    const url = `${TLS || req.headers['x-forwarded-proto'] === 'https' ? 'https' : 'http'}://${req.headers.host || 'localhost'}${req.url}`;
    if (!['GET', 'HEAD', 'POST'].includes(req.method)) { res.writeHead(405, { Allow: 'GET, HEAD, POST' }); return res.end(); }
    const r = await worker.fetch(new Request(url, { method: req.method, headers, body: req.method === 'POST' ? Buffer.concat(chunks) : undefined }), env);
    res.writeHead(r.status, Object.fromEntries(r.headers));
    res.end(r.body ? Buffer.from(await r.arrayBuffer()) : undefined);
  } catch (e) {
    console.log('Anfrage', e.message);
    if (!res.headersSent) res.writeHead(400);
    res.end();
  }
}

if (process.argv.includes('--fetch-audio')) {
  for (const v of JSON.parse(fs.readFileSync(path.join(root, 'muezzins.json'), 'utf8')).voices) {
    const r = await worker.fetch(new Request(`http://localhost/audio/${v.id}`), env);
    console.log(r.ok ? '✓' : '✗', v.id);
  }
  process.exit(0);
}

const server = TLS ? https.createServer({ cert: fs.readFileSync(process.env.TLS_CERT), key: fs.readFileSync(process.env.TLS_KEY) }, handler) : http.createServer(handler);
server.requestTimeout = 30000;
server.headersTimeout = 15000;
server.listen(PORT, HOST, () => console.log(`Athan-Server läuft auf ${TLS ? 'https' : 'http'}://${HOST}:${PORT}`));
const minute = () => tick(Date.now(), env).catch((e) => console.log('Minutentakt', e.message));
setInterval(minute, 60000);
minute();
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => process.exit(0));
