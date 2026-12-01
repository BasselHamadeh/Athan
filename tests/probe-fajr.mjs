// Sucht Fajr-Athan-Aufnahmen (mit Dua) für den Ramadan: archive.org-Suche nach Beliebtheit + islamweb-Titel.
// Läuft in GitHub Actions (Workflow „Athan-Quellen prüfen“, Job probe-fajr) – lokal ohne Internet nicht nutzbar.
import { spawnSync } from 'node:child_process';

const UA = { 'User-Agent': 'Mozilla/5.0 AthanApp-probe' };
const get = async (url, opt = {}) => {
  const r = await fetch(url, { headers: { ...UA, ...(opt.headers || {}) }, signal: AbortSignal.timeout(opt.timeout || 30000), redirect: 'follow' });
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  return r;
};

const queries = [
  'adhan fajr alafasy', 'azan fajr mishary', 'athan fajr afasy', 'adhan fajr dua', 'azan fajr with dua',
  'fajr adhan', 'fajr azan', 'athan al fajr', 'adhan alafasy', 'dua after adhan', 'أذان الفجر', 'اذان الفجر العفاسي', 'دعاء بعد الأذان',
];
const seen = new Map();
for (const q of queries) {
  const u = `https://archive.org/advancedsearch.php?q=${encodeURIComponent(q)}&fl[]=identifier&fl[]=title&fl[]=downloads&fl[]=mediatype&rows=40&output=json&sort[]=downloads+desc`;
  try {
    const j = await (await get(u)).json();
    console.log(`\n## archive.org „${q}“: ${j.response.numFound}`);
    for (const d of j.response.docs) {
      if (d.mediatype !== 'audio' && d.mediatype !== 'etree') continue;
      console.log(`  ${String(d.downloads || 0).padStart(8)}  ${d.identifier}  |  ${String(d.title).slice(0, 90)}`);
      seen.set(d.identifier, d);
    }
  } catch (e) { console.log('Suche', q, e.message); }
}

// Dateien der vielversprechenden Einträge (Afasy/Mishary/Fajr im Namen oder Titel)
const want = [...seen.values()].filter((d) => /afas|mishar|fajr|fadjr|فجر|العفاسي|دعاء/i.test(d.identifier + ' ' + d.title))
  .sort((a, b) => (b.downloads || 0) - (a.downloads || 0)).slice(0, 25);
for (const d of want) {
  try {
    const m = await (await get(`https://archive.org/metadata/${d.identifier}`)).json();
    const files = (m.files || []).filter((f) => /\.(mp3|m4a|ogg)$/i.test(f.name) && /afas|mishar|fajr|fadjr|فجر|عفاسي|دعاء|adhan|azan|athan|adan|اذان|أذان/i.test(f.name));
    console.log(`\n### ${d.identifier} (${d.downloads}) – ${String(d.title).slice(0, 80)}`);
    for (const f of files.slice(0, 30)) console.log(`   ${f.length ? (+f.length).toFixed(0).padStart(5) + 's' : '     ?'} ${String(Math.round((f.size || 0) / 1024)).padStart(6)}KB  https://archive.org/download/${d.identifier}/${encodeURIComponent(f.name)}`);
  } catch (e) { console.log('Metadaten', d.identifier, e.message); }
}

// islamweb: alle Seiten der Athan-Liste (Titel mit „Fajr“)
for (let p = 1; p <= 6; p++) {
  try {
    const html = await (await get(`https://www.islamweb.net/en/adhan?page=${p}`)).text();
    const items = [...html.matchAll(/audioid=(\d+)[^>]*>([^<]{3,120})</g)].map((m) => `${m[1]} ${m[2].trim()}`);
    const fajr = items.filter((s) => /fajr|dua|afas/i.test(s));
    console.log(`\n## islamweb Seite ${p}: ${items.length} Einträge; Fajr/Dua: ${fajr.join(' | ') || '–'}`);
  } catch (e) { console.log('islamweb', p, e.message); }
}

// Dauer + Pausen am Ende der Kandidaten (Hinweis auf angehängte Dua)
const cands = (process.env.CANDS || '').split(/\s+/).filter(Boolean);
for (const url of cands) {
  try {
    const b = Buffer.from(await (await get(url, { timeout: 60000 })).arrayBuffer());
    const p = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration:format_tags=title,artist,album', '-of', 'compact', '-i', 'pipe:0'], { input: b });
    const s = spawnSync('ffmpeg', ['-hide_banner', '-i', 'pipe:0', '-af', 'silencedetect=noise=-38dB:d=0.9', '-f', 'null', '-'], { input: b });
    const sil = [...String(s.stderr).matchAll(/silence_start: ([\d.]+)[\s\S]*?silence_end: ([\d.]+)/g)].map((m) => `${(+m[1]).toFixed(1)}–${(+m[2]).toFixed(1)}`);
    console.log(`\n## ${url}\n   ${String(p.stdout).trim()}\n   Pausen: ${sil.join(', ')}`);
  } catch (e) { console.log('Kandidat', url, e.message); }
}
