// Plattform-Schicht: Windows-App (lokale API) oder Web-App (mit Push-Server)

const meta = document.querySelector('meta[name="athan-desktop"]');
export const isDesktop = !!meta;
const token = meta?.content || '';

export const isIOS = !isDesktop && (/iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));
// Nur das iPhone selbst (Widget per Scriptable, Bark) – nicht iPad, Mac oder Windows
export const isIPhone = !isDesktop && /iPhone|iPod/.test(navigator.userAgent) && navigator.maxTouchPoints > 0;
export const isAndroid = !isDesktop && /Android/.test(navigator.userAgent);
/** Computer: kein Kompass, lässt sich nicht drehen */
export const isComputer = !isIOS && !isAndroid;
export const isStandalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

const read = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const write = (k, v) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { /* privater Modus */ } };

// ---------------- Windows-App ----------------
export async function api(path, { method = 'GET', body, raw } = {}) {
  const headers = { 'X-Athan-Token': token };
  let payload = body;
  if (body !== undefined && !raw) { headers['Content-Type'] = 'application/json'; payload = JSON.stringify(body); }
  const r = await fetch(path, { method, headers, body: payload, cache: 'no-store' });
  if (r.status === 401) renewPage();
  if (!r.ok) throw new Error(`${r.status} ${await r.text().catch(() => '')}`.trim());
  const ct = r.headers.get('content-type') || '';
  return ct.includes('json') ? r.json() : r.text();
}
// Athan wurde neu gestartet (z. B. nach einem Update), das Fenster ist noch das alte: Seite mit neuem Zugang laden
function renewPage() {
  try {
    if (Date.now() - (+sessionStorage.getItem('athan.renew') || 0) < 30000) return;
    sessionStorage.setItem('athan.renew', String(Date.now()));
  } catch { return; }
  location.reload();
}
/** Adresse mit Zugang für <audio> und fetch ohne Kopfzeilen */
export const desktopUrl = (path) => `${path}?t=${encodeURIComponent(token)}`;
export const desktopAudioUrl = (id) => desktopUrl(`/api/audio/${encodeURIComponent(id)}`);

// ---------------- Web: Service Worker ----------------
let swReg = null;
export async function registerSW() {
  if (isDesktop || !('serviceWorker' in navigator)) return null;
  try { swReg = await navigator.serviceWorker.register('sw.js', { scope: './', updateViaCache: 'none' }); } catch { swReg = null; }
  return swReg;
}
const registration = async () => swReg || (await navigator.serviceWorker?.getRegistration()) || null;
/** Nach einer neuen Version fragen. */
export async function checkForUpdate() {
  try { const reg = await registration(); if (!reg) return null; await reg.update(); return reg; } catch { return null; }
}

/** Version, die der aktive Service Worker bereithält (null = keine Antwort). */
export function workerBuild() {
  return new Promise((res) => {
    const c = new MessageChannel();
    c.port1.onmessage = (e) => res(e.data);
    setTimeout(() => res(null), 3000);
    try { navigator.serviceWorker.controller.postMessage({ type: 'build' }, [c.port2]); } catch { res(null); }
  });
}

// Kleiner Speicher, den App und Service Worker teilen
const STATE = 'athan-state';
export async function shared(key, value) {
  try {
    const c = await caches.open(STATE), url = new URL(`./state/${key}`, location.href).href;
    if (value === undefined) { const r = await c.match(url); return r ? await r.json() : null; }
    if (value === null) await c.delete(url);
    else await c.put(url, new Response(JSON.stringify(value), { headers: { 'Content-Type': 'application/json' } }));
  } catch { /* kein Speicher */ }
  return null;
}

// ---------------- Web: Push-Server ----------------
let serverInfo = null, asked = 0, serverState = 'unknown'; // 'ok' | 'none' (Seite ohne Server) | 'down' (gerade nicht erreichbar)
/** { push, audio, vapidPublicKey } oder null */
export async function detectServer() {
  if (isDesktop) return null;
  if (serverInfo || serverState === 'none') return serverInfo;
  if (Date.now() - asked < 20000 && serverState === 'down') return null; // offline: nicht ständig fragen
  asked = Date.now();
  try {
    const r = await fetch('api/config', { cache: 'no-store', signal: AbortSignal.timeout?.(10000) });
    if (r.ok && (r.headers.get('content-type') || '').includes('json')) { serverInfo = await r.json(); serverState = 'ok'; }
    else serverState = r.status >= 500 || r.status === 429 ? 'down' : 'none';
  } catch { serverState = 'down'; }
  return serverInfo;
}
export const serverStatus = () => serverState;

export const notifSupported = () => 'Notification' in window;
export const notifPermission = () => (notifSupported() ? Notification.permission : 'unsupported');
export async function requestNotifications() {
  if (!notifSupported()) return 'unsupported';
  if (Notification.permission !== 'default') return Notification.permission;
  try { return await Notification.requestPermission(); } catch { return Notification.permission; }
}
/** Mitteilung aus der App selbst – nur, wo kein Server zustellt. */
export async function showNotification(title, { onClick, ...opts } = {}) {
  if (isDesktop || notifPermission() !== 'granted') return false;
  const o = { icon: 'icons/icon-192.png', badge: 'icons/badge-96.png', ...opts };
  try { const reg = await registration(); if (reg) { await reg.showNotification(title, o); return true; } } catch { /* ohne Service Worker */ }
  try { const n = new Notification(title, o); if (onClick) n.onclick = onClick; return true; } catch { return false; }
}

function b64uToBytes(s) {
  const b = atob((s + '='.repeat((4 - (s.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(b, (c) => c.charCodeAt(0));
}
export const pushSupported = () => !isDesktop && 'PushManager' in window && 'serviceWorker' in navigator;
export async function currentPushSubscription() {
  if (!pushSupported()) return null;
  try { return (await registration())?.pushManager.getSubscription() || null; } catch { return null; }
}

// Feste Kennungen dieses Geräts (Zufall, 32 Hex-Zeichen): device ersetzt beim Server ältere Abos desselben Geräts,
// widget verbindet das iPhone-Widget – auch wenn das Push-Abo einmal erneuert wird.
function randomId(key) {
  let id = read(key);
  if (!/^[0-9a-f]{32}$/.test(id || '')) {
    id = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');
    write(key, id);
    if (read(key) !== id) return undefined; // privater Modus: lieber ohne Kennung als jedes Mal eine neue
  }
  return id;
}
export const deviceId = () => randomId('athan.device');
export const widgetToken = () => randomId('athan.widget');

/** Seit wann läuft dieser Stand auf diesem Gerät? Gemerkt beim ersten Start nach jedem Update (0 = unbekannt). */
export function installedAt(build) {
  const [known, at] = (read('athan.installed') || '').split(' ');
  if (known === build && +at > 0) return +at;
  const now = Date.now();
  write('athan.installed', `${build} ${now}`);
  return read('athan.installed') ? now : 0;
}

// Merkt sich über App-Neustarts, dass dieses Gerät seine Mitteilungen vom Server bekommt –
// dann zeigt die App nie zusätzlich eine eigene.
export const pushOn = () => read('athan.push') === '1';
export const setPushOn = (on) => write('athan.push', on ? '1' : null);

const postJSON = (path, body) => fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout?.(20000) });

let last = null, running = null, queued = null, newest = null;
/** Ergebnis der letzten Anmeldung (oder null) */
export const lastSync = () => last;
/**
 * Dieses Gerät beim Server anmelden bzw. die Einstellungen aktualisieren.
 * Ergebnis: { ok, next, last, bark, taken } oder { ok: false, reason: 'no-server' | 'no-permission' | 'offline' }
 * Läuft schon eine Anmeldung, folgt danach genau eine weitere mit dem neuesten Stand.
 */
export function syncPush(settings, opts = {}) {
  if (!running) return (running = runSync(settings, opts));
  newest = [settings, { takeover: opts.takeover || newest?.[1].takeover }];
  return (queued ||= running.then(() => { const [s, o] = newest; queued = newest = null; return syncPush(s, o); }));
}
async function runSync(settings, opts) {
  try { last = await doSync(settings, opts); }
  catch (e) { last = { ok: false, reason: 'offline', error: e.message }; }
  finally { running = null; }
  return last;
}

async function doSync(settings, { takeover = false } = {}) {
  if (!pushSupported() || notifPermission() !== 'granted' || !settings.location) return { ok: false, reason: 'no-permission' };
  const info = await detectServer();
  if (!info?.push) return { ok: false, reason: serverState === 'down' ? 'offline' : 'no-server' };
  // erst ein aktiver Service Worker kann Mitteilungen empfangen (beim allerersten Start dauert das einen Moment)
  const reg = await Promise.race([navigator.serviceWorker.ready, new Promise((_, no) => setTimeout(() => no(new Error('Service Worker startet nicht')), 15000))]);
  const key = b64uToBytes(info.vapidPublicKey);
  const subscribe = () => reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
  let sub = await reg.pushManager.getSubscription();
  if (sub) {
    const cur = sub.options?.applicationServerKey ? new Uint8Array(sub.options.applicationServerKey) : null;
    if (cur && (cur.length !== key.length || cur.some((v, i) => v !== key[i]))) { await sub.unsubscribe().catch(() => {}); sub = null; }
  }
  sub ||= await subscribe();
  const { lang, location, calc, modes, pre, clock, hijriAdj, sound, volume } = settings;
  const bark = settings.bark?.key ? settings.bark : null; // iPhone: Athan-Ton über Bark
  const body = { device: deviceId(), widget: widgetToken(), settings: { lang, location, calc, modes, pre, clock, hijriAdj, sound, volume, bark }, ...(takeover ? { takeover: true } : {}) };
  let r = await postJSON('api/subscribe', { subscription: sub.toJSON(), ...body });
  if (r.status === 409) {
    // Der Push-Dienst kennt dieses Abo nicht mehr: ein neues holen – sonst käme nie wieder etwas an
    await sub.unsubscribe().catch(() => {});
    sub = await subscribe();
    r = await postJSON('api/subscribe', { subscription: sub.toJSON(), ...body });
  }
  let j = r.ok ? await r.json().catch(() => ({})) : null;
  if (j?.twin) { // ein zweites Handy hat dieselbe Kennung (aus einer Sicherung eingerichtet): ab jetzt eine eigene
    write('athan.device', null);
    body.device = deviceId();
    r = await postJSON('api/subscribe', { subscription: sub.toJSON(), ...body });
    j = r.ok ? await r.json().catch(() => ({})) : null;
  }
  if (!j) return { ok: false, reason: 'offline', error: `Server ${r.status}` };
  setPushOn(true);
  shared('sync', { ...body, takeover: undefined, key: info.vapidPublicKey }); // falls der Browser das Abo austauscht (sw.js)
  return { ok: true, next: j.next || null, last: j.last || null, bark: j.bark === true, taken: j.taken === true };
}

/** Test über den Server: sofort oder nach `delay` Sekunden (Handy sperren). Antwort { ok, via, at, wait } */
export async function testPush(delay = 0) {
  const sub = await currentPushSubscription();
  if (!sub) return { ok: false };
  try {
    const r = await postJSON('api/test', { endpoint: sub.endpoint, delay });
    const j = await r.json().catch(() => ({}));
    return { ok: r.ok, wait: r.status === 429, ...j };
  } catch { return { ok: false }; }
}
