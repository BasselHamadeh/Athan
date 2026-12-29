// Ein spürbares Zeichen, zum Beispiel wenn die Richtung zur Qibla stimmt.
// Android vibriert. Apple lässt Web-Apps nicht vibrieren; einen echten Tick gibt auf dem iPhone nur ein eingebauter
// Schalter (<input switch>), wenn er unter einem ruhenden Finger umspringt: Safari verfolgt den Finger nach 0,2 s
// Halten und vergleicht ihn bei jeder kleinsten Bewegung mit der Mitte des Schalters (WebKit, CheckboxSwitch.cpp).
// Deshalb liegt ein unsichtbarer, sehr breiter Schalter über dem Kompass. Stimmt die Richtung, rückt er unter dem
// Daumen zur Seite, der Finger liegt dann auf der anderen Hälfte – und das iPhone tickt.
const HOLD = 230, PAUSE = 90, TICKS = 3;

/** 'vibrate' = das Gerät vibriert, 'thumb' = tickt unter dem ruhenden Daumen (iPhone ab iOS 17.4), '' = nur Bild und Ton */
export const feels = 'vibrate' in navigator ? 'vibrate' : /iPhone/.test(navigator.userAgent) && 'switch' in HTMLInputElement.prototype ? 'thumb' : '';

let box = null;
let on = false;     // Zeichen gewünscht (die Richtung stimmt)
let held = false;   // der Daumen liegt lange genug
let left = 0;       // Ticks, die noch kommen
let shifted = false; // der Schalter ist gerückt, die nächste Bewegung löst den Tick aus
let timer = 0;

function fresh() {
  const i = document.createElement('input');
  i.type = 'checkbox'; i.tabIndex = -1; i.setAttribute('switch', '');
  box.classList.remove('over');
  box.replaceChildren(i);
}
function shift() {
  if (!held || shifted || left < 1) return;
  box.classList.toggle('over');
  void box.firstChild.offsetLeft; // neue Lage sofort berechnen
  shifted = true;
}
function lift(e) {
  if (e.touches.length) return;
  box.firstChild.disabled = true; // sonst zählt das Loslassen als Umschalten und tickt auch
  if (e.cancelable) e.preventDefault();
  clearTimeout(timer);
  held = shifted = false; left = 0;
  setTimeout(fresh);
}
/** el: Fläche für den Daumen */
export function initFeel(el) {
  if (feels !== 'thumb') return;
  box = el;
  fresh();
  box.addEventListener('touchstart', (e) => {
    if (e.touches.length > 1) return;
    clearTimeout(timer);
    timer = setTimeout(() => { held = true; left = on ? TICKS : 0; shift(); }, HOLD);
  });
  box.addEventListener('touchmove', () => {
    if (!shifted) return;
    shifted = false; left--;
    timer = setTimeout(shift, PAUSE);
  });
  box.addEventListener('touchend', lift);
  box.addEventListener('touchcancel', lift);
}
/** Zeichen geben (true) oder zurücknehmen (false) */
export function feel(now) {
  on = now; left = now ? TICKS : 0;
  if (!now) { if (shifted) { box.classList.toggle('over'); shifted = false; } return; }
  if (feels === 'vibrate') { try { navigator.vibrate([70, 60, 70]); } catch { /* nicht erlaubt */ } } else shift();
}
