// Ton: Athan, Dua und Hörproben, sanfter Gong (synthetisch), gespeicherte und eigene Aufnahmen

let ctx;
function audioCtx() {
  if (!ctx) { const C = window.AudioContext || window.webkitAudioContext; if (C) ctx = new C(); }
  return ctx;
}

// Glockenartiger Gong aus Teiltönen – braucht keinen Download
function playChime(volume = 0.8, repeats = 3) {
  const c = audioCtx(); if (!c) return null;
  if (c.state !== 'running') c.resume?.().catch(() => {});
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
  const seconds = end - c.currentTime;
  return {
    seconds,
    done: new Promise((res) => { timer = setTimeout(res, seconds * 1000); }),
    stop() { clearTimeout(timer); try { master.disconnect(); } catch { /* schon weg */ } },
    setVolume(v) { try { master.gain.setTargetAtTime(v * 0.6, c.currentTime, 0.03); } catch { /* egal */ } },
  };
}

/** In einer Berührung aufrufen: danach dürfen kurze Töne von selbst kommen. */
export function wakeTones() { audioCtx()?.resume?.().catch(() => {}); }
/** Zwei kurze, leise Töne; bei stummgeschaltetem iPhone schweigen sie. */
export function playTock() {
  if (ctx?.state !== 'running') return;
  const out = ctx.createGain(); out.gain.value = 0.22; out.connect(ctx.destination);
  [[330, 0.02], [494, 0.15]].forEach(([f, at]) => {
    for (const [mult, amp, long] of [[1, 1, 0.24], [4, 0.22, 0.06]]) { // wie ein Holzstab: Grundton und ein kurzer Anschlag
      const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime + at;
      o.frequency.value = f * mult;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(amp, t + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0001, t + long);
      o.connect(g); g.connect(out); o.start(t); o.stop(t + long + 0.02);
    }
  });
  setTimeout(() => out.disconnect(), 800);
}

// ---------------- Eigene Aufnahme (IndexedDB) ----------------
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

// ---------------- Gespeicherte Aufnahmen (spielen sofort und ohne Internet) ----------------
const CACHE = 'athan-audio';
export const DUA = 'audio/dua-after-athan.mp3';
const blobs = new Map(); // Pfad → blob:-Adresse
const keep = (path, blob) => { const u = URL.createObjectURL(blob); blobs.set(path, u); return u; };

/** Gespeicherte Aufnahme als Antwort oder null. */
export async function storedFile(path) { try { return (await (await caches.open(CACHE)).match(path)) || null; } catch { return null; } }
/** blob:-Adresse einer gespeicherten Aufnahme oder null. */
export async function storedUrl(path) {
  if (blobs.has(path)) return blobs.get(path);
  const b = await (await storedFile(path))?.blob().catch(() => null);
  return b?.size ? keep(path, b) : null;
}
/** Aufnahme vom eigenen Server auf dem Gerät speichern (einmal). */
export async function storeAudio(path) {
  try {
    const c = await caches.open(CACHE);
    if (await c.match(path)) return true;
    const r = await fetch(path);
    if (r.status !== 200 || !/^audio\//.test(r.headers.get('content-type') || '')) return false;
    await c.put(path, r);
    return true;
  } catch { return false; }
}
/** Nicht mehr gewählte Aufnahmen entfernen. */
export async function pruneAudio(paths) {
  try {
    const c = await caches.open(CACHE), want = new Set(paths.map((p) => new URL(p, location.href).href));
    for (const r of await c.keys()) if (!want.has(r.url)) await c.delete(r);
  } catch { /* kein Speicher */ }
}
/** Die Dua liegt der App bei. Als Ganzes laden: Safari spielt sonst nichts, wenn der Server keine Teilabrufe kann. */
export async function duaUrl() {
  if (blobs.has(DUA)) return blobs.get(DUA);
  const r = await fetch(DUA);
  if (!r.ok) throw new Error('Dua nicht erreichbar');
  return keep(DUA, new Blob([await r.arrayBuffer()], { type: 'audio/mpeg' }));
}

// Kurze Stille als WAV – zum Freischalten der Wiedergabe auf dem iPhone
function silentWavUrl() {
  const n = 800, buf = new ArrayBuffer(44 + n), v = new DataView(buf);
  const w = (o, s) => [...s].forEach((ch, i) => v.setUint8(o + i, ch.charCodeAt(0)));
  w(0, 'RIFF'); v.setUint32(4, 36 + n, true); w(8, 'WAVE'); w(12, 'fmt '); v.setUint32(16, 16, true);
  v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, 8000, true); v.setUint32(28, 8000, true);
  v.setUint16(32, 1, true); v.setUint16(34, 8, true); w(36, 'data'); v.setUint32(40, n, true);
  for (let i = 0; i < n; i++) v.setUint8(44 + i, 128);
  return URL.createObjectURL(new Blob([buf], { type: 'audio/wav' }));
}

// Safari: 'playback' = Ton wie Musik, auch bei Lautlos; 'ambient' = stört Musik anderer Apps nicht
const session = (type) => { try { if (navigator.audioSession) navigator.audioSession.type = type; } catch { /* älteres iOS */ } };

/**
 * Ein Abspieler für alles – immer dasselbe <audio>-Element: hat das iPhone es einmal nach einer Berührung
 * freigegeben, darf es auch später (Athan zur Gebetszeit, danach die Dua) von selbst spielen.
 * Lautstärke: auf dem iPhone regeln sie die Tasten am Gerät (dort ist el.volume fest).
 */
export class Player {
  // sources(id) → Adressen in der Reihenfolge des Versuchs; startOf(id) → Sekunden Stille am Anfang (werden übersprungen)
  constructor(sources, startOf = () => 0) {
    this.sources = sources;
    this.startOf = startOf;
    this.current = null;        // { id, kind, loading }
    this.unlocked = false;
    this.turn = 0;              // jede Wiedergabe hat ihre Nummer – was zu einer alten gehört, wird ignoriert
    this.limit = 0;             // Ende in der Aufnahme (Sekunden), 0 = ganz
    this.start = 0;
    this.base = 0.9;
    this.chime = null;
    this.listeners = new Set();
    this.el = new Audio();
    this.el.preload = 'auto';
    this.el.addEventListener('ended', () => { if (this.current && !this.chime && !this.unlocking) this._end(); });
    this.el.addEventListener('timeupdate', () => this._checkLimit());
    // von außen angehalten (Kopfhörer abgezogen, Anruf, Sperrbildschirm): läuft es nicht gleich weiter, gilt es als gestoppt
    this.el.addEventListener('pause', () => {
      if (!this.current || this.current.loading || this.chime || this.el.ended) return;
      if (this.current.kind === 'pray') { this._emit('paused'); return; } // das Gebet wartet, bis es weitergeht
      const turn = this.turn;
      setTimeout(() => { if (this.turn === turn && this.el.paused) this.stop(); }, 2500);
    });
  }

  // Nur fürs Gebet: anhalten, weiter, springen
  get time() { return this.el.currentTime; }
  get paused() { return this.el.paused; }
  pause() { this.el.pause(); }
  async resume() { session('playback'); await this.el.play(); this._emit('resumed'); }
  seek(t) { try { this.el.currentTime = Math.max(0, t); } catch { /* noch nicht geladen */ } }

  on(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  // Ereignisse: loading, playing, ended (zu Ende), stopped (angehalten), replaced (etwas Neues beginnt), blocked, failed, beim Gebet auch paused und resumed
  _emit(type, was = null) { for (const fn of this.listeners) fn(type, this.current || was); }

  get playing() { return !!this.current; }
  /** Fortschritt { at, of } in Sekunden (of = 0: Länge unbekannt) */
  get progress() {
    if (!this.current || this.current.loading) return { at: 0, of: 0 };
    if (this.chime) return { at: (performance.now() - this.chime.t0) / 1000, of: this.chime.seconds };
    const end = this.limit || this.el.duration;
    return { at: Math.max(0, this.el.currentTime - this.start), of: isFinite(end) ? Math.max(0, end - this.start) : 0 };
  }

  setVolume(v) {
    this.base = Math.max(0, Math.min(1, +v || 0));
    if (this.fade) return; // beim Ausblenden nicht dazwischenfunken
    try { this.el.volume = this.base; } catch { /* fest */ }
    this.chime?.setVolume(this.base);
  }

  // „1 Vers“ / „2 Verse“: an der Atempause sanft ausblenden und anhalten
  _checkLimit() {
    if (!this.limit || !this.current || this.current.loading || this.chime) return;
    const left = this.limit - this.el.currentTime;
    if (left <= 0) { this.limit = 0; this.el.pause(); this._end(); return; }
    if (left < 1.2 && !this.fade) {
      this.fade = setInterval(() => {
        const l = this.limit - this.el.currentTime;
        try { this.el.volume = Math.max(0, Math.min(1, this.base * (l / 1.2))); } catch { /* fest */ }
        if (l <= 0) this._checkLimit();
      }, 50);
    }
  }
  _clear() {
    clearInterval(this.fade); this.fade = null;
    this.chime?.stop(); this.chime = null;
    this.limit = 0;
    try { this.el.volume = this.base; } catch { /* fest */ }
  }
  _finish(type) {
    const was = this.current;
    this.turn++;
    this._clear();
    this.current = null;
    if (was) { session('auto'); this._emit(type, was); }
  }
  _end() { this._finish('ended'); }
  stop(type = 'stopped') { try { this.el.pause(); } catch { /* nichts geladen */ } this._finish(type); }

  /** In einer Berührung aufrufen (iPhone): danach darf die App auch von selbst Ton abspielen. */
  async unlock() {
    if (this.unlocked) return true;
    if (this.current) return false;
    const turn = this.turn;
    this.unlocking = true;
    try {
      session('ambient');
      this.el.src = this.silent ||= silentWavUrl();
      const p = this.el.play();
      audioCtx()?.resume?.().catch(() => {});
      await p;
      this.unlocked = true;
      if (this.turn === turn && !this.current) this.el.pause();
    } catch { /* keine Berührung oder schon etwas Neues gestartet */ }
    if (!this.current) session('auto');
    this.unlocking = false;
    return this.unlocked;
  }

  /**
   * Abspielen. true = läuft, false = inzwischen gestoppt oder nichts erreichbar.
   * Fehler „NotAllowedError“: der Browser verlangt erst eine Berührung.
   * limit: beim Athan die Stelle in der Aufnahme (Atempause), bei Hörproben Sekunden ab Beginn der Stimme.
   */
  async play(id, { volume = 0.9, kind = 'preview', limit = 0, rate = 1 } = {}) {
    this.stop('replaced');
    const turn = ++this.turn;
    this.base = Math.max(0, Math.min(1, volume));
    this.current = { id, kind, loading: true };
    this._emit('loading');
    if (id === 'chime') return this._playChime(turn, kind);
    const start = Math.max(0, +this.startOf(id) || 0);
    let urls = [];
    try { urls = await this.sources(id); } catch { /* nicht erreichbar */ }
    for (const url of urls) {
      if (this.turn !== turn) return false;
      try {
        session('playback');
        this.unlocking = false;
        this.el.defaultPlaybackRate = rate;
        this.el.src = url;
        this.el.playbackRate = rate;
        this.start = start;
        this.limit = limit > 0 ? limit + (kind === 'preview' ? start : 0) : 0;
        if (start > 0) this._seek(turn, start);
        try { this.el.volume = this.base; } catch { /* fest */ }
        await this.el.play();
        if (this.turn !== turn) return false;
        this.unlocked = true;
        this.current = { id, kind };
        this._emit('playing');
        return true;
      } catch (e) {
        if (this.turn !== turn) return false;
        if (e?.name === 'NotAllowedError') { this._finish('blocked'); throw e; }
      }
    }
    if (this.turn !== turn) return false;
    // Aufnahme nicht erreichbar → Gong, damit niemand das Gebet verpasst
    if (kind === 'athan') { this.current = { id: 'chime', kind, loading: true }; return this._playChime(turn, kind); }
    this._finish('failed');
    return false;
  }

  _playChime(turn, kind) {
    session('playback');
    const c = playChime(this.base);
    if (!c) { this._finish('failed'); return false; }
    c.t0 = performance.now();
    this.chime = c;
    this.current = { id: 'chime', kind };
    this._emit('playing');
    c.done.then(() => { if (this.turn === turn) this._end(); });
    return true;
  }

  // Stille am Anfang überspringen: vor dem Laden gesetzt gilt die Zeit als Startpunkt (HTML-Standard);
  // verwirft ein Browser sie, nach dem Laden der Metadaten noch einmal
  _seek(turn, t) {
    try { this.el.currentTime = t; } catch { /* erst nach dem Laden möglich */ }
    this.el.addEventListener('loadedmetadata', () => {
      if (this.turn === turn && this.el.currentTime < t - 0.5) try { this.el.currentTime = t; } catch { /* egal */ }
    }, { once: true });
  }
}
