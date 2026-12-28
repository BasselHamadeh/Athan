// Versand-Zentrale: ein einziges Durable Object (SQLite, im kostenlosen Tarif enthalten) kennt alle angemeldeten
// Handys und verschickt die Mitteilungen.
//  · Ein Speicher, eine Reihenfolge: melden sich mehrere Handys gleichzeitig an, geht keins verloren.
//  · Ein Wecker auf die Sekunde: der Wecker (alarm) klingelt zum nächsten Gebet; der Minutentakt von Cloudflare
//    ist nur noch die Absicherung und holt Verpasstes nach.
//  · Genau einmal: jede Mitteilung wird vor dem Versand abgehakt (Empfänger + Gebet + Tag).
// Jedes Gerät zählt für sich – egal, wo es ist und wie viele Handys am selben Ort angemeldet sind.
import { cleanSettings, messagesFor, nextMessage, normalizeSubs, destOf, testData, duaData, duaDelay, widgetSettings } from '../server/core.mjs';
import { deliver, isDead, wrongKey, sleep } from './deliver.js';
import { generateVapidKeys } from './webpush.js';

export const LEAD = 400;                  // ms früher losschicken – so lange braucht die Mitteilung ungefähr bis zum Handy
export const CATCH_UP = 10 * 60000;       // so lange wird Verpasstes nachgeholt
const SLACK = 100;                        // Wecker darf minimal zu früh klingeln
const MAX_SUBS = 1000;
const MAX_PER_RUN = 30;                   // Cloudflare erlaubt 50 Anfragen pro Lauf – der Rest folgt sofort im nächsten
const PARALLEL = 5;                       // … und 6 gleichzeitig (Wartezeiten zählen erst, wenn wirklich gesendet wird)
const DAY = 86400000;

const SCHEMA = [
  'CREATE TABLE IF NOT EXISTS sent (k TEXT PRIMARY KEY, t INTEGER NOT NULL)',
  'CREATE TABLE IF NOT EXISTS subs (id TEXT PRIMARY KEY, updated INTEGER NOT NULL, data TEXT NOT NULL)',
  'CREATE TABLE IF NOT EXISTS gone (id TEXT PRIMARY KEY, t INTEGER NOT NULL)',
  'CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT NOT NULL)',
];

const isId = (x) => /^[0-9a-f]{32}$/.test(String(x || ''));
// Was die Fälligkeit bestimmt – ändert sich das, gelten nur Gebete ab jetzt (nie eins „von vorhin“ nachholen)
const timing = (s) => JSON.stringify([s.settings.location.lat, s.settings.location.lon, s.settings.location.tz, s.settings.calc, s.settings.modes, s.settings.pre, s.settings.bark?.key || '', s.device || '']);

/** Höchstens n Aufgaben gleichzeitig. */
function lane(n) {
  let busy = 0; const queue = [];
  return async (job) => {
    if (busy >= n) await new Promise((r) => queue.push(r));
    busy++;
    try { return await job(); } finally { busy--; queue.shift()?.(); }
  };
}

export class Ledger {
  constructor(state, env) {
    this.storage = state.storage;
    this.sql = state.storage.sql;
    this.env = env || {};
    this.clock = Date.now;
    this.wait = sleep;
    this.tested = new Map();
    for (const q of SCHEMA) this.sql.exec(q);
  }

  // ---------- Speicher ----------
  rows(q, ...args) { return this.sql.exec(q, ...args).toArray(); }
  meta(k, v) {
    if (v === undefined) return this.rows('SELECT v FROM meta WHERE k = ?', k)[0]?.v ?? null;
    if (v === null) this.sql.exec('DELETE FROM meta WHERE k = ?', k);
    else this.sql.exec('INSERT OR REPLACE INTO meta (k, v) VALUES (?, ?)', k, String(v));
    return v;
  }
  all() { return this.rows('SELECT data FROM subs ORDER BY updated').map((r) => JSON.parse(r.data)); }
  get(id) { const r = this.rows('SELECT data FROM subs WHERE id = ?', id)[0]; return r ? JSON.parse(r.data) : null; }
  save(s) { this.sql.exec('INSERT OR REPLACE INTO subs (id, updated, data) VALUES (?, ?, ?)', s.id, s.updated, JSON.stringify(s)); }
  drop(id, dead = false) {
    this.sql.exec('DELETE FROM subs WHERE id = ?', id);
    if (dead) this.sql.exec('INSERT OR REPLACE INTO gone (id, t) VALUES (?, ?)', id, this.clock());
  }

  /**
   * Eintragen. Pro Gerät (und pro Bark-Schlüssel = ein iPhone) bleibt nur das neueste Abo, sonst kämen Mitteilungen
   * doppelt. Der Vorgänger gibt seine Kennungen weiter: ein Widget, das noch die alte kennt, bleibt verbunden.
   */
  enter(s) {
    const list = this.all().filter((x) => x.id !== s.id);
    const keep = new Set(normalizeSubs([...list, s]).subs);
    if (!keep.has(s)) return false; // es gibt schon ein neueres Abo dieses Geräts
    const ids = new Set(s.ids || []);
    for (const x of list) {
      if (keep.has(x)) continue;
      if (x.device && x.device === s.device) for (const i of [x.id, ...(x.ids || [])]) ids.add(i);
      this.drop(x.id);
    }
    ids.delete(s.id);
    s.ids = [...ids].slice(-8);
    this.save(s);
    return true;
  }

  /**
   * Einmal pro Veröffentlichung: Abos aus dem KV-Speicher übernehmen – dort lagen sie bis Version 1.10, und dorthin
   * schreibt auch eine ältere Version, falls sie zwischendurch noch einmal veröffentlicht wird. Neuere Einträge gewinnen.
   */
  async adopt() {
    const version = this.env.CF_VERSION_METADATA?.id || 'lokal';
    if (this.adopted === version) return;
    if (this.meta('adopted') !== version) {
      const list = await this.env.ATHAN.get('subs', 'json'); // Störung → Fehler → der nächste Aufruf versucht es wieder
      const gone = new Map(this.rows('SELECT id, t FROM gone').map((r) => [r.id, r.t]));
      for (const o of (Array.isArray(list) ? list : []).filter(Boolean).sort((a, b) => (a.updated || 0) - (b.updated || 0))) {
        const updated = +o?.updated || 0;
        if (!isId(o?.id) || !o.subscription?.endpoint || gone.get(o.id) >= updated) continue;
        const cur = this.get(o.id);
        if (cur && cur.updated >= updated) continue;
        try {
          this.enter({ ids: cur?.ids || [], last: cur?.last, id: o.id, subscription: o.subscription, settings: cleanSettings(o.settings), device: isId(o.device) ? o.device : undefined, updated, since: updated });
        } catch (e) { console.log('Abo nicht übernommen', e.message); }
      }
      this.meta('adopted', version);
    }
    this.adopted = version;
  }

  // Kopie im KV-Speicher: Notbetrieb, falls die Zentrale nicht erreichbar ist, und für ältere Versionen
  async mirror() {
    this.meta('mirror', 'offen');
    try {
      const list = this.all().map(({ id, subscription, settings, device, updated }) => ({ id, subscription, settings, device, updated }));
      await this.env.ATHAN.put('subs', JSON.stringify(list));
      this.meta('mirror', null);
    } catch (e) { console.log('Kopie nicht geschrieben', e.message); } // der nächste Lauf holt es nach
  }

  async vapid() {
    if (this.keys) return this.keys;
    let v = JSON.parse(this.meta('vapid') || 'null');
    if (!v) {
      v = await this.env.ATHAN.get('vapid', 'json');
      if (!v?.publicKey || !v?.privateJwk) {
        v = await generateVapidKeys(); // nur beim allerersten Start
        await this.env.ATHAN.put('vapid', JSON.stringify(v));
      }
      this.meta('vapid', JSON.stringify(v));
    }
    return (this.keys = v);
  }

  // ---------- Versand ----------
  wasSent(k) { return this.rows('SELECT 1 AS x FROM sent WHERE k = ?', k).length > 0; }
  claim(k) { // „schon raus?“ und „jetzt gemerkt“ in einem Schritt – auch wenn sich zwei Läufe überschneiden
    if (this.wasSent(k)) return false;
    this.sql.exec('INSERT INTO sent (k, t) VALUES (?, ?)', k, this.clock());
    return true;
  }

  /** Alles verschicken, was jetzt fällig ist (oder in den letzten Minuten liegen blieb), danach den Wecker stellen. */
  async run() {
    await this.adopt();
    const now = this.clock(), until = now + LEAD + SLACK;
    const due = [], seen = new Set();
    for (const s of this.all()) {
      const dest = destOf(s);
      for (const m of messagesFor(s.settings, Math.max(now - CATCH_UP, s.since || 0), until)) {
        const k = `${dest}|${m.key}`;
        if (seen.has(k) || this.wasSent(k)) continue;
        if (m.key.startsWith('pre:') && now - m.at > 90000) continue; // „in 10 Minuten“ stimmt sonst nicht mehr
        seen.add(k);
        due.push({ id: s.id, s, m, k });
      }
      if (s.testAt && s.testAt <= until) due.push({ id: s.id, s, k: `test|${s.id}|${s.testAt}`, m: { key: 'test', at: s.testAt, ttl: 300, data: testData(s.settings, s.testAt) } });
      if (s.follow && s.follow.at <= until) { // Dua-Ton nach dem Athan-Ton – oder gar nicht, wenn es dafür zu spät ist
        if (now - s.follow.at < 20000) due.push({ id: s.id, s, k: `dua|${s.id}|${s.follow.at}`, m: { key: 'dua', at: s.follow.at, ttl: 120, data: s.follow.data } });
        else { delete s.follow; this.save(s); }
      }
    }
    const open = await this.withoutEmergency(due, now);
    const vapid = open.length ? await this.vapid() : null; // vor dem Abhaken – fehlt der Schlüssel, bleibt alles offen
    const batch = open.slice(0, MAX_PER_RUN).filter((d) => this.claim(d.k));
    let changed = false;
    if (batch.length) {
      const slot = lane(PARALLEL);
      const results = await Promise.all(batch.map(async (d) => ({ d, r: await deliver(this.env, vapid, d.s, d.m.data, d.m.ttl, { wait: this.wait, slot }) })));
      for (const { d, r } of results) changed = this.note(d, r) || changed;
      this.sql.exec('DELETE FROM sent WHERE t < ?', now - 3 * DAY);
      this.sql.exec('DELETE FROM gone WHERE t < ?', now - 90 * DAY);
    }
    if (changed || this.meta('mirror')) await this.mirror();
    await this.schedule(open.length > MAX_PER_RUN);
    return { sent: batch.length, late: batch.filter((d) => now - d.m.at > 30000).length };
  }

  // Ergebnis festhalten; true = Abo entfernt
  note(d, r) {
    const ok = r.status >= 200 && r.status < 300, dua = d.m.key === 'dua';
    if (isDead(r.status)) { this.drop(d.id, true); console.log('Abo abgelaufen, entfernt'); return true; }
    // Push-Dienst gestört: Haken wieder weg, der nächste Lauf versucht es noch einmal
    if (!ok && !dua && d.m.key !== 'test' && (r.status === 0 || r.status === 429 || r.status >= 500)) this.sql.exec('DELETE FROM sent WHERE k = ?', d.k);
    const cur = this.get(d.id); // frisch lesen: während des Versands kann sich das Gerät neu gemeldet haben
    if (!cur) return false;
    if (cur.testAt && cur.testAt === d.s.testAt && d.m.key === 'test') delete cur.testAt;
    if (dua) delete cur.follow;
    else {
      cur.last = { key: d.m.key, at: d.m.at, ok, via: r.via };
      const wait = ok && r.via === 'bark' ? duaDelay(cur.settings, d.m.data) : 0;
      if (wait) cur.follow = { at: this.clock() + wait, data: duaData(d.m.data) };
    }
    if (wrongKey(r)) cur.renew = true;
    this.save(cur);
    return false;
  }

  // Was der Notbetrieb (KV) schon verschickt hat, während die Zentrale nicht erreichbar war, nicht noch einmal senden
  async withoutEmergency(due, now) {
    const late = [...new Set(due.filter((d) => now - d.m.at > 20000 && d.m.key !== 'test').map((d) => d.m.at))];
    if (!late.length) return due;
    const done = new Set();
    for (const at of late) {
      const keys = await this.env.ATHAN.get(`ersatz:${at}`, 'json').catch(() => null);
      for (const k of keys || []) done.add(k);
    }
    for (const d of due) if (done.has(d.k)) this.claim(d.k);
    return due.filter((d) => !done.has(d.k));
  }

  /** Wecker auf die nächste Mitteilung stellen (oder sofort, wenn noch etwas offen ist). */
  async schedule(rest = false) {
    const now = this.clock();
    let next = rest ? now : Infinity;
    if (!rest) for (const s of this.all()) {
      const n = nextMessage(s.settings, now + LEAD + SLACK);
      next = Math.min(next, n?.at ?? Infinity, s.testAt || Infinity, s.follow?.at || Infinity);
    }
    const have = await this.storage.getAlarm();
    if (next === Infinity) { if (have != null) await this.storage.deleteAlarm(); return; }
    const at = Math.max(now + 20, next - LEAD);
    if (have !== at) await this.storage.setAlarm(at);
  }

  async alarm() {
    try { await this.run(); }
    catch (e) { console.log('Wecker', e.message); await this.storage.setAlarm(this.clock() + 5000); } // gleich noch einmal
  }

  // ---------- Anfragen aus worker.js ----------
  async fetch(req) {
    const url = new URL(req.url), p = url.pathname;
    try {
      if (p === '/ping') {
        const n = this.rows('SELECT COUNT(*) AS n FROM subs')[0].n;
        return Response.json({ v: 2, ok: true, planned: n === 0 || (await this.storage.getAlarm()) != null });
      }
      if (p === '/vapid') return Response.json({ v: 2, publicKey: (await this.vapid()).publicKey });
      const body = req.method === 'POST' ? await req.json() : {};
      // Übergang: ein Minutenlauf von Version 1.10, der beim Veröffentlichen noch wartet, fragt hier nach
      if (p === '/claim') return Response.json({ fresh: (Array.isArray(body.keys) ? body.keys : []).filter((k) => typeof k === 'string' && k.length <= 512 && this.claim(k)) });
      if (p === '/run') return Response.json({ v: 2, ...(await this.run()) });
      await this.adopt();
      if (p === '/put') return await this.put(body);
      if (p === '/remove') return await this.remove(body);
      if (p === '/test') return await this.test(body);
      if (p === '/widget') return this.widget(url.searchParams.get('id'));
      return Response.json({ v: 2, error: 'Unbekannt' }, { status: 404 });
    } catch (e) {
      console.log('Zentrale', p, e.message);
      return Response.json({ v: 2, error: 'Gestört' }, { status: 500 });
    }
  }

  async put({ id, subscription, settings, device, widget, takeover }) {
    const now = this.clock(), old = this.get(id);
    // Abo, das beim Push-Dienst nicht mehr existiert: die App soll ein neues holen – sonst käme nie wieder etwas an
    if (this.rows('SELECT 1 AS x FROM gone WHERE id = ?', id).length || old?.renew) {
      this.drop(id, true);
      await this.mirror();
      return Response.json({ v: 2, ok: false, renew: true }, { status: 409 });
    }
    device = isId(device) ? device : undefined;
    // Zwei Handys mit derselben Kennung (eins aus der Sicherung des anderen eingerichtet): Meldet sich ein schon
    // ersetztes Abo wieder, gibt es beide – jedes zählt für sich, und die App holt sich eine eigene Kennung (twin).
    const twin = !!device && this.all().some((x) => x.id !== id && x.device === device && x.ids?.includes(id));
    if (twin) device = undefined;
    // Ein Bark-Schlüssel gehört zu genau einem iPhone. Trägt ihn ein zweites Handy ein, läutet Bark weiter nur beim
    // ersten – das zweite bekommt seine Mitteilungen per Web-Push, statt leer auszugehen. Ist es dasselbe iPhone
    // (App neu installiert), bestätigt die App das mit takeover.
    const owner = settings.bark && this.all().find((x) => x.id !== id && !(device && x.device === device) && x.settings.bark?.key === settings.bark.key);
    const taken = !!owner && takeover !== true;
    if (taken) settings = { ...settings, bark: null };
    const ids = [...new Set([...(old?.ids || []), ...(isId(widget) ? [widget] : [])])];
    const entry = { id, subscription, settings, device, ids };
    const plain = (s) => JSON.stringify([s.subscription, s.settings, s.device, s.ids]);
    const rivals = this.all().some((x) => x.id !== id && ((entry.device && x.device === entry.device) || (settings.bark && x.settings.bark?.key === settings.bark.key)));
    if (old && !rivals && plain(old) === plain({ ...entry, ids: ids.slice(-8) })) return this.answer(old, { unchanged: true, taken, twin });
    if (!old && this.rows('SELECT COUNT(*) AS n FROM subs')[0].n >= MAX_SUBS) return Response.json({ v: 2, error: 'Server voll' }, { status: 503 });
    // immer neuer als alle bisherigen Einträge – auch wenn zwei Anmeldungen in derselben Millisekunde kommen
    entry.updated = Math.max(now, (this.rows('SELECT MAX(updated) AS m FROM subs')[0].m || 0) + 1);
    entry.since = old && timing(old) === timing(entry) ? old.since || 0 : now;
    if (old?.last) entry.last = old.last;
    if (old?.testAt) entry.testAt = old.testAt;
    if (old?.follow && settings.bark?.dua) entry.follow = old.follow;
    this.enter(entry);
    await this.schedule();
    await this.mirror();
    return this.answer(entry, { taken, twin });
  }

  answer(s, extra = {}) {
    const n = nextMessage(s.settings, this.clock());
    return Response.json({ v: 2, ok: true, ...extra, bark: !!s.settings.bark, next: n, last: s.last || null });
  }

  async remove({ id }) {
    if (this.get(id)) { this.drop(id); await this.schedule(); await this.mirror(); }
    return Response.json({ v: 2, ok: true });
  }

  async test({ id, delay }) {
    const s = this.get(id), now = this.clock();
    if (!s) return Response.json({ v: 2, error: 'Abo unbekannt' }, { status: 404 });
    if (now - (this.tested.get(id) || 0) < 8000) return Response.json({ v: 2, error: 'Bitte kurz warten' }, { status: 429 });
    this.tested.set(id, now);
    if (+delay > 0) { // bei gesperrtem Handy testen: kommt nach ein paar Sekunden
      s.testAt = now + Math.min(120, Math.max(3, +delay)) * 1000;
      this.save(s);
      await this.schedule();
      return Response.json({ v: 2, scheduled: true, at: s.testAt });
    }
    const data = testData(s.settings, now);
    const r = await deliver(this.env, await this.vapid(), s, data, 300, { wait: this.wait });
    const gone = this.note({ id, s, k: '', m: { key: 'test', at: now, data } }, r);
    if (gone) await this.mirror();
    const ok = r.status >= 200 && r.status < 300;
    if (ok) await this.schedule(); // vielleicht folgt noch der Dua-Ton
    return Response.json({ v: 2, status: r.status, via: r.via, renew: gone || wrongKey(r) }, { status: ok ? 200 : 502 });
  }

  widget(id) {
    const s = isId(id) ? this.get(id) || this.all().find((x) => x.ids?.includes(id)) : null;
    return s ? Response.json(widgetSettings(s.settings)) : Response.json({ v: 2, error: 'Unbekannt' }, { status: 404 });
  }
}
