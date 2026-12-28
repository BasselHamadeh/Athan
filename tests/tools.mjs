// Werkzeuge für die Tests: entschlüsselt Push-Nachrichten wie ein Handy und spielt die Versand-Zentrale mit
// einer künstlichen Uhr durch (Tage in Sekunden).
import crypto from 'node:crypto';
import { b64u } from '../cloudflare/webpush.js';
import worker, { Ledger, tick } from '../cloudflare/worker.js';
import { localEnv } from '../server/local.mjs';

const hmac = (key, data) => crypto.createHmac('sha256', key).update(data).digest();
/** Gegenstück zu encryptPayload – so entschlüsselt der Browser (RFC 8291). */
export function decryptPayload(body, uaPrivate, auth) {
  const dec = (s) => Buffer.from(b64u.dec(s));
  const salt = body.subarray(0, 16), idlen = body[20], asPublic = body.subarray(21, 21 + idlen), ct = body.subarray(21 + idlen);
  const ecdh = crypto.createECDH('prime256v1'); ecdh.setPrivateKey(dec(uaPrivate));
  const ikm = hmac(hmac(dec(auth), ecdh.computeSecret(asPublic)), Buffer.concat([Buffer.from('WebPush: info\0', 'latin1'), ecdh.getPublicKey(), asPublic, Buffer.from([1])]));
  const prk = hmac(salt, ikm);
  const d = crypto.createDecipheriv('aes-128-gcm', hmac(prk, Buffer.from('Content-Encoding: aes128gcm\0\x01', 'latin1')).subarray(0, 16), hmac(prk, Buffer.from('Content-Encoding: nonce\0\x01', 'latin1')).subarray(0, 12));
  d.setAuthTag(ct.subarray(ct.length - 16));
  const plain = Buffer.concat([d.update(ct.subarray(0, ct.length - 16)), d.final()]);
  let end = plain.length - 1; while (end >= 0 && plain[end] === 0) end--;
  if (plain[end] !== 2) throw new Error('falscher Trenner');
  return plain.subarray(0, end);
}

/** Schlüssel eines Handys */
export function phoneKeys() {
  const ua = crypto.createECDH('prime256v1'); ua.generateKeys();
  return { priv: b64u.enc(ua.getPrivateKey()), keys: { p256dh: b64u.enc(ua.getPublicKey()), auth: b64u.enc(crypto.randomBytes(16)) } };
}

/** Eine kleine Welt: Worker, Versand-Zentrale, Push-Dienst und Bark – alles mit künstlicher Uhr. */
export function world(start, vars = {}) {
  const { env, object, state } = localEnv(Ledger, { timers: false, vars: { ATHAN_TEST_ENDPOINTS: '1', ...vars } });
  const real = globalThis.fetch;
  const w = {
    env, object, state, now: start, inbox: [], bark: [], phones: new Map(), kvWrites: 0,
    status: () => 201,          // Antwort des Push-Dienstes je Handy
    barkReply: () => ({ code: 200, message: 'success' }),
    cronDelay: () => 1500,      // Cloudflare startet den Minutentakt immer etwas zu spät
    cron: true, alarms: true,
  };
  const put = env.ATHAN.put.bind(env.ATHAN);
  env.ATHAN.put = async (...a) => { w.kvWrites++; if (w.kvBroken) throw new Error('KV-Tageslimit'); return put(...a); };
  object.clock = () => w.now;
  object.wait = async (ms) => { w.now += ms; };
  globalThis.fetch = async (u, o = {}) => {
    const url = String(u?.url || u);
    if (url === 'https://api.day.app/push') {
      const b = JSON.parse(o.body);
      const r = await w.barkReply(b, w.bark.length);
      if (r instanceof Error) { w.bark.push({ ...b, at: w.now, failed: true }); throw r; }
      w.bark.push({ ...b, at: w.now, failed: r.code !== 200 });
      return Response.json(r, { status: r.code === 200 ? 200 : r.http || 400 });
    }
    const path = /^https:\/\/push\.test\/(.+)$/.exec(url)?.[1];
    if (path) {
      const id = decodeURIComponent(path);
      const p = w.phones.get(id), st = await w.status(id, w.now);
      if (st instanceof Error) throw st;
      const reply = typeof st === 'object' ? st : { status: st };
      if (reply.status === 201) w.inbox.push({ to: p?.name || id, id, at: w.now, ttl: o.headers.TTL, urgency: o.headers.Urgency, authz: o.headers.Authorization, msg: JSON.parse(decryptPayload(Buffer.from(o.body), p.priv, p.keys.auth).toString()) });
      return new Response(reply.text || null, { status: reply.status });
    }
    return w.net ? w.net(url, o) : real(u, o);
  };
  w.close = () => { globalThis.fetch = real; state.close(); };

  // jede Anfrage von einer anderen Internet-Adresse (die Bremse gegen Missbrauch zählt pro Adresse)
  let ip = 0;
  w.call = (path, opts = {}) => worker.fetch(new Request('https://athan.test' + path, { ...opts, headers: { 'cf-connecting-ip': `10.0.${++ip >> 8}.${ip & 255}`, ...opts.headers } }), env);
  w.post = (path, body, headers = {}) => w.call(path, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) });
  /** Ein Handy: name, Einstellungen, Geräte-Kennung */
  w.phone = (name, settings, extra = {}) => {
    const p = { name, settings, device: extra.device ?? crypto.createHash('md5').update(name).digest('hex'), n: 0, ...phoneKeys(), ...extra };
    p.fresh = () => { p.id = `${name}-${++p.n}`; w.phones.set(p.id, p); return p; };
    p.sub = () => ({ endpoint: `https://push.test/${encodeURIComponent(p.id)}`, keys: p.keys });
    p.sync = async (s, more = {}) => { if (s) p.settings = s; const r = await w.post('/api/subscribe', { subscription: p.sub(), device: p.device || undefined, widget: p.widget, settings: p.settings, ...more }); return { status: r.status, ...(await r.json()) }; };
    p.got = (f = () => true) => w.inbox.filter((x) => x.to === name && f(x));
    return p.fresh();
  };
  /** Uhr bis `to` laufen lassen: Wecker und Minutentakt in der richtigen Reihenfolge */
  w.until = async (to) => {
    let minute = Math.floor(w.now / 60000) * 60000 + 60000;
    for (;;) {
      const a = w.alarms ? await state.storage.getAlarm() : null;
      const c = w.cron ? minute + w.cronDelay() : Infinity;
      const t = Math.min(a ?? Infinity, c);
      if (t > to) break;
      w.now = Math.max(w.now, t);
      if (a != null && a <= c) { await state.storage.deleteAlarm(); await object.alarm(); }
      else { await tick(minute, env); minute += 60000; }
    }
    w.now = Math.max(w.now, to);
  };
  return w;
}
