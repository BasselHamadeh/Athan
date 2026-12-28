// Zustellen: Athan-Ton über Bark (iPhone) oder Web-Push. Bei Störungen beim Push-Dienst wird wiederholt –
// eine Mitteilung geht nicht verloren, nur weil Apple oder Google gerade kurz nicht antworten.
import { barkPayload, BARK_URL } from '../server/core.mjs';
import appConfig from '../web/config.json' with { type: 'json' };
import { sendPush } from './webpush.js';

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const subject = (env) => env.VAPID_SUBJECT || 'https://github.com/BasselHamadeh/Athan';
// Öffentliche Adresse (für die Athan-Töne, die Bark lädt)
export const publicOrigin = (env) => { try { return new URL(env.APP_URL || appConfig.appUrl).origin; } catch { return ''; } };

const PAUSES = [1500, 5000];                                          // nach dem 1. und 2. Fehlversuch
const retry = (status) => status === 0 || status === 429 || status >= 500; // vorübergehend – noch einmal versuchen
export const isDead = (status) => status === 404 || status === 410;    // Abo gibt es nicht mehr (App gelöscht, neu angemeldet)
// Abo passt nicht (mehr) zu unserem Schlüssel → die App soll sich beim nächsten Öffnen neu anmelden
export const wrongKey = (r) => (r.status === 400 || r.status === 401 || r.status === 403) && /vapid|pkhash|credentials/i.test(r.text || '');

async function sendBark(env, s, data) {
  const r = await fetch(env.BARK_URL || BARK_URL, {
    method: 'POST', headers: { 'Content-Type': 'application/json; charset=utf-8' },
    body: JSON.stringify(barkPayload(s.settings, data, publicOrigin(env))), signal: AbortSignal.timeout(8000),
  });
  const j = await r.json().catch(() => ({}));
  const ok = r.ok && (j.code === undefined || j.code === 200);
  return { ok, status: ok ? 200 : r.ok ? +j.code || 400 : r.status, text: String(j.message || '').slice(0, 200) };
}

/** Eine Mitteilung zustellen. Ergebnis: { status, via, text } – 2xx = angenommen. */
export async function deliver(env, vapid, s, data, ttl, { wait = sleep, slot = (job) => job() } = {}) {
  if (s.settings.bark) {
    for (let i = 0; i < 2; i++) {
      try {
        const r = await slot(() => sendBark(env, s, data));
        if (r.ok) return { status: 201, via: 'bark' };
        console.log('Bark abgelehnt', r.status, r.text);
        if (!retry(r.status)) break;
      } catch (e) {
        // keine Antwort in 8 s: Bark hat die Mitteilung vermutlich trotzdem zugestellt – kein zweiter Versand
        console.log('Bark ohne Antwort', e.message);
        if (/timeout|abort/i.test(`${e.name} ${e.message}`)) return { status: 202, via: 'bark' };
      }
      if (i === 0) await wait(PAUSES[0]);
    }
    if (data.dua) return { status: 503, via: 'bark' }; // der zweite Ton ist nur etwas für Bark
    // Bark geht gerade nicht → Mitteilung über Web-Push, damit das Gebet nicht untergeht
  }
  for (let i = 0; ; i++) {
    let r;
    try { r = await slot(() => sendPush(s.subscription, data, vapid, subject(env), { ttl })); }
    catch (e) { r = { status: 0, text: e.message }; }
    if (r.status >= 200 && r.status < 300) return { status: r.status, via: 'push' };
    console.log('Push abgelehnt', r.status, r.text);
    if (!retry(r.status) || i >= PAUSES.length) return { ...r, via: 'push' };
    await wait(PAUSES[i]);
  }
}
