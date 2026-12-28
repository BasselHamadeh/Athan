// Ton fürs Gebet: holt die Worte (audio/gebet.mp3), die Rezitation (Vers für Vers) und den Anfang des Athans, schneidet
// sie zu, gleicht die Lautstärke an und fügt alles zu einer einzigen Aufnahme zusammen. So läuft das Gebet auch bei
// gesperrtem Handy ohne Lücke weiter, und Pause, Vor und Zurück sind nur Sprünge in dieser Aufnahme.
import * as plat from './platform.js';
import { CLIPS, spoken, timing, guess } from './gebet-plan.js';

const CACHE = 'athan-gebet', WORDS = 'audio/gebet.mp3';

// ---------------- Laden: vom Gerät, sonst vom Server (und dann behalten) ----------------
export const verseUrl = (reciter, id) => (plat.isDesktop ? plat.desktopUrl(`/api/quran/${reciter}/${id}`) : `quran/${reciter}/${id}`);
const store = async () => { try { return plat.isDesktop ? null : await caches.open(CACHE); } catch { return null; } }; // Windows: das Programm speichert selbst
async function load(url, fresh = false) {
  const c = await store();
  const hit = !fresh && await c?.match(url).catch(() => null);
  if (hit) return hit.arrayBuffer();
  const r = await fetch(url, { cache: fresh ? 'reload' : 'default' });
  if (!r.ok || !/^audio\//.test(r.headers.get('content-type') || '')) throw new Error(`${url}: ${r.status}`);
  const buf = await r.arrayBuffer();
  await c?.put(url, new Response(buf.slice(0), { headers: { 'Content-Type': 'audio/mpeg' } })).catch(() => { /* Speicher voll */ });
  return buf;
}
/** fn für alle Einträge, höchstens sechs zugleich */
async function pool(list, fn) {
  const todo = [...list];
  await Promise.all(Array.from({ length: 6 }, async () => { while (todo.length) await fn(todo.shift()); }));
}
const versesOf = (steps, hear) => [...new Set(steps.flatMap((s) => s.items).filter((x) => x.verse && spoken(x, hear)).map((x) => x.verse))];

/** Schon im Hintergrund holen, damit das Gebet gleich beginnt. */
export async function prefetch(steps, { reciter, hear }) {
  if (navigator.connection?.saveData) return;
  try { await load(WORDS); await pool(versesOf(steps, hear), (v) => load(verseUrl(reciter, v))); } catch { /* beim Start noch einmal */ }
}
/** Rezitationen anderer Vorbeter vom Gerät räumen. */
export async function keepReciter(reciter) {
  try {
    const c = await store();
    for (const r of await c.keys()) if (/\/quran\//.test(r.url) && !r.url.includes(`/quran/${reciter}/`)) await c.delete(r);
  } catch { /* kein Speicher */ }
}

// ---------------- Schneiden und angleichen ----------------
function decoder(rate) {
  const C = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  let ctx;
  try { ctx = new C(1, 1, rate); } catch { ctx = new C(1, 1, 44100); }
  const decode = async (buf) => {
    const a = await new Promise((yes, no) => { ctx.decodeAudioData(buf, yes, no)?.catch?.(no); });
    const x = a.getChannelData(0);
    if (a.numberOfChannels < 2) return x;
    const y = a.getChannelData(1), m = new Float32Array(x.length);
    for (let i = 0; i < x.length; i++) m[i] = (x[i] + y[i]) / 2;
    return m;
  };
  return { rate: ctx.sampleRate, decode };
}
/** Lautheit in 20-ms-Fenstern */
function frames(x, rate) {
  const n = Math.round(rate * 0.02), out = new Float32Array(Math.floor(x.length / n));
  for (let f = 0; f < out.length; f++) { let s = 0; for (let i = f * n, e = i + n; i < e; i++) s += x[i] * x[i]; out[f] = Math.sqrt(s / n); }
  return out;
}
/** Mittlere Lautheit der Stimme (ohne Pausen) */
function loudness(lists) {
  const all = lists.flatMap((l) => [...l]).sort((a, b) => a - b), top = all.slice(Math.floor(all.length * 0.35));
  return Math.sqrt(top.reduce((s, v) => s + v * v, 0) / (top.length || 1));
}
const peak = (x) => { let p = 0; for (let i = 0; i < x.length; i++) { const a = Math.abs(x[i]); if (a > p) p = a; } return p; };
/** Stille am Anfang und Ende abschneiden (Nachhall bleibt) */
function trim(x, rate, fr) {
  const n = Math.round(rate * 0.02), floor = Math.max(...fr) * 0.012;
  let a = 0, b = fr.length - 1;
  while (a < b && fr[a] < floor) a++;
  while (b > a && fr[b] < floor) b--;
  return x.subarray(Math.max(0, a * n - Math.round(rate * 0.04)), Math.min(x.length, (b + 1) * n + Math.round(rate * 0.15)));
}
/** Nach 16 Bit: verstärkt, Spitzen weich begrenzt, sanft ein- und ausgeblendet */
function pcm(x, rate, gain, fadeIn = 0.008, fadeOut = 0.06) {
  const g = Math.min(gain, 1.5 / (peak(x) || 1)), out = new Int16Array(x.length), a = fadeIn * rate, b = fadeOut * rate, n = x.length;
  for (let i = 0; i < n; i++) {
    let y = g * x[i] * Math.min(1, i / a, (n - i) / b);
    const m = Math.abs(y);
    if (m > 0.7) y = Math.sign(y) * (0.7 + 0.27 * Math.tanh((m - 0.7) / 0.27));
    out[i] = Math.round(32767 * y);
  }
  return out;
}
const LEVEL = 0.15, WORDS_LEVEL = 0.115; // gleiche Lautheit für alle Stimmen; so laut sind die Worte in gebet.mp3

function wavHeader(samples, rate) {
  const b = new ArrayBuffer(44), v = new DataView(b), w = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  w(0, 'RIFF'); v.setUint32(4, 36 + samples * 2, true); w(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, samples * 2, true);
  return b;
}

/**
 * Baut die Aufnahme zu den Schritten aus gebet-plan.js.
 * athan: { urls, from, to } – Anfang des gewählten Athans; silent: ohne Stimme (nur Zeit und Text).
 * Ergebnis: { blob, url, seconds, cues: [{ t, end, step, item }] } – cues in zeitlicher Reihenfolge.
 */
export async function buildTrack(steps, { reciter, hear, pace, athan = null, silent = false, onProgress = () => {} }) {
  const plan = { hear, pace }, sound = new Map(); // 'clip:x' | 'verse:x' | 'athan' → Int16Array
  const verses = silent ? [] : versesOf(steps, hear);
  const minutes = steps.flatMap((s) => s.items).reduce((s, x) => s + (x.ar ? guess(x.ar) : 3), 0) / 60;
  const { rate, decode } = decoder(minutes > 14 ? 24000 : 32000);
  let done = 0;
  const total = 1 + verses.length + (athan ? 1 : 0), tick = () => onProgress(++done / total);

  if (!silent) {
    const words = await decode(await load(WORDS).catch(() => load(WORDS, true)));
    for (const [name, [from, len]] of Object.entries(CLIPS)) {
      const x = words.subarray(Math.max(0, Math.round((from - 0.03) * rate)), Math.round((from + len + 0.05) * rate));
      sound.set(`clip:${name}`, pcm(x, rate, LEVEL / WORDS_LEVEL));
    }
    tick();
    // Rezitation: eine Verstärkung für alle Verse, damit laut und leise so bleiben, wie der Vorbeter es betont
    const raw = new Map(), level = [];
    await pool(verses, async (id) => {
      const url = verseUrl(reciter, id);
      let x;
      try { x = await decode(await load(url)); } catch { x = await decode(await load(url, true)); } // auch bei beschädigter Kopie: neu holen
      const fr = frames(x, rate);
      raw.set(id, trim(x, rate, fr)); level.push(fr);
      tick();
    });
    const gain = LEVEL / (loudness(level) || LEVEL);
    for (const [id, x] of raw) sound.set(`verse:${id}`, pcm(x, rate, gain));
    if (athan) {
      for (const url of athan.urls) {
        try {
          const r = await fetch(url);
          if (!r.ok) continue;
          const x = (await decode(await r.arrayBuffer())).subarray(Math.round(athan.from * rate), Math.round(athan.to * rate));
          if (x.length < rate) continue;
          sound.set('athan', pcm(x, rate, LEVEL / (loudness([frames(x, rate)]) || LEVEL), 0.05, 1.2));
          break;
        } catch { /* nächste Adresse */ }
      }
      tick();
    }
  } else steps = steps.map((s) => ({ ...s, items: s.items.filter((x) => !x.athan) })).filter((s) => s.items.length);

  // ohne Athan-Aufnahme beginnt das Gebet gleich mit der Absicht
  if (!silent && !sound.has('athan')) steps = steps.filter((s) => !s.items[0].athan);

  const quiet = new Int16Array(rate * 4), parts = [], cues = [];
  let n = 0;
  const rest = (sec) => { for (let left = Math.round(sec * rate); left > 0; left -= quiet.length) { const p = quiet.subarray(0, Math.min(left, quiet.length)); parts.push(p); n += p.length; } };
  rest(0.6);
  steps.forEach((s, step) => s.items.forEach((x, item) => {
    const key = x.athan ? 'athan' : x.clip ? `clip:${x.clip}` : `verse:${x.verse}`, data = !silent && spoken(x, hear) ? sound.get(key) : null;
    const length = data ? data.length / rate : x.clip ? CLIPS[x.clip][1] : x.ar ? guess(x.ar) : 0;
    const time = data ? timing(x, length, plan) : timing(x, length, { ...plan, hear: 'imam' });
    const gap = data || !x.aloud ? time.gap : timing({ ...x, aloud: false }, length, { ...plan, hear: 'imam' }).gap;
    cues.push({ t: n / rate, step, item });
    if (data) { parts.push(data); n += data.length; }
    rest(gap);
  }));
  rest(1);
  cues.forEach((c, i) => { c.end = cues[i + 1]?.t ?? n / rate; });
  const blob = new Blob([wavHeader(n, rate), ...parts], { type: 'audio/wav' });
  return { blob, url: URL.createObjectURL(blob), seconds: n / rate, cues, steps };
}
