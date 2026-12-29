// Service Worker: Mitteilungen, Offline-Betrieb und Updates.
// BUILD und SHELL schreibt scripts/build.mjs: BUILD ist die Prüfsumme über alle Dateien – jede Änderung ist eine
// neue Version, und eine Version besteht immer aus genau zueinander passenden Dateien (nie halb alt, halb neu).
const BUILD = 'd42eac99fd';
const SHELL = ["./","audio/dua-after-athan.mp3","config.json","css/app.css","fonts/amiri.woff","icons/apple-touch-icon.png","icons/badge-96.png","icons/icon-192.png","icons/icon-ramadan-192.png","icons/icon-ramadan.svg","icons/icon.svg","img/bogen-hoch.svg","img/bogen.svg","img/makkah.svg","js/app.js","js/astro.js","js/athan.js","js/audio.js","js/boot.js","js/export.js","js/fenster.js","js/figur.js","js/gebet-plan.js","js/gebet-ton.js","js/gebet.js","js/hijri.js","js/i18n.js","js/iphone.js","js/magnet.js","js/month.js","js/palette.js","js/platform.js","js/praytimes.js","js/qibla.js","js/settings.js","js/sky.js","js/sonne.js","js/spuerbar.js","js/state.js","js/store.js","js/text-ar.js","js/text-en.js","js/today.js","js/version.js","js/vollbild.js","js/vorschau.js","manifest.webmanifest","muezzins.json","quran.json","widget/athan-widget.js"];
const CACHE = `athan-app-${BUILD}`;
const KEEP = ['athan-audio', 'athan-gebet', 'athan-state']; // gespeicherte Aufnahmen und Merker überstehen Updates

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const c = await caches.open(CACHE);
    await c.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' })));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    const keys = await caches.keys();
    const old = keys.some((k) => /^athan-v\d/.test(k)); // Version bis 1.10
    for (const k of keys) if (k.startsWith('athan-') && k !== CACHE && !KEEP.includes(k)) await caches.delete(k);
    await self.clients.claim();
    // Seiten der alten Version laden sich nicht selbst neu – im Hintergrund liegende hier auffrischen
    if (old) for (const c of await self.clients.matchAll({ type: 'window' })) if (c.visibilityState === 'hidden') c.navigate?.(c.url).catch(() => {});
  })());
});

self.addEventListener('fetch', (e) => {
  const r = e.request, url = new URL(r.url);
  if (r.method !== 'GET' || url.origin !== location.origin || url.pathname.includes('/api/') || r.headers.has('range')) return;
  e.respondWith((async () => {
    const c = await caches.open(CACHE);
    const hit = await c.match(r.mode === 'navigate' ? './' : r, { ignoreSearch: true });
    return hit || fetch(r);
  })());
});

// Die App fragt, welche Version hier bereitliegt
self.addEventListener('message', (e) => { if (e.data?.type === 'build') e.ports[0]?.postMessage(BUILD); });

self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data.json(); } catch { d = { title: 'Athan', body: e.data?.text() || '' }; }
  const opts = {
    body: d.body || '', icon: `icons/icon-${d.ramadan ? 'ramadan-' : ''}192.png`, badge: 'icons/badge-96.png',
    // Kennung pro Gebet und Tag: käme dieselbe Mitteilung ein zweites Mal an, ersetzt sie die erste still
    tag: String(d.tag || 'athan').slice(0, 80), renotify: false, requireInteraction: !!d.athan, vibrate: [180, 90, 180],
    data: { url: d.url || './', prayer: d.prayer, at: d.at, test: d.test === true },
  };
  // zuerst und ohne Umwege die Mitteilung – alles andere darf sie nicht aufhalten
  const shown = self.registration.showNotification(d.title || 'Athan', opts);
  e.waitUntil(Promise.all([shown, d.athan && d.prayer ? tell(d) : null]));
});

// Ist die App gerade offen, spielt sie den Athan
async function tell(d) {
  try {
    for (const c of await self.clients.matchAll({ type: 'window', includeUncontrolled: true })) {
      if (c.visibilityState === 'visible') c.postMessage({ type: 'athan', prayer: d.prayer, at: d.at, test: d.test === true });
    }
  } catch { /* die Mitteilung ist da */ }
}

const STATE = (key) => new URL(`./state/${key}`, self.registration.scope).href;

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const d = e.notification.data || {};
  const url = new URL(d.url || './', self.registration.scope);
  e.waitUntil((async () => {
    if (d.prayer && d.at) {
      const tap = { prayer: d.prayer, at: d.at, test: d.test === true };
      url.searchParams.set('athan', d.prayer);
      url.searchParams.set('at', String(d.at));
      if (d.test) url.searchParams.set('test', '1');
      // merken: das iPhone weckt die App manchmal, ohne ihr die Nachricht zu geben
      await caches.open('athan-state').then((c) => c.put(STATE('tap'), new Response(JSON.stringify({ ...tap, time: Date.now() })))).catch(() => {});
      for (const c of await self.clients.matchAll({ type: 'window', includeUncontrolled: true })) {
        c.postMessage({ type: 'athan', tap: true, ...tap });
        try { return await c.focus(); } catch { /* nächstes Fenster oder neu öffnen */ }
      }
    }
    return self.clients.openWindow(url.href);
  })());
});

// Der Browser hat das Abo ausgetauscht: gleich mit denselben Einstellungen neu anmelden – sonst kämen bis zum
// nächsten Öffnen der App keine Mitteilungen
self.addEventListener('pushsubscriptionchange', (e) => {
  e.waitUntil((async () => {
    const r = await (await caches.open('athan-state')).match(STATE('sync'));
    if (!r) return;
    const { key, ...body } = await r.json();
    const bytes = Uint8Array.from(atob((key + '==='.slice((key.length + 3) % 4)).replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
    const sub = await self.registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes });
    await fetch('api/subscribe', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ subscription: sub.toJSON(), ...body }) });
  })());
});
