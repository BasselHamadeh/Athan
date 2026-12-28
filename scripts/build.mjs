// Macht die Web-App fertig zum Veröffentlichen – läuft in GitHub Actions und in build.sh von selbst:
//  1. Widget-Code zusammenbauen (scripts/build-widget.mjs)
//  2. Prüfsumme über alle Dateien bilden und in index.html und sw.js eintragen, dazu die Liste der Dateien,
//     die die App offline braucht. So bekommt jedes Handy jede Änderung – auch ohne neue Versionsnummer.
//   node scripts/build.mjs [Ordner]     schreiben (Standard: web)
//   node scripts/build.mjs --check      Fehler, wenn etwas nicht aktuell ist
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const check = process.argv.includes('--check');
const web = path.resolve(process.argv.slice(2).find((a) => !a.startsWith('--')) || path.join(root, 'web'));

execFileSync(process.execPath, [path.join(root, 'scripts/build-widget.mjs'), ...(check ? ['--check'] : [])], { stdio: 'inherit' });

const files = readdirSync(web, { recursive: true, withFileTypes: true }).filter((f) => f.isFile())
  .map((f) => path.relative(web, path.join(f.parentPath || f.path, f.name)).split(path.sep).join('/')).sort();
// Nicht offline nötig: Kopfzeilen-Datei, Töne und Bild für Bark (lädt Bark selbst), Service Worker, Lizenztext.
// Die Worte fürs Gebet behält die App erst, wenn jemand die Seite „Beten“ öffnet (gebet-ton.js).
const SKIP = /^(_headers|sw\.js|sounds\/|audio\/gebet\.mp3|fonts\/OFL\.txt|img\/makkah\.jpg|icons\/(maskable|icon-512|badge\.svg))/;
const shell = ['./', ...files.filter((f) => !SKIP.test(f) && f !== 'index.html')];
const neutral = (f, text) => (f === 'index.html' ? text.replace(/(athan-build" content="|\?v=)[\w.]+/g, '$1') : f === 'sw.js' ? text.replace(/^const (BUILD|SHELL) = .*$/gm, '') : text);

const h = createHash('sha256');
for (const f of files) {
  if (f.startsWith('sounds/')) continue; // werden beim Veröffentlichen erzeugt, gehören nicht zur App
  const b = readFileSync(path.join(web, f));
  h.update(f + '\0').update(/\.(html|js|css|json|svg|webmanifest)$/.test(f) ? neutral(f, b.toString('utf8').replace(/\r\n/g, '\n')) : b).update('\0');
}
const build = h.digest('hex').slice(0, 10);

let stale = false;
function put(name, edit) {
  const p = path.join(web, name), old = readFileSync(p, 'utf8'), text = edit(old);
  if (text === old) return;
  if (check) { stale = true; console.error(`${name} ist nicht aktuell`); } else writeFileSync(p, text);
}
put('index.html', (s) => s.replace(/(athan-build" content=")[\w.]+/, `$1${build}`).replace(/\?v=[\w.]+/g, `?v=${build}`));
put('sw.js', (s) => s.replace(/^const BUILD = .*$/m, `const BUILD = '${build}';`).replace(/^const SHELL = .*$/m, `const SHELL = ${JSON.stringify(shell)};`));
if (stale) { console.error('Bitte „node scripts/build.mjs“ ausführen'); process.exit(1); }
console.log(`Web-App ${build}: ${shell.length} Dateien offline verfügbar`);
