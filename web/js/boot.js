// Startet die App.
// 1. Reste der Versionen bis 1.10 löschen: ihr Service Worker lieferte alte Skripte zur neuen Seite aus
//    (dann stand trotz Update noch die alte Version auf dem Handy).
// 2. Selbstheilung: lässt sich die App nicht laden, einmal alles frisch vom Server holen.
(async () => {
  try { const l = JSON.parse(localStorage.getItem('athan.settings.v1') || '{}').lang; if (l) { document.documentElement.lang = l; document.documentElement.dir = l === 'ar' ? 'rtl' : 'ltr'; } } catch { /* privat */ }
  const drop = async (re) => {
    try { for (const k of await caches.keys()) if (re.test(k)) await caches.delete(k); } catch { /* kein Speicher */ }
  };
  await drop(/^athan-v\d/);
  try {
    await (await import('./app.js')).ready;
    try { sessionStorage.removeItem('athan.heal'); } catch { /* privat */ }
  } catch (e) {
    console.error(e);
    let again = false;
    try { again = !sessionStorage.getItem('athan.heal') && navigator.onLine !== false; if (again) sessionStorage.setItem('athan.heal', '1'); } catch { /* privat */ }
    if (again) { await drop(/^athan-app-/); location.reload(); return; }
    document.body.classList.add('ready');
    document.getElementById('bootError').hidden = false;
  }
})();
