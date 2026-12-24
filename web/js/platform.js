// Plattform-Schicht: Windows-App (lokale API) oder Web/PWA (optional mit eigenem Push-Server)

const meta = document.querySelector('meta[name="athan-desktop"]');
export const isDesktop = !!meta;
const token = meta?.content || '';

export const isIOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
// Nur das iPhone selbst (Widget per Scriptable, Bark) – nicht iPad, Mac oder Windows
export const isIPhone = !isDesktop && /iPhone|iPod/.test(navigator.userAgent) && navigator.maxTouchPoints > 0;
export const isStandalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

export async function api(path, { method = 'GET', body, raw } = {}) {
  const headers = { 'X-Athan-Token': token };
  let payload = body;
  if (body !== undefined && !raw) { headers['Content-Type'] = 'application/json'; payload = JSON.stringify(body); }
  const r = await fetch(path, { method, headers, body: payload, cache: 'no-store' });
  if (!r.ok) throw new Error(`${r.status} ${await r.text().catch(() => '')}`.trim());
  const ct = r.headers.get('content-type') || '';
  return ct.includes('json') ? r.json() : r.text();
}

export function desktopAudioUrl(id) { return `/api/audio/${encodeURIComponent(id)}?t=${encodeURIComponent(token)}`; }

// ---------- Web: Service Worker & Push-Server ----------
let swReg = null;
export async function registerSW() {
  if (isDesktop || !('serviceWorker' in navigator)) return null;
  try { swReg = await navigator.serviceWorker.register('sw.js', { scope: './' }); } catch { swReg = null; }
  return swReg;
}

let serverInfo; // { push: boolean, vapidPublicKey }
export async function detectServer() {
  if (isDesktop) return null;
  if (serverInfo !== undefined) return serverInfo;
  try {
    const r = await fetch('api/config', { cache: 'no-store' });
    serverInfo = r.ok && (r.headers.get('content-type') || '').includes('json') ? await r.json() : null;
  } catch { serverInfo = null; }
  return serverInfo;
}

export const notifSupported = () => 'Notification' in window;
export const notifPermission = () => (notifSupported() ? Notification.permission : 'unsupported');

export async function requestNotifications() {
  if (!notifSupported()) return 'unsupported';
  if (Notification.permission === 'granted') return 'granted';
  try { return await Notification.requestPermission(); } catch { return Notification.permission; }
}

export async function showNotification(title, opts = {}) {
  if (isDesktop) {
    try { await api('/api/notify', { method: 'POST', body: { title, body: opts.body || '' } }); return true; }
    catch { return false; }
  }
  if (notifPermission() !== 'granted') return;
  const { onClick, ...notificationOpts } = opts;
  const o = { icon: 'icons/icon-192.png', badge: 'icons/badge-96.png', renotify: !!opts.tag, ...notificationOpts };
  try {
    const reg = swReg || (await navigator.serviceWorker?.getRegistration());
    if (reg) { await reg.showNotification(title, o); return true; }
  } catch { /* weiter mit Fallback */ }
  try {
    const n = new Notification(title, o);
    if (onClick) n.onclick = onClick;
    return true;
  } catch { return false; }
}

function b64uToBytes(s) {
  const pad = '='.repeat((4 - (s.length % 4)) % 4);
  const b = atob((s + pad).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(b, (c) => c.charCodeAt(0));
}

export const pushSupported = () => !isDesktop && 'PushManager' in window && 'serviceWorker' in navigator;

export async function currentPushSubscription() {
  if (!pushSupported()) return null;
  const reg = swReg || (await navigator.serviceWorker.getRegistration());
  return reg ? reg.pushManager.getSubscription() : null;
}

/** Abo anlegen oder aktualisieren und dem eigenen Server die Einstellungen schicken. */
export async function syncPush(settings) {
  const info = await detectServer();
  if (!info?.push || !pushSupported() || notifPermission() !== 'granted' || !settings.location) return { ok: false, reason: !info?.push ? 'no-server' : 'no-permission' };
  const reg = swReg || (await navigator.serviceWorker.ready);
  let sub = await reg.pushManager.getSubscription();
  const key = b64uToBytes(info.vapidPublicKey);
  if (sub) {
    const cur = sub.options?.applicationServerKey ? new Uint8Array(sub.options.applicationServerKey) : null;
    if (cur && (cur.length !== key.length || cur.some((v, i) => v !== key[i]))) { await sub.unsubscribe(); sub = null; }
  }
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
  const { location, calc, modes, pre, clock, hijriAdj, sound, volume } = settings;
  const bark = settings.bark?.key ? settings.bark : null; // iPhone: Athan-Ton über Bark
  const r = await fetch('api/subscribe', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ subscription: sub.toJSON(), device: deviceId(), settings: { location, calc, modes, pre, clock, hijriAdj, sound, volume, bark } }),
  });
  if (!r.ok) throw new Error('Server lehnte das Abo ab (' + r.status + ')');
  setPushOn(true);
  const j = await r.json().catch(() => ({}));
  return { ok: true, others: +j.others || 0 }; // others: weitere Athan-Installationen in der Nähe
}

/** „Nur dieses Gerät“: andere Abos in der Nähe beim Server abmelden (z. B. eine alte zweite Athan-App). */
export async function pruneOthers() {
  const sub = await currentPushSubscription();
  if (!sub) return null;
  const r = await fetch('api/prune', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ endpoint: sub.endpoint }) });
  return r.ok ? r.json() : null;
}

// Merkt sich (auch über App-Neustarts), dass dieses Gerät seine Mitteilungen vom Server bekommt.
// Wird sofort beim Start gelesen – so zeigt die App nie zusätzlich eine eigene Mitteilung.
export const pushOn = () => { try { return localStorage.getItem('athan.push') === '1'; } catch { return false; } };
export function setPushOn(on) { try { if (on) localStorage.setItem('athan.push', '1'); else localStorage.removeItem('athan.push'); } catch { /* privat */ } }

// Feste Kennung dieses Geräts (nur für den eigenen Server): ersetzt dort ältere Abos desselben Geräts,
// damit nie zwei Mitteilungen für dasselbe Gebet ankommen.
export function deviceId() {
  try {
    let id = localStorage.getItem('athan.device');
    if (!/^[0-9a-f]{32}$/.test(id || '')) {
      id = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');
      localStorage.setItem('athan.device', id);
    }
    return id;
  } catch { return undefined; }
}

/** Test über den Server. Antwort: { ok, via: 'bark' | 'push', scheduled } */
export async function testPush(delay = 0) {
  const sub = await currentPushSubscription();
  if (!sub) return false;
  const r = await fetch('api/test', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ endpoint: sub.endpoint, delay }) });
  if (!r.ok) return false;
  return (await r.json().catch(() => ({}))) || {};
}
