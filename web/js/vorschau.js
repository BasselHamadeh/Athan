// Vorschau für Bild und PDF: erst ansehen (antippen = vergrößern), dann speichern oder teilen.
// Die Datei ist fertig, bevor jemand auf den Knopf tippt – sonst lässt iOS das Teilen nicht zu.
import { pngBlob, pdfBlob, shareFile, saveFile } from './export.js';
import { $, $$, t as tx, setText, toast, openSheet, closeSheet, bindSheet } from './state.js';
import { isIOS, isComputer } from './platform.js';

let doc = null, file = null, run = 0; // doc = { title, name, make(kind) → Canvas }

const sheet = () => $('#previewSheet');
const drop = (canvas) => { if (canvas) canvas.width = canvas.height = 0; }; // gibt den Speicher gleich frei

/** Vorschau öffnen; kind = „png“ oder „pdf“ */
export function openPreview(what, kind) {
  doc = what;
  setText($('#pvTitle'), doc.title);
  zoom(false);
  $(`#previewSheet input[value="${kind}"]`).checked = true;
  openSheet(sheet());
  show(kind);
}

async function show(kind) {
  const me = ++run, box = $('#pvPage');
  file = null; buttons(kind);
  try {
    const canvas = await doc.make(kind);
    if (me !== run) { drop(canvas); return; }
    drop(box.firstElementChild); box.replaceChildren(canvas);
    const blob = await (kind === 'pdf' ? pdfBlob(canvas) : pngBlob(canvas));
    if (me !== run) return;
    file = new File([blob], `${doc.name}.${kind}`, { type: blob.type });
    buttons(kind);
  } catch { if (me === run) { closeSheet(sheet()); toast(tx('Vorschau hat nicht geklappt')); } }
}
function buttons(kind) {
  const shares = !!file && !!navigator.canShare?.({ files: [file] });
  setText($('#pvSave'), tx(isIOS ? 'Speichern oder teilen' : kind === 'pdf' ? 'PDF speichern' : 'Bild speichern'));
  $('#pvSave').disabled = !file;
  $('#pvShare').hidden = isIOS || isComputer || !shares; // auf dem iPhone steht beides im selben Menü
}
async function deliver(share) {
  if (!file) return;
  const mine = file, done = share ? await shareFile(mine) : 'no';
  if (done === 'cancel') return;
  if (done === 'no') saveFile(mine);
  closeSheet(sheet());
  if (done === 'no') toast(tx(/pdf$/.test(mine.type) ? 'PDF gespeichert' : 'Bild gespeichert'));
}

/** Vergrößern: die angetippte Stelle kommt in die Mitte */
function zoom(big, e) {
  const box = $('#pvBox'), page = $('#pvPage'), r = page.firstElementChild?.getBoundingClientRect(), at = e?.detail && r?.width; // detail 0 = mit der Tastatur
  const [fx, fy] = at ? [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height] : [0.5, 0];
  box.classList.toggle('big', big);
  page.setAttribute('aria-label', tx(big ? 'Verkleinern' : 'Vergrößern'));
  setText($('#pvHint'), tx(big ? 'Antippen zum Verkleinern.' : 'Antippen zum Vergrößern.'));
  if (!big) return;
  const n = page.firstElementChild.getBoundingClientRect();
  box.scrollTo(fx * n.width - box.clientWidth / 2, fy * n.height - box.clientHeight / 2);
}

/** Fertiges Blatt klein in ein <canvas> der Seite zeichnen */
export function drawThumb(target, full) {
  const w = Math.round((target.clientWidth || 170) * Math.min(3, devicePixelRatio || 1));
  target.width = w; target.height = Math.round((w * full.height) / full.width);
  const g = target.getContext('2d');
  g.imageSmoothingQuality = 'high';
  g.drawImage(full, 0, 0, target.width, target.height);
  drop(full);
}

export function bindPreview() {
  bindSheet(sheet(), () => { run++; doc = file = null; drop($('#pvPage').firstElementChild); $('#pvPage').replaceChildren(); });
  $$('#previewSheet [name="pvKind"]').forEach((i) => (i.onchange = () => show(i.value)));
  $('#pvPage').onclick = (e) => { if (e.currentTarget.firstElementChild) zoom(!$('#pvBox').classList.contains('big'), e); };
  $('#pvSave').onclick = () => deliver(isIOS);
  $('#pvShare').onclick = () => deliver(true);
}
