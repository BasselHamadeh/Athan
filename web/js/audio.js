// Audio: Athan-Wiedergabe, sanfter Gong (synthetisch), eigene Aufnahme (IndexedDB)

let ctx;
function audioCtx() {
  if (!ctx) { const C = window.AudioContext || window.webkitAudioContext; if (C) ctx = new C(); }
  return ctx;
}

// Glockenartiger Gong aus Teiltönen – braucht keinen Download
export function playChime(volume = 0.8, repeats = 3) {
  const c = audioCtx(); if (!c) return { stop() {}, done: Promise.resolve() };
  if (c.state === 'suspended') c.resume();
  const master = c.createGain(); master.gain.value = volume * 0.6; master.connect(c.destination);
  const notes = [523.25, 659.25, 783.99];
  const t0 = c.currentTime + 0.05;
  let end = t0;
  for (let r = 0; r < repeats; r++) {
    notes.forEach((f, i) => {
      const start = t0 + r * 2.4 + i * 0.42;
      for (const [mult, amp] of [[1, 1], [2.76, 0.28], [5.4, 0.1]]) {
        const o = c.createOscillator(); const g = c.createGain();
        o.type = 'sine'; o.frequency.value = f * mult;
        g.gain.setValueAtTime(0.0001, start);
        g.gain.exponentialRampToValueAtTime(amp * 0.5, start + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, start + 2.6);
        o.connect(g); g.connect(master); o.start(start); o.stop(start + 2.7);
      }
      end = Math.max(end, start + 2.7);
    });
  }
  let timer;
  const done = new Promise((res) => { timer = setTimeout(res, (end - c.currentTime) * 1000); });
  return {
    stop() { clearTimeout(timer); try { master.disconnect(); } catch {} },
    setVolume(v) { try { master.gain.setTargetAtTime(v * 0.6, c.currentTime, 0.03); } catch {} },
    done,
  };
}

// ---- eigene Aufnahme ----
const DB = 'athan-audio', STORE = 'files';
function db() {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  });
}
export async function saveCustom(file) {
  const d = await db();
  await new Promise((res, rej) => { const tx = d.transaction(STORE, 'readwrite'); tx.objectStore(STORE).put(file, 'custom'); tx.oncomplete = res; tx.onerror = () => rej(tx.error); });
}
export async function loadCustom() {
  try {
    const d = await db();
    return await new Promise((res) => { const tx = d.transaction(STORE); const q = tx.objectStore(STORE).get('custom'); q.onsuccess = () => res(q.result || null); q.onerror = () => res(null); });
  } catch { return null; }
}

// Kurze Stille als WAV – zum Freischalten der Wiedergabe auf iOS
function silentWavUrl() {
  const n = 800, buf = new ArrayBuffer(44 + n), v = new DataView(buf);
  const w = (o, s) => [...s].forEach((ch, i) => v.setUint8(o + i, ch.charCodeAt(0)));
  w(0, 'RIFF'); v.setUint32(4, 36 + n, true); w(8, 'WAVE'); w(12, 'fmt '); v.setUint32(16, 16, true);
  v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, 8000, true); v.setUint32(28, 8000, true);
  v.setUint16(32, 1, true); v.setUint16(34, 8, true); w(36, 'data'); v.setUint32(40, n, true);
  for (let i = 0; i < n; i++) v.setUint8(44 + i, 128);
  return URL.createObjectURL(new Blob([buf], { type: 'audio/wav' }));
}

// iPhone/iPad: die Lautstärke von <audio> lässt sich dort nicht setzen (bleibt immer 100 %). Darum läuft der Ton
// dort über Web Audio mit einem Lautstärke-Knoten – nur bei Quellen dieser Seite (fremde Quellen gäben über Web Audio
// nur Stille) und nur, wenn Web Audio wirklich läuft. Sonst lieber laut als stumm.
const VOLUME_FIXED = (() => { try { const a = new Audio(); a.volume = 0.5; return a.volume === 1; } catch { return false; } })();
const sameOrigin = (url) => { try { const u = new URL(url, location.href); return u.origin === location.origin || u.protocol === 'blob:'; } catch { return false; } };
function playbackSession() {
  // Safari: Ton auch bei Lautlos-Schalter (wie Musik), nicht wie ein Spiele-Effekt
  try { if (navigator.audioSession && navigator.audioSession.type !== 'playback') navigator.audioSession.type = 'playback'; } catch { /* älteres iOS */ }
}
async function contextRunning() {
  const c = audioCtx();
  if (!c) return false;
  if (c.state !== 'running') { try { await Promise.race([c.resume(), new Promise((r) => setTimeout(r, 400))]); } catch { /* ohne Geste */ } }
  return c.state === 'running';
}

/** Ein Abspieler für Athan und Vorschau. sources(id) liefert eine Liste möglicher URLs. */
export class Player {
  // sources(id) → URLs; startOf(id) → Sekunden Stille am Anfang, die übersprungen werden
  constructor(sources, startOf = () => 0) {
    this.sources = sources;
    this.startOf = startOf;
    this.el = this._element();  // direkt (überall, fremde Quellen)
    this.gel = null;            // über Web Audio mit Lautstärke-Knoten (nur iPhone/iPad, eigene Quellen)
    this.gain = null;
    this.cur = this.el;         // gerade benutztes Element
    this.current = null;        // { id, kind }
    this.chime = null;
    this.unlocked = false;
    this.listeners = new Set();
    this.limit = 0;             // Sekunden; 0 = ganz abspielen
    this.base = 0.9;
  }

  _element() {
    const el = new Audio();
    el.preload = 'none';
    el.addEventListener('ended', () => { if (el === this.cur) this._end(); });
    el.addEventListener('timeupdate', () => { if (el === this.cur) this._checkLimit(); });
    return el;
  }

  _graph() {
    if (this.gel) return this.gel;
    const c = audioCtx();
    if (!c) return null;
    try {
      const el = this._element();
      const src = c.createMediaElementSource(el);
      this.gain = c.createGain();
      src.connect(this.gain).connect(c.destination);
      this.gel = el;
    } catch { this.gel = null; }
    return this.gel;
  }

  // Lautstärke sofort ändern (Regler), auch während der Athan läuft
  setVolume(v) {
    this.base = Math.max(0, Math.min(1, +v || 0));
    if (this._fade) return; // beim Ausblenden nicht dazwischenfunken
    this._apply(this.base);
    if (this.chime) this.chime.setVolume?.(this.base);
  }
  _apply(v) {
    if (this.cur === this.gel && this.gain) { try { this.gain.gain.setTargetAtTime(v, audioCtx().currentTime, 0.03); } catch { this.gain.gain.value = v; } }
    else { try { this.cur.volume = v; } catch { /* iOS: fest */ } }
  }

  // „1 Vers“ / „2 Verse“: an der Atempause sanft ausblenden und anhalten
  _checkLimit() {
    if (!this.limit || !this.current || this.current.id === 'chime') return;
    const left = this.limit - this.cur.currentTime;
    if (left <= 0) { this.limit = 0; try { this.cur.pause(); } catch {} this._apply(this.base); this._end(); return; }
    if (left < 1.2 && !this._fade) {
      this._fade = setInterval(() => {
        const l = this.limit - this.cur.currentTime;
        if (!this.limit || l <= 0) { clearInterval(this._fade); this._fade = null; this._checkLimit(); return; }
        this._apply(Math.max(0, this.base * (l / 1.2)));
      }, 50);
    }
  }
  on(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  _emit(reason = 'change', previous = null) { for (const fn of this.listeners) fn(this.current, reason, previous); }
  _end() {
    if (this._fade) { clearInterval(this._fade); this._fade = null; }
    const previous = this.current;
    this.current = null;
    this._emit('ended', previous);
  }

  async unlock() {
    if (this.unlocked) return true;
    const token = (this._unlockToken = (this._unlockToken || 0) + 1);
    try {
      playbackSession();
      this.el.src = silentWavUrl(); this.el.volume = 0.01;
      await this.el.play();
      if (token !== this._unlockToken) return this.unlocked;
      this.el.pause();
      const c = audioCtx(); if (c && c.state === 'suspended') await c.resume();
      if (VOLUME_FIXED) this._graph();
      this.unlocked = true;
    } catch { /* noch keine Nutzergeste */ }
    return this.unlocked;
  }

  async play(id, { volume = 0.9, kind = 'preview', limit = 0 } = {}) {
    const prepared = this._prepare(id, { volume, kind, limit });
    if (prepared.chime) return true;
    const urls = await this.sources(id);
    return this._playUrls(id, urls, prepared.kind, prepared.start, false);
  }

  playWithSources(id, urls, { volume = 0.9, kind = 'preview', limit = 0 } = {}) {
    const prepared = this._prepare(id, { volume, kind, limit });
    if (prepared.chime) return true;
    return this._playUrls(id, urls, prepared.kind, prepared.start, true);
  }

  _prepare(id, { volume, kind, limit }) {
    this.stop();
    const start = id === 'chime' ? 0 : Math.max(0, +this.startOf(id) || 0);
    // limit: beim Athan die Stelle in der Aufnahme (Atempause), bei Hörproben Sekunden ab Stimmbeginn
    this.limit = limit > 0 ? limit + (kind === 'preview' ? start : 0) : 0;
    this.base = Math.max(0, Math.min(1, volume));
    this.current = { id, kind, loading: true }; this._emit();
    if (id === 'chime') {
      playbackSession();
      this.chime = playChime(this.base);
      this.current = { id, kind }; this._emit();
      this.chime.done.then(() => { if (this.current?.id === 'chime') this._end(); });
      return { chime: true };
    }
    return { start, kind };
  }

  async _playUrls(id, urls, kind, start, immediate) {
    for (const url of urls) {
      if (this.current?.id !== id) return false; // inzwischen gestoppt
      // iPhone mit leiser gestellter Lautstärke: über Web Audio – nur wenn es läuft, sonst direkt (lieber laut als stumm)
      const graph = !immediate && VOLUME_FIXED && sameOrigin(url) && (await contextRunning()) ? this._graph() : null;
      this.cur = graph || this.el;
      try {
        playbackSession();
        this.cur.src = url;
        if (start > 0) this._seek(this.cur, start);
        this._apply(this.base);
        await this.cur.play();
        this.current = { id, kind }; this._emit();
        return true;
      } catch (e) {
        if (e?.name === 'NotAllowedError') { this.current = null; throw e; } // Aufrufer zeigt „Athan abspielen“
      }
    }
    // Quelle nicht erreichbar → Gong als Ersatz, damit niemand den Athan verpasst
    if (kind === 'athan') { this.current = null; return this.playWithSources('chime', [], { volume: this.base, kind }); }
    this._end();
    return false;
  }

  // Stille am Anfang überspringen: vor dem Laden gesetzt gilt die Zeit als Startpunkt (HTML-Standard);
  // falls ein Browser sie verwirft, nach dem Laden der Metadaten noch einmal
  _seek(el, t) {
    const tok = (this._seekTok = (this._seekTok || 0) + 1);
    try { el.currentTime = t; } catch { /* erst nach dem Laden möglich */ }
    el.addEventListener('loadedmetadata', () => {
      if (this._seekTok === tok && el === this.cur && el.currentTime < t - 0.5) try { el.currentTime = t; } catch {}
    }, { once: true });
  }

  stop() {
    this._unlockToken = (this._unlockToken || 0) + 1;
    if (this.chime) { this.chime.stop(); this.chime = null; }
    if (this._fade) { clearInterval(this._fade); this._fade = null; }
    for (const el of [this.el, this.gel]) { if (el) try { el.pause(); } catch {} }
    this._apply(this.base);
    if (this.current) { const previous = this.current; this.current = null; this._emit('stopped', previous); }
  }
  get playing() { return !!this.current; }
}
