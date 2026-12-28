// Athan auf Cloudflare Workers (kostenlos): liefert die Web-App aus, nimmt die Anmeldungen der Handys an und
// hält die Athan-Aufnahmen bereit. Wer wann welche Mitteilung bekommt, regelt die Versand-Zentrale (ledger.js).
import { cleanSettings, cleanSubscription, subId, messagesFor, httpError, isAudio, normalizeSubs, destOf } from '../server/core.mjs';
import catalog from '../web/muezzins.json' with { type: 'json' };
import quran from '../web/quran.json' with { type: 'json' };
import { deliver } from './deliver.js';
export { Ledger } from './ledger.js';

const SEC = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'X-Frame-Options': 'DENY',
  'Strict-Transport-Security': 'max-age=31536000',
};
const json = (obj, status = 200) => new Response(JSON.stringify(obj), { status, headers: { ...SEC, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });
// einfache Bremse pro IP (je Worker-Instanz) gegen Missbrauch der Schreib-Endpunkte
const hits = new Map();
function limited(req, bucket, max, windowMs = 60000) {
  const ip = req.headers.get('cf-connecting-ip') || 'local';
  const k = `${bucket}|${ip}`, now = Date.now();
  const h = hits.get(k);
  if (!h || now - h.t > windowMs) { if (hits.size > 5000) hits.clear(); hits.set(k, { t: now, n: 1 }); return false; }
  return ++h.n > max;
}

/** Frage an die Versand-Zentrale. Antwortet sie nicht oder unverständlich, gibt es einen Fehler. */
async function central(env, path, body) {
  const stub = env.LEDGER.get(env.LEDGER.idFromName('athan'));
  const r = await stub.fetch(`https://zentrale${path}`, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : undefined);
  const j = await r.json();
  if (r.status >= 500 && !j.via) throw httpError(503, 'Gerade nicht erreichbar');
  return { status: r.status, body: j };
}

async function readJSON(req, max = 16384) {
  if (!(req.headers.get('content-type') || '').includes('application/json')) throw httpError(415, 'JSON erwartet');
  const len = +(req.headers.get('content-length') || 0);
  if (len > max) throw httpError(413, 'Zu groß');
  const text = await req.text();
  if (text.length > max) throw httpError(413, 'Zu groß');
  try { return JSON.parse(text || '{}'); } catch { throw httpError(400, 'Kein gültiges JSON'); }
}

// Kennung eines Abos aus seiner Adresse (gleich geschrieben wie bei der Anmeldung)
const endpointId = (e) => { try { return subId(new URL(String(e)).href); } catch { throw httpError(400, 'Endpoint ungültig'); } };

async function api(req, env, url) {
  const p = url.pathname;
  if (p === '/api/config') {
    if (req.method !== 'GET') return json({ error: 'GET erwartet' }, 405);
    // Schlüssel aus dem KV (schnell); nur wenn dort nichts liegt, erzeugt ihn die Zentrale – nie zwei verschiedene
    const v = await env.ATHAN.get('vapid', 'json').catch(() => null);
    return json({ push: true, audio: true, vapidPublicKey: v?.publicKey || (await central(env, '/vapid')).body.publicKey });
  }
  if (p === '/api/health') {
    // Für die Prüfung nach dem Veröffentlichen: läuft die Versand-Zentrale, ist der Wecker gestellt? (keine Daten, nur ja/nein)
    if (req.method !== 'GET') return json({ error: 'GET erwartet' }, 405);
    if (limited(req, 'health', 20)) return json({ error: 'Zu viele Anfragen' }, 429);
    const r = await central(env, '/ping').catch(() => null);
    return json({ ok: true, ledger: r?.body.ok === true, planned: r?.body.planned === true });
  }
  if (p === '/api/widget') {
    // iPhone-Widget fragt Ort und Berechnung ab – Schlüssel = zufällige Kennung aus der App (nicht erratbar)
    if (req.method !== 'GET') return json({ error: 'GET erwartet' }, 405);
    const id = url.searchParams.get('id') || '';
    if (!/^[0-9a-f]{32}$/.test(id)) return json({ error: 'Kennung ungültig' }, 400);
    const r = await central(env, '/widget?id=' + id);
    return json(r.body, r.status);
  }
  if (req.method !== 'POST') return json({ error: 'POST erwartet' }, 405);
  const origin = req.headers.get('origin');
  if (origin && origin !== url.origin) return json({ error: 'Fremde Herkunft' }, 403);
  const body = await readJSON(req);
  const allowAny = env.ATHAN_TEST_ENDPOINTS === '1';

  if (p === '/api/subscribe') {
    if (limited(req, 'sub', 60)) return json({ error: 'Zu viele Anfragen' }, 429);
    const subscription = cleanSubscription(body.subscription, allowAny);
    const settings = cleanSettings(body.settings);
    const r = await central(env, '/put', { id: await subId(subscription.endpoint), subscription, settings, device: body.device, widget: body.widget, takeover: body.takeover === true });
    return json(r.body, r.status);
  }
  if (p === '/api/unsubscribe') {
    const r = await central(env, '/remove', { id: await endpointId(body.endpoint) });
    return json(r.body, r.status);
  }
  if (p === '/api/test') {
    const r = await central(env, '/test', { id: await endpointId(body.endpoint), delay: +body.delay || 0 });
    return json(r.body, r.status);
  }
  // „Nur dieses Gerät“ gab es bis Version 1.10 und hätte auch die Handys der Familie abgemeldet – entfernt niemanden mehr
  if (p === '/api/prune') return json({ ok: true, removed: 0 });
  return json({ error: 'Unbekannt' }, 404);
}

// Aufnahmen einmal holen und im KV ablegen – danach schnell, auch wenn die Quelle hakt.
async function audio(req, env, id) {
  const v = catalog.voices.find((x) => x.id === id);
  if (!v) return new Response('Unbekannte Stimme', { status: 404, headers: SEC });
  return stored(req, env, 'audio:' + id, v.src);
}

// Rezitation fürs Gebet, Vers für Vers: /quran/<Rezitator>/<Sure und Vers, je drei Stellen>. Die Handys behalten sie selbst;
// al-Fatiha und die kurzen Suren liegen zusätzlich im KV, damit das Gebet nicht an der Quelle hängt.
async function recitation(req, env, id, sura, ayah) {
  const rec = quran.reciters.find((x) => x.id === id);
  if (!rec || !(ayah >= 1 && ayah <= quran.ayahs[sura - 1])) return new Response('Unbekannter Vers', { status: 404, headers: SEC });
  if (limited(req, 'quran', 600)) return new Response('Zu viele Anfragen', { status: 429, headers: SEC });
  const pad = (n) => String(n).padStart(3, '0'), key = pad(sura) + pad(ayah);
  const n = quran.ayahs.slice(0, sura - 1).reduce((a, b) => a + b, ayah);
  return stored(req, env, sura === 1 || sura >= 93 ? `quran:${id}:${key}` : null, rec.src.map((s) => s.replace('{id}', key).replace('{n}', n)));
}

/** Aufnahme aus dem KV; fehlt sie dort, aus der ersten erreichbaren Quelle holen und (mit key) ablegen. */
async function stored(req, env, key, sources) {
  let buf = key && await env.ATHAN.get(key, 'arrayBuffer');
  for (const src of buf ? [] : sources) {
    try {
      const r = await fetch(src, { redirect: 'follow', headers: { 'User-Agent': 'Mozilla/5.0 AthanApp/1.1' } });
      if (!r.ok) continue;
      const b = await r.arrayBuffer();
      if (b.byteLength > 20e6 || !isAudio(new Uint8Array(b, 0, Math.min(16, b.byteLength)))) continue;
      buf = b;
      if (key) await env.ATHAN.put(key, b).catch((e) => console.log('KV', key, e.message)); // Tagesmenge voll: ausliefern, nur nicht ablegen
      break;
    } catch (e) { console.log('Audio', key || src, e.message); }
  }
  if (!buf) return new Response('Quelle nicht erreichbar', { status: 502, headers: SEC });
  return ranged(req, buf, 'audio/mpeg');
}

function ranged(req, buf, type) {
  const size = buf.byteLength;
  const base = { ...SEC, 'Content-Type': type, 'Accept-Ranges': 'bytes', 'Cache-Control': 'public, max-age=2592000, immutable' };
  const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get('range') || '');
  if (!m || (m[1] === '' && m[2] === '')) {
    return new Response(req.method === 'HEAD' ? null : buf, { headers: { ...base, 'Content-Length': String(size) } });
  }
  let start = m[1] === '' ? size - +m[2] : +m[1];
  let end = m[1] !== '' && m[2] !== '' ? +m[2] : size - 1;
  if (start < 0) start = 0;
  if (start >= size || end < start) return new Response(null, { status: 416, headers: { ...base, 'Content-Range': `bytes */${size}` } });
  end = Math.min(end, size - 1);
  return new Response(req.method === 'HEAD' ? null : buf.slice(start, end + 1), {
    status: 206, headers: { ...base, 'Content-Range': `bytes ${start}-${end}/${size}`, 'Content-Length': String(end - start + 1) },
  });
}

/**
 * Minutentakt: Absicherung für den Wecker der Versand-Zentrale. Antwortet sie nicht, verschickt der Notbetrieb die
 * Mitteilungen dieser Minute aus der Kopie im KV-Speicher und hinterlässt, was er geschickt hat – holt die Zentrale
 * später nach, sendet sie das nicht noch einmal.
 */
export async function tick(scheduledTime, env) {
  try { return (await central(env, '/run', {})).body; }
  catch (e) { console.log('Zentrale antwortet nicht', e.message); }
  const alive = await central(env, '/ping').then((r) => r.body.ok === true, () => false);
  if (alive) return { sent: 0, skipped: true }; // sie läuft: ihr Wecker holt es nach
  return emergency(scheduledTime, env);
}

async function emergency(scheduledTime, env) {
  const minute = Math.floor(scheduledTime / 60000) * 60000;
  const { subs } = normalizeSubs((await env.ATHAN.get('subs', 'json')) || []);
  const due = new Map();
  for (const s of subs) for (const m of messagesFor(s.settings, minute - 60000, minute)) {
    const k = `${destOf(s)}|${m.key}`;
    if (!due.has(k)) due.set(k, { s, m });
  }
  if (!due.size) return { sent: 0, emergency: true };
  const mark = `ersatz:${minute}`;
  if (await env.ATHAN.get(mark)) return { sent: 0, skipped: true }; // Takt doppelt ausgelöst
  await env.ATHAN.put(mark, JSON.stringify([...due.keys()]), { expirationTtl: 3600 }).catch((e) => console.log('KV', e.message));
  const vapid = await env.ATHAN.get('vapid', 'json');
  if (!vapid?.publicKey) return { sent: 0, emergency: true };
  await Promise.all([...due.values()].slice(0, 40).map(({ s, m }) => deliver(env, vapid, s, m.data, m.ttl)));
  return { sent: due.size, emergency: true };
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    try {
      if (url.pathname.startsWith('/api/')) return await api(req, env, url);
      if (url.pathname === '/athan.caf' && req.method === 'GET') {
        // Athan-Ton zum Importieren in Bark („Custom Sounds“) – heißt immer athan.caf
        const v = /^[a-z0-9_]{1,40}$/.test(url.searchParams.get('v') || '') ? url.searchParams.get('v') : 'makkah_mulla';
        const r = await env.ASSETS.fetch(new Request(new URL(`/sounds/${v}.caf`, url.origin)));
        if (!r.ok) return new Response('Ton nicht gefunden', { status: 404, headers: SEC });
        return new Response(r.body, { headers: { ...SEC, 'Content-Type': 'audio/x-caf', 'Content-Disposition': 'attachment; filename="athan.caf"', 'Cache-Control': 'no-store' } });
      }
      const m = /^\/audio\/([a-z0-9_]{1,40})$/.exec(url.pathname);
      if (m && (req.method === 'GET' || req.method === 'HEAD')) return await audio(req, env, m[1]);
      const q = /^\/quran\/([a-z]{1,20})\/(\d{3})(\d{3})$/.exec(url.pathname);
      if (q && (req.method === 'GET' || req.method === 'HEAD')) return await recitation(req, env, q[1], +q[2], +q[3]);
      return env.ASSETS.fetch(req);
    } catch (e) {
      return json({ error: e.status ? e.message : 'Ungültige Anfrage' }, e.status || 400);
    }
  },
  async scheduled(event, env, ctx) {
    ctx.waitUntil(tick(event.scheduledTime, env).then((r) => { if (r.sent || r.emergency) console.log('Minutentakt', JSON.stringify(r)); }));
  },
};
