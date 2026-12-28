// Bausteine, mit denen der Cloudflare Worker auch ohne Cloudflare läuft (eigener Server und Tests):
// KV-Speicher, SQLite mit Wecker (wie ein Durable Object) und Ausliefern der Web-App.
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';

/** SQLite + Wecker mit derselben Schnittstelle wie state.storage eines Durable Objects. */
export function objectState(file = ':memory:', { onAlarm = null } = {}) {
  const db = new DatabaseSync(file);
  let alarm = null, timer = null;
  const sql = {
    exec(q, ...args) {
      const rows = /^\s*(select|with)\b/i.test(q) ? db.prepare(q).all(...args) : (db.prepare(q).run(...args), []);
      return { toArray: () => rows, one: () => { if (rows.length !== 1) throw new Error(`Erwartet: 1 Zeile, bekommen: ${rows.length}`); return rows[0]; }, [Symbol.iterator]: () => rows[Symbol.iterator]() };
    },
  };
  const arm = () => {
    clearTimeout(timer); timer = null;
    if (alarm == null || !onAlarm) return;
    const ms = alarm - Date.now();
    // setTimeout kann höchstens knapp 25 Tage – sonst in Etappen
    timer = setTimeout(() => { if (alarm - Date.now() > 1) return arm(); alarm = null; onAlarm(); }, Math.min(Math.max(0, ms), 2 ** 31 - 1));
  };
  return {
    storage: {
      sql,
      getAlarm: async () => alarm,
      setAlarm: async (t) => { alarm = +t; arm(); },
      deleteAlarm: async () => { alarm = null; arm(); },
    },
    close() { clearTimeout(timer); db.close(); },
  };
}

/** KV-Speicher als Dateien in einem Ordner (dir = null: nur im Arbeitsspeicher). */
export class FileKV {
  constructor(dir = null) { this.dir = dir; this.mem = new Map(); this.n = 0; if (dir) fs.mkdirSync(dir, { recursive: true, mode: 0o700 }); }
  file(k) { return path.join(this.dir, encodeURIComponent(k)); }
  async get(k, type) {
    let b;
    if (this.dir) { try { b = await fs.promises.readFile(this.file(k)); } catch { return null; } }
    else { if (!this.mem.has(k)) return null; b = this.mem.get(k); }
    if (type === 'arrayBuffer') return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
    return type === 'json' ? JSON.parse(b.toString()) : b.toString();
  }
  async put(k, v) {
    const b = Buffer.from(v);
    if (!this.dir) { this.mem.set(k, b); return; }
    // eigener Zwischenname je Schreibvorgang: zwei gleichzeitige kommen sich nicht in die Quere
    const tmp = `${this.file(k)}.${++this.n}.tmp`;
    await fs.promises.writeFile(tmp, b, { mode: 0o600 });
    await fs.promises.rename(tmp, this.file(k));
  }
}

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.ico': 'image/x-icon', '.mp3': 'audio/mpeg', '.caf': 'audio/x-caf', '.woff': 'font/woff', '.txt': 'text/plain; charset=utf-8',
};

/** Kopfzeilen aus web/_headers (dieselbe Datei wie bei Cloudflare). */
function headerRules(root) {
  const rules = [];
  let text = ''; try { text = fs.readFileSync(path.join(root, '_headers'), 'utf8'); } catch { /* keine */ }
  for (const line of text.split('\n')) {
    if (/^\S/.test(line)) rules.push({ path: line.trim(), set: [] });
    else if (line.trim() && rules.length) { const i = line.indexOf(':'); rules.at(-1).set.push([line.slice(0, i).trim(), line.slice(i + 1).trim()]); }
  }
  return (p) => Object.fromEntries(rules.filter((r) => r.path === '/*' || r.path === p).flatMap((r) => r.set));
}

/** Web-App ausliefern – wie die Bindung ASSETS bei Cloudflare. */
export function assets(root) {
  const headersFor = headerRules(root);
  return {
    async fetch(req) {
      const p = decodeURIComponent(new URL(req.url).pathname);
      const name = p.endsWith('/') ? p + 'index.html' : p;
      const file = path.join(root, path.normalize(name));
      if (!file.startsWith(root + path.sep) || path.basename(file).startsWith('_')) return new Response('Nicht gefunden', { status: 404 });
      let b, st;
      try { st = await fs.promises.stat(file); b = await fs.promises.readFile(file); } catch { return new Response('Nicht gefunden', { status: 404 }); }
      const etag = `"${st.size.toString(16)}-${Math.floor(st.mtimeMs).toString(16)}"`;
      const headers = { 'Cache-Control': 'public, max-age=0, must-revalidate', ...headersFor(name === '/index.html' ? '/index.html' : p), 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', ETag: etag };
      if (req.headers.get('if-none-match') === etag) return new Response(null, { status: 304, headers });
      return new Response(req.method === 'HEAD' ? null : b, { headers });
    },
  };
}

/** Umgebung (env) für den Worker: KV, Versand-Zentrale mit Wecker und Web-App. */
export function localEnv(Ledger, { root, data = null, vars = {}, timers = true } = {}) {
  const env = { ATHAN: new FileKV(data && path.join(data, 'kv')), ASSETS: root ? assets(root) : { fetch: async () => new Response('asset') }, ...vars };
  let object;
  const state = objectState(data ? path.join(data, 'athan.db') : ':memory:', { onAlarm: timers ? () => object.alarm().catch((e) => console.log('Wecker', e.message)) : null });
  object = new Ledger(state, env);
  env.LEDGER = { idFromName: (n) => n, get: () => ({ fetch: (u, o) => object.fetch(new Request(u, o)) }) };
  return { env, object, state };
}
