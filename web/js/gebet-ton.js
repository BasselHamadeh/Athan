// Ton fürs Gebet: holt die Worte (audio/gebet.mp3), die Rezitation (Vers für Vers) und auf Wunsch den Anfang des Athans,
// schneidet sie zu, gleicht die Lautstärke an und fügt alles zu einer einzigen Aufnahme zusammen. So läuft das Gebet auch bei
// gesperrtem Handy ohne Lücke weiter, und Pause, Vor und Zurück sind nur Sprünge in dieser Aufnahme.
// Die fertigen Teile bleiben im Speicher: Vorbereitet wird schon auf der Seite „Beten“, begonnen wird dann sofort.
import * as plat from './platform.js';
import { WORDS, CLIPS, timing, guess } from './gebet-plan.js';

const CACHE = 'athan-gebet';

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
/** Rezitationen anderer Vorbeter und frühere Fassungen der Worte vom Gerät räumen. */
async function tidy(reciter) {
  try {
    const c = await store();
    for (const r of await c.keys()) if (!r.url.includes(`/quran/${reciter}/`) && !r.url.endsWith(WORDS)) await c.delete(r);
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
/** Stille am Anfang weg; am Ende bleibt nach dem letzten Laut ein kurzer Nachhall, keine lange Pause. */
const TAIL = 0.3;
function trim(x, rate, fr) {
  const n = Math.round(rate * 0.02), loud = [...fr].sort((a, b) => a - b)[Math.floor(fr.length * 0.9)] || 0;
  let a = 0, b = fr.length - 1;
  while (a < b && fr[a] < loud * 0.02) a++;
  while (b > a && fr[b] < loud * 0.07) b--;
  return x.subarray(Math.max(0, a * n - Math.round(rate * 0.03)), Math.min(x.length, (b + 1) * n + Math.round(rate * TAIL)));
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

// ---------------- Vorbereiten ----------------
let made = { key: '', rate: 0, gain: 0, sounds: new Map() }; // 'clip:x' | 'verse:x' | 'athan:x' → Int16Array
let queue = Promise.resolve();
/**
 * Alle Teile für diese Schritte bereitlegen (schon Vorhandenes wird behalten). Mehrere Aufrufe laufen nacheinander.
 * athan: { id, load, from, to } – ist er nicht erreichbar, beginnt das Gebet ohne ihn.
 */
export function prepare(steps, opts) { return (queue = queue.catch(() => {}).then(() => build(steps, opts))); }
async function build(steps, { reciter, athan = null, onProgress = () => {} }) {
  const recited = new Map(steps.flatMap((s) => s.items).filter((x) => x.verse).map((x) => [x.verse, x.ar])), verses = [...recited.keys()];
  const seconds = [...recited.values()].reduce((s, ar) => s + guess(ar), 0); // lange Suren: etwas weniger fein, damit der Speicher reicht
  const { rate, decode } = decoder(seconds > 300 ? 24000 : 32000), key = `${reciter}|${rate}`;
  if (made.key !== key) made = { key, rate, gain: 0, sounds: new Map() };
  const { sounds } = made, missing = verses.filter((v) => !sounds.has(`verse:${v}`));
  for (const k of sounds.keys()) if (k.startsWith('verse:') && !verses.includes(k.slice(6))) sounds.delete(k); // nicht mehr gebraucht
  let done = 0;
  const words = !sounds.has('clip:takbir'), call = athan && !sounds.has(`athan:${athan.id}`), total = missing.length + words + !!call || 1, tick = () => onProgress(++done / total);

  if (words) {
    const x = await decode(await load(WORDS).catch(() => load(WORDS, true)));
    for (const [name, [from, len]] of Object.entries(CLIPS)) sounds.set(`clip:${name}`, pcm(x.subarray(Math.max(0, Math.round((from - 0.03) * rate)), Math.round((from + len + 0.05) * rate)), rate, LEVEL / WORDS_LEVEL));
    tidy(reciter); tick();
  }
  // Rezitation: eine Verstärkung für alle Verse (nach al-Fatiha), damit laut und leise so bleiben, wie der Vorbeter es betont
  const raw = new Map(), level = [];
  await pool(missing, async (id) => {
    const url = verseUrl(reciter, id);
    let x;
    try { x = await decode(await load(url)); } catch { x = await decode(await load(url, true)); } // auch bei beschädigter Kopie: neu holen
    const fr = frames(x, rate);
    raw.set(id, trim(x, rate, fr)); if (id.startsWith('001')) level.push(fr);
    tick();
  });
  made.gain ||= LEVEL / (loudness(level) || LEVEL);
  for (const [id, x] of raw) sounds.set(`verse:${id}`, pcm(x, rate, made.gain, 0.008, TAIL - 0.05));
  if (call) {
    try {
      const x = (await decode(await athan.load())).subarray(Math.round(athan.from * rate), Math.round(athan.to * rate));
      for (const k of sounds.keys()) if (k.startsWith('athan:')) sounds.delete(k);
      if (x.length > rate) sounds.set(`athan:${athan.id}`, pcm(x, rate, LEVEL / (loudness([frames(x, rate)]) || LEVEL), 0.05, 1));
    } catch { /* ohne ihn beginnen */ }
    tick();
  }
}
// ---------------- Zusammenfügen ----------------
function wavHeader(samples, rate) {
  const b = new ArrayBuffer(44), v = new DataView(b), w = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  w(0, 'RIFF'); v.setUint32(4, 36 + samples * 2, true); w(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, samples * 2, true);
  return b;
}
/**
 * Aus den vorbereiteten Teilen die Aufnahme fügen (geht sofort). silent: ohne Stimme – nur Zeit und Text.
 * Ergebnis: { blob, url, seconds, steps, cues: [{ t, end, step, item }] } – cues in zeitlicher Reihenfolge.
 */
export function compose(steps, { athan = null, repeat = false, silent = false } = {}) {
  const rate = silent ? 8000 : made.rate, sound = (x) => (silent ? null : made.sounds.get(x.athan ? `athan:${athan?.id}` : x.clip ? `clip:${x.clip}` : `verse:${x.verse}`));
  steps = steps.filter((s) => !s.items[0].athan || sound(s.items[0])); // Athan nicht erreichbar: gleich beginnen
  const quiet = new Int16Array(rate * 4), parts = [], cues = [];
  let n = 0;
  const rest = (sec) => { for (let left = Math.round(sec * rate); left > 0; left -= quiet.length) { const p = quiet.subarray(0, Math.min(left, quiet.length)); parts.push(p); n += p.length; } };
  rest(0.3);
  steps.forEach((s, step) => s.items.forEach((x, item) => {
    const data = sound(x), length = data ? data.length / rate : x.clip ? CLIPS[x.clip][1] : x.ar ? guess(x.ar) : 0;
    cues.push({ t: n / rate, step, item });
    if (data) { parts.push(data); n += data.length; } else if (x.clip || x.verse) rest(length); // ohne Stimme: so lange, wie das Sprechen dauert
    rest(timing(x, length, repeat && !silent).gap);
  }));
  rest(0.6);
  cues.forEach((c, i) => { c.end = cues[i + 1]?.t ?? n / rate; });
  const blob = new Blob([wavHeader(n, rate), ...parts], { type: 'audio/wav' });
  return { blob, url: URL.createObjectURL(blob), seconds: n / rate, steps, cues };
}
