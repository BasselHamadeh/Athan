// iPhone-App vom Startbildschirm: iOS öffnet sie um die Höhe der Statusleiste zu kurz – unten bliebe ein leerer
// Streifen. Auf volle Höhe zieht iOS sie erst, wenn die Seite höher ist als dieser Ausschnitt. Die Startseite war
// immer genau so hoch wie er, deshalb half nur ein Wechsel des Reiters. Jetzt ist jede Seite so hoch wie der ganze
// Bildschirm (--vh in app.css). Hier: die Leiste unten erst zeigen, wenn sie an ihrem Platz ist, und nachhelfen,
// falls iOS damit nicht zufrieden ist.
const root = document.documentElement.classList;
/** Fehlt unten ein Streifen? (nur hochkant und im Vollbild vergleichbar) */
const short = () => { const gap = innerWidth === screen.width ? screen.height - innerHeight : 0; return gap > 15 && gap < 80; };

let timers = null;
function done() {
  timers?.forEach(clearTimeout); timers = null;
  root.remove('short', 'tall');
  root.toggle('low', short()); // hilft nichts: lieber alles in den kleineren Ausschnitt einpassen
}
function check(opening = false) {
  if (!short()) { done(); return; }
  if (timers || root.contains('low')) return;
  if (opening) root.add('short'); // später, mitten in der Benutzung, bleibt die Leiste stehen
  timers = [
    setTimeout(() => { root.add('tall'); }, 900),    // die Seite deutlich höher machen, wie beim Reiterwechsel
    setTimeout(() => { root.remove('short'); }, 1100),
    setTimeout(done, 3000),
  ];
}
export function fillScreen() {
  if (!navigator.standalone) return; // gibt es nur in Safari
  root.add('installed');
  check(true);
  addEventListener('resize', () => check());
}
