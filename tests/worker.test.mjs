// Testet den Cloudflare Worker und die Versand-Zentrale lokal in Node (ohne Cloudflare): Verschlüsselung, Anmeldung,
// Pünktlichkeit, Familie am selben Ort, Störungen, Übernahme alter Daten, Bark, Sicherheit und Audio.
// Ein nachgebauter Push-Dienst entschlüsselt wie ein Handy; die Uhr ist künstlich (Tage in Sekunden).
import nodeCrypto from 'node:crypto';
import { encryptPayload, vapidHeader, generateVapidKeys, b64u } from '../cloudflare/webpush.js';
import worker, { tick } from '../cloudflare/worker.js';
import { cleanSettings, messagesFor, nextMessage, subId, widgetSettings } from '../server/core.mjs';
import { computeDay } from '../web/js/praytimes.js';
import { decryptPayload, phoneKeys, world } from './tools.mjs';

let failed = 0;
const ok = (name, cond, extra = '') => { console.log(`${cond ? '✓' : '✗'} ${name}${extra !== '' ? ' – ' + extra : ''}`); if (!cond) failed++; };
const log = console.log;
const quiet = async (f) => { console.log = () => {}; try { return await f(); } finally { console.log = log; } };

const MIN = 60000, HOUR = 3600000, DAY = 86400000;
const berlin = { name: 'Berlin', lat: 52.52, lon: 13.405, tz: 'Europe/Berlin' };
const modes = { fajr: 'athan', sunrise: 'off', dhuhr: 'athan', asr: 'notify', maghrib: 'athan', isha: 'athan' };
const settings = { location: berlin, calc: { method: 'MWL' }, modes, pre: 10 };
const plain = { ...settings, pre: 0 };
const day = (y, m, d, loc = berlin) => computeDay({ y, m, d }, loc, { method: 'MWL' });
const t = day(2026, 11, 27); // ein Freitag

// 1) RFC 8291, Anhang A – identische Ausgabe mit WebCrypto; VAPID-Signatur gültig
{
  const asPrivate = 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw';
  const ecdh = nodeCrypto.createECDH('prime256v1'); ecdh.setPrivateKey(Buffer.from(asPrivate, 'base64url'));
  const pub = ecdh.getPublicKey();
  const asJwk = { kty: 'EC', crv: 'P-256', d: asPrivate, x: b64u.enc(pub.subarray(1, 33)), y: b64u.enc(pub.subarray(33)) };
  const out = await encryptPayload('When I grow up, I want to be a watermelon',
    'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', 'BTBZMqHH6r4Tts7J_aSIgg',
    { asJwk, salt: 'DGv6ra1nlYgDCS1FRnbzlw' });
  ok('RFC-8291-Testvektor (WebCrypto)', b64u.enc(out) === 'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN');
  const p = phoneKeys(), msg = 'Zeit für Asr (العصر)';
  ok('Handy kann entschlüsseln', decryptPayload(Buffer.from(await encryptPayload(msg, p.keys.p256dh, p.keys.auth)), p.priv, p.keys.auth).toString() === msg);
  const v = await generateVapidKeys();
  const [, jwt, k] = (await vapidHeader('https://web.push.apple.com/abc', v, 'mailto:test@example.com')).match(/^vapid t=([^,]+), k=(.+)$/);
  const [h, c, sig] = jwt.split('.'), raw = b64u.dec(k);
  const jwk = { kty: 'EC', crv: 'P-256', x: b64u.enc(raw.subarray(1, 33)), y: b64u.enc(raw.subarray(33)) };
  ok('VAPID-Signatur gültig', nodeCrypto.verify('sha256', Buffer.from(`${h}.${c}`), { key: nodeCrypto.createPublicKey({ key: jwk, format: 'jwk' }), dsaEncoding: 'ieee-p1363' }, b64u.dec(sig))
    && JSON.parse(Buffer.from(b64u.dec(c))).aud === 'https://web.push.apple.com');
}

// 2) Anmelden
{
  const w = world(t.fajr - 2 * HOUR);
  const cfg = await (await w.call('/api/config')).json();
  ok('Öffentlicher Schlüssel', cfg.push === true && b64u.dec(cfg.vapidPublicKey).length === 65);
  ok('Schlüssel bleibt gleich', (await (await w.call('/api/config')).json()).vapidPublicKey === cfg.vapidPublicKey);
  const p = w.phone('handy', settings);
  const r = await p.sync();
  ok('Angemeldet, nächste Mitteilung bekannt', r.status === 200 && r.ok && r.next.prayer === 'fajr' && r.next.pre === true && r.next.at === t.fajr - 10 * MIN, JSON.stringify(r.next));
  const writes = w.kvWrites;
  const again = await p.sync();
  ok('Unverändert: kein Schreibvorgang', again.unchanged === true && w.kvWrites === writes);
  ok('Kein Hinweis mehr auf andere Handys am selben Ort', !('others' in again));
  const h = await (await w.call('/api/health')).json();
  ok('Gesundheitsprüfung: Zentrale läuft, Wecker gestellt', h.ledger === true && h.planned === true, JSON.stringify(h));
  const id = await subId(p.sub().endpoint);
  const wj = await (await w.call('/api/widget?id=' + id)).json();
  ok('Widget-Einstellungen abrufbar (nur Ort und Berechnung)', wj.name === 'Berlin' && wj.lat === 52.52 && wj.tz === 'Europe/Berlin' && wj.calc.method === 'MWL' && !('modes' in wj) && !('bark' in wj));
  ok('Widget: unbekannte Kennung → 404', (await w.call('/api/widget?id=' + 'f'.repeat(32))).status === 404);
  ok('Widget: ungültige Kennung → 400', (await w.call('/api/widget?id=../x')).status === 400);
  w.close();
}

// 3) Pünktlich: der Wecker klingelt auf die Sekunde, der verspätete Minutentakt sendet nichts doppelt
{
  const w = world(t.dhuhr - 5 * MIN);
  const p = w.phone('handy', plain);
  await p.sync();
  await w.until(t.dhuhr - 1000);
  ok('Vor Dhuhr: nichts', w.inbox.length === 0);
  await w.until(t.dhuhr + 5 * MIN);
  const m = w.inbox[0];
  ok('Dhuhr genau einmal, auf die Sekunde', w.inbox.length === 1 && Math.abs(m.at - t.dhuhr) <= 500, `${m?.at - t.dhuhr} ms`);
  ok('Freitag heißt Dhuhr (nicht Jumu’a)', m.msg.title === 'Zeit für Dhuhr (الظهر)', m.msg.title);
  ok('Athan-Kennzeichen, Ort, dringend, 8 Std. gültig', m.msg.athan === true && m.msg.body.endsWith('· Berlin') && m.urgency === 'high' && m.ttl === String(8 * 3600));
  ok('VAPID-Kopf vorhanden', /^vapid t=[\w-]+\.[\w-]+\.[\w-]+, k=/.test(m.authz));
  ok('App sieht: zuletzt zugestellt', (await p.sync()).last?.key === 'dhuhr:2026-11-27' && (await p.sync()).last.ok === true);
  // Wecker fällt aus: der Minutentakt (hier 45 s verspätet) holt es nach
  w.alarms = false; w.cronDelay = () => 45000;
  await w.until(t.asr + 3 * MIN);
  const a = p.got((x) => x.msg.prayer === 'asr');
  ok('Ohne Wecker: Minutentakt springt ein, genau einmal', a.length === 1 && a[0].at - t.asr <= MIN, `${(a[0]?.at - t.asr) / 1000} s später`);
  ok('Asr nur als Hinweis (kein Athan-Kennzeichen)', a[0]?.msg.athan === false);
  w.close();
}

// 4) Familie: fünf Handys in derselben Wohnung (gleicher Ort, gleicher Push-Dienst) – jedes bekommt alles genau einmal
{
  const w = world(Date.UTC(2026, 11, 27, 23));
  const names = ['papa', 'mama', 'sohn', 'tochter', 'oma'];
  const list = names.map((n, i) => w.phone(n, { ...settings, pre: i === 1 ? 0 : 10, location: { ...berlin, lat: berlin.lat + i * 1e-4 } }));
  // alle melden sich im selben Augenblick an
  const rs = await Promise.all(list.map((p) => p.sync()));
  ok('Gleichzeitig angemeldet: keins geht verloren', rs.every((r) => r.ok) && w.object.all().length === 5, w.object.all().length);
  w.cronDelay = () => Math.random() * 59000; // Takt kommt irgendwann
  await w.until(Date.UTC(2027, 0, 1, 23));
  let good = true, worst = 0;
  for (const p of list) {
    const keys = p.got().map((x) => x.msg.tag);
    if (new Set(keys).size !== keys.length || keys.length !== (p.settings.pre ? 10 : 5) * 5) good = false;
    for (const x of p.got()) worst = Math.max(worst, Math.abs(x.at - (x.msg.at || Math.round(x.at / MIN) * MIN)));
  }
  ok('Fünf Tage, fünf Handys: jede Mitteilung genau einmal', good, list.map((p) => `${p.name} ${p.got().length}`).join(', '));
  ok('Alle auf die Sekunde', worst <= 1000, `größte Abweichung ${worst} ms`);
  ok('Dabei kein Schreibvorgang im KV-Speicher', w.kvWrites <= 1 + 5, w.kvWrites);
  // „Nur dieses Gerät“ aus einer alten App-Version darf niemanden mehr abmelden
  const pr = await (await w.post('/api/prune', { endpoint: list[0].sub().endpoint })).json();
  ok('Alte App tippt „Nur dieses Gerät“: Familie bleibt angemeldet', pr.ok && pr.removed === 0 && w.object.all().length === 5);
  w.close();
}

// 5) Neu angemeldet, geändert, abgemeldet
{
  const w = world(t.dhuhr + 5 * MIN);
  const p = w.phone('neu', plain);
  await p.sync();
  await w.until(t.dhuhr + 30 * MIN);
  ok('Neu angemeldet kurz nach Dhuhr: Dhuhr kommt nicht nachträglich', w.inbox.length === 0);
  // in der Minute vor Asr ändert jemand Einstellungen (früher ging so eine Änderung verloren)
  await w.until(t.asr - 20000);
  await p.sync({ ...plain, modes: { ...modes, isha: 'off' } });
  await w.until(t.asr + 2 * MIN);
  ok('Änderung 20 s vor Asr: Asr kommt trotzdem', p.got((x) => x.msg.prayer === 'asr').length === 1);
  await w.until(t.isha + HOUR);
  ok('Isha ausgeschaltet: bleibt still', p.got((x) => x.msg.prayer === 'isha').length === 0 && p.got((x) => x.msg.prayer === 'maghrib').length === 1);
  await w.post('/api/unsubscribe', { endpoint: p.sub().endpoint });
  const n = w.inbox.length;
  await w.until(t.isha + DAY);
  ok('Abgemeldet: nichts mehr', w.inbox.length === n && (await w.state.storage.getAlarm()) === null);
  w.close();
}

// 6) Dasselbe Gerät meldet sich neu an (neues Abo) → das alte wird ersetzt, das Widget bleibt verbunden
{
  const w = world(t.dhuhr - HOUR);
  const p = w.phone('handy', plain, { widget: 'c4'.repeat(16) });
  await p.sync();
  const old = await subId(p.sub().endpoint);
  p.fresh();
  await p.sync({ ...plain, location: { ...berlin, name: 'Neuer Ort' } });
  ok('Neues Abo desselben Geräts ersetzt das alte', w.object.all().length === 1);
  const viaOld = await (await w.call('/api/widget?id=' + old)).json(), viaToken = await (await w.call('/api/widget?id=' + 'c4'.repeat(16))).json();
  ok('Widget mit alter Kennung folgt weiter der App', viaOld.name === 'Neuer Ort' && viaToken.name === 'Neuer Ort', `${viaOld.name}, ${viaToken.name}`);
  await w.until(t.dhuhr + 2 * MIN);
  ok('Trotzdem nur eine Mitteilung', w.inbox.length === 1);
  w.close();
}

// 6b) Zwei Handys mit derselben Geräte-Kennung (eins aus der Sicherung des anderen eingerichtet): keins verdrängt das andere
{
  const w = world(t.dhuhr - HOUR), device = 'd'.repeat(32), key = 'Cl0nE4Fq9Lm2Zx8Vb4Np6T';
  const papa = w.phone('papa', plain, { device }), kind = w.phone('kind', plain, { device });
  await papa.sync(); await kind.sync();
  const back = await papa.sync();
  ok('Zweites Handy mit gleicher Kennung erkannt', back.ok && back.twin === true && (await kind.sync()).twin !== true && w.object.all().length === 2);
  await w.until(t.dhuhr + 2 * MIN);
  ok('Beide bekommen den Athan genau einmal', papa.got().length === 1 && kind.got().length === 1, `${papa.got().length}/${kind.got().length}`);
  papa.device = 'e'.repeat(32); // die App holt sich eine eigene Kennung
  const own = await papa.sync();
  ok('Danach mit eigener Kennung', own.ok && !own.twin && w.object.all().length === 2);
  papa.fresh(); await papa.sync(); // neues Abo desselben Handys ersetzt nur sein eigenes altes
  await w.until(t.isha + 2 * MIN);
  ok('Auch später je genau einmal', w.object.all().length === 2 && papa.got((x) => x.msg.prayer === 'isha').length === 1 && kind.got((x) => x.msg.prayer === 'isha').length === 1);
  // Bark-Schlüssel aus der Sicherung mitkopiert: läutet bei einem, das andere bekommt Web-Push und wird gefragt
  await papa.sync({ ...plain, bark: { key } });
  const k2 = await kind.sync({ ...plain, bark: { key } });
  ok('Mitkopierter Bark-Schlüssel: Nachfrage statt Stille', k2.taken === true && k2.bark === false);
  w.close();
}

// 7) Übernahme aus dem KV-Speicher (bis Version 1.10 lagen die Abos dort) – niemand muss die App öffnen
{
  const w = world(t.maghrib - 3 * MIN);
  const phones = ['a', 'b', 'c'].map((n) => w.phone(n, plain));
  const entry = async (p, extra = {}) => ({ id: await subId(p.sub().endpoint), subscription: p.sub(), settings: cleanSettings(p.settings), device: p.device, updated: w.now - 5 * DAY, ...extra });
  const list = [await entry(phones[0]), await entry(phones[1], { device: undefined }), { ...(await entry(phones[2])), settings: { ...cleanSettings(plain), volume: 0.7, duaAfterAthan: false } }, { id: 'kaputt' }, null];
  await w.env.ATHAN.put('subs', JSON.stringify(list));
  // Maghrib wurde für „a“ schon von der alten Version verschickt und abgehakt
  w.object.sql.exec('INSERT INTO sent (k, t) VALUES (?, ?)', `dev:${phones[0].device}|maghrib:2026-11-27`, w.now);
  await w.until(t.maghrib + 2 * MIN);
  ok('Alte Abos übernommen, Maghrib kommt an (schon Verschicktes nicht noch einmal)', phones.map((p) => p.got().length).join() === '0,1,1', phones.map((p) => `${p.name} ${p.got().length}`).join(', '));
  // Zwischendurch läuft noch einmal eine alte Version und schreibt ein neues Handy in den KV-Speicher
  const d = w.phone('d', plain);
  await w.env.ATHAN.put('subs', JSON.stringify([await entry(phones[0], { updated: w.now - DAY }), await entry(d, { updated: w.now })]));
  w.env.CF_VERSION_METADATA = { id: 'neue-version' };
  await w.until(t.isha + 2 * MIN);
  ok('Nach neuer Veröffentlichung: auch das neue Handy ist dabei, keins fehlt', [...phones, d].every((p) => p.got((x) => x.msg.prayer === 'isha').length === 1), w.object.all().length);
  const kv = await w.env.ATHAN.get('subs', 'json');
  ok('Kopie im KV-Speicher im alten Format (für ältere Versionen)', await (async () => { await d.sync({ ...plain, clock: '12' }); const l = await w.env.ATHAN.get('subs', 'json'); return l.length === 4 && l.every((x) => x.id && x.subscription.endpoint && x.settings.location && x.updated); })(), kv.length);
  w.close();
}

// 8) Abo beim Push-Dienst erloschen → entfernen und beim nächsten Öffnen erneuern; die anderen merken nichts
await quiet(async () => {
  const w = world(t.maghrib - 2 * MIN);
  const alt = w.phone('alt', plain), gut = w.phone('gut', plain);
  await alt.sync(); await gut.sync();
  w.status = (id) => (id === 'alt-1' ? 410 : 201);
  await w.until(t.maghrib + 2 * MIN);
  const left = w.object.all().length;
  const again = await alt.sync();
  alt.fresh();
  const renewed = await alt.sync();
  await w.until(t.isha + MIN);
  console.log = log;
  ok('Erloschenes Abo entfernt, das andere Handy bekommt seinen Athan', left === 1 && gut.got((x) => x.msg.prayer === 'maghrib').length === 1);
  ok('App bekommt gesagt: neu anmelden', again.status === 409 && again.renew === true);
  ok('Danach kommt wieder alles an', renewed.ok && alt.got((x) => x.msg.prayer === 'isha').length === 1);
  w.close();
});

// 9) Push-Dienst gestört: wiederholen, später nachholen, nie doppelt
await quiet(async () => {
  const w = world(t.dhuhr - MIN);
  const p = w.phone('handy', plain);
  await p.sync();
  let n = 0;
  w.status = () => (++n <= 2 ? 503 : 201);
  await w.until(t.dhuhr + 5 * MIN);
  const first = p.got().length;
  n = -1e9; let down = t.asr + 3 * MIN;
  w.status = (id, now) => (now < down ? new TypeError('fetch failed') : 201);
  await w.until(t.asr + 8 * MIN);
  const a = p.got((x) => x.msg.prayer === 'asr');
  down = t.maghrib + 30 * MIN;
  await w.until(t.maghrib + 40 * MIN);
  console.log = log;
  ok('Kurze Störung: beim dritten Versuch zugestellt, genau einmal', first === 1);
  ok('Drei Minuten Ausfall: danach zugestellt, genau einmal', a.length === 1 && a[0].at - t.asr < 5 * MIN, `${Math.round((a[0]?.at - t.asr) / 1000)} s`);
  ok('Halbe Stunde Ausfall: nichts Veraltetes mehr', p.got((x) => x.msg.prayer === 'maghrib').length === 0);
  w.close();
});

// 10) Doppelte und parallele Läufe
{
  const w = world(t.isha - MIN);
  const p = w.phone('handy', plain);
  await p.sync();
  w.now = t.isha;
  await Promise.all([w.object.alarm(), tick(t.isha, w.env), tick(t.isha, w.env)]);
  await tick(t.isha, w.env);
  ok('Vier gleichzeitige Läufe: genau eine Mitteilung', p.got().length === 1, p.got().length);
  ok('Merker: Schlüssel pro Gerät, Gebet und Tag', w.object.rows('SELECT k FROM sent').map((r) => r.k).join() === `dev:${p.device}|isha:2026-11-27`);
  w.close();
}

// 11) Viele Handys: mehr, als ein Lauf verschicken darf
{
  const w = world(t.isha - MIN);
  const many = Array.from({ length: 75 }, (_, i) => w.phone('h' + i, plain));
  for (const p of many) await p.sync();
  await w.until(t.isha + 30000);
  const at = w.inbox.map((x) => x.at);
  ok('75 Handys: alle einmal, in wenigen Sekunden', many.every((p) => p.got().length === 1) && Math.max(...at) - t.isha < 5000, `${w.inbox.length} in ${(Math.max(...at) - Math.min(...at)) / 1000} s`);
  w.close();
}

// 12) Versand-Zentrale nicht erreichbar: Notbetrieb aus dem KV-Speicher, danach nichts doppelt
await quiet(async () => {
  const w = world(t.maghrib - 5 * MIN);
  const p = w.phone('handy', plain), q = w.phone('zweites', plain);
  await w.call('/api/config'); // wie die App: zuerst der Schlüssel, dann die Anmeldung
  await p.sync(); await q.sync();
  const good = w.env.LEDGER;
  w.env.LEDGER = { idFromName: (n) => n, get: () => ({ fetch: async () => { throw new Error('nicht erreichbar'); } }) };
  w.alarms = false;
  await w.until(t.maghrib + 2 * MIN);
  const during = [p.got().length, q.got().length];
  w.env.LEDGER = good; w.alarms = true;
  await w.until(t.maghrib + 9 * MIN);
  console.log = log;
  ok('Notbetrieb: Maghrib kommt trotzdem an', during.join() === '1,1', during.join());
  ok('Zentrale wieder da: Maghrib nicht noch einmal', p.got().length === 1 && q.got().length === 1);
  await w.until(t.isha + MIN);
  ok('Danach normal weiter', p.got((x) => x.msg.prayer === 'isha').length === 1);
  w.close();
});

// 13) KV-Tageslimit erreicht: Mitteilungen laufen weiter
await quiet(async () => {
  const w = world(t.fajr - HOUR);
  const p = w.phone('handy', plain);
  await w.call('/api/config');
  w.kvBroken = true;
  const r = await p.sync();
  await w.until(t.isha + MIN);
  console.log = log;
  ok('KV-Speicher nimmt nichts mehr an: Anmelden und alle fünf Gebete klappen trotzdem', r.ok && p.got().length === 5, p.got().length);
  w.kvBroken = false;
  await w.until(t.isha + 3 * MIN);
  ok('Kopie wird nachgeholt', (await w.env.ATHAN.get('subs', 'json'))?.length === 1);
  w.close();
});

// 14) Test-Knopf: sofort oder nach ein paar Sekunden (Handy sperren)
{
  const w = world(t.dhuhr - 3 * HOUR);
  const p = w.phone('handy', plain);
  await p.sync();
  const r = await w.post('/api/test', { endpoint: p.sub().endpoint });
  ok('Test sofort', r.status === 200 && p.got().length === 1 && p.got()[0].msg.test === true && p.got()[0].msg.athan === true);
  ok('Test gedrosselt', (await w.post('/api/test', { endpoint: p.sub().endpoint })).status === 429);
  w.now += 10000;
  const s = await (await w.post('/api/test', { endpoint: p.sub().endpoint, delay: 10 })).json();
  await w.until(w.now + 9000);
  const before = p.got().length;
  await w.until(w.now + 3 * MIN);
  const m = p.got().at(-1);
  ok('Test in 10 Sekunden: genau einmal, wie ein echtes Gebet', s.scheduled && before === 1 && p.got().length === 2 && Math.abs(m.at - s.at) <= 500 && m.msg.title.startsWith('Zeit für'), `${m.at - s.at} ms`);
  ok('Unbekanntes Abo → 404', (await w.post('/api/test', { endpoint: 'https://push.test/x' })).status === 404);
  w.close();
}

// 15) iPhone mit Bark: Athan als Mitteilungston, Ersatz über Web-Push
await quiet(async () => {
  const say = (...a) => { console.log = log; ok(...a); console.log = () => {}; };
  const w = world(t.dhuhr - MIN);
  const key = 'ynJ5Ft4atkMkWeo2PAvFhF';
  const st = { ...settings, sound: { fajr: 'makkah_fajr', other: 'abdulbaset' }, bark: { key, critical: false } };
  const p = w.phone('iphone', st);
  await p.sync();
  await w.until(t.dhuhr + MIN);
  const d = w.bark[0];
  say('Dhuhr über Bark, kein zusätzlicher Web-Push', w.bark.length === 1 && w.inbox.length === 0, d?.title);
  say('Bark: Athan-Ton als soundUrl, Ersatz = importierter „athan“', d?.soundUrl === 'https://athan.basselhamadeh3.workers.dev/sounds/abdulbaset.caf' && d.sound === 'athan');
  say('Bark: Mekka-Bild, zeitkritisch, Gruppe, Symbol', d?.image.endsWith('/img/makkah.jpg') && d.level === 'timeSensitive' && d.group === 'Athan' && d.icon.endsWith('/icons/icon-192.png') && d.device_key === key);
  say('Bark-ID stabil pro Gebet und Tag', d?.id === 'athan-2026-11-27-dhuhr', d?.id);
  await w.until(t.asr + MIN);
  say('Erinnerung ohne Athan-Ton', w.bark[1]?.title === 'Asr in 10 Minuten' && !w.bark[1].soundUrl && w.bark[1].level === 'active');
  say('Nur Hinweis: ohne Athan-Ton', w.bark[2]?.title.startsWith('Zeit für Asr') && !w.bark[2].soundUrl);
  const tr = await (await w.post('/api/test', { endpoint: p.sub().endpoint })).json();
  say('Test wie ein echtes Gebet (Text + Athan-Ton)', tr.via === 'bark' && /^Zeit für \w+ \(/.test(w.bark.at(-1).title) && w.bark.at(-1).soundUrl);
  // auch bei Lautlos
  await p.sync({ ...st, pre: 0, bark: { key, critical: true, volume: 6 } });
  await w.until(t.maghrib + MIN);
  say('Kritisch: läutet auch bei Lautlos, eigene Lautstärke', w.bark.at(-1).level === 'critical' && w.bark.at(-1).volume === 6, w.bark.at(-1).volume);
  say('Ältere App ohne diese Angabe: allgemeine Lautstärke', cleanSettings({ ...st, volume: 0.7, bark: { key, critical: true } }).bark.volume === 7);
  // Bark lehnt ab → Web-Push
  w.barkReply = () => ({ code: 400, message: 'failed to get device token' });
  await w.until(t.isha + MIN);
  say('Bark lehnt ab → Web-Push', p.got((x) => x.msg.prayer === 'isha').length === 1);
  // Bark antwortet nicht: vermutlich zugestellt → kein zweiter Versand
  w.barkReply = () => Object.assign(new Error('The operation was aborted due to timeout'), { name: 'TimeoutError' });
  const tf = day(2026, 11, 28), n = w.inbox.length;
  await w.until(tf.fajr + 3 * MIN);
  say('Bark ohne Antwort: kein zusätzlicher Web-Push', w.inbox.length === n && w.bark.filter((b) => b.id === 'athan-2026-11-28-fajr').length === 1);
  // Bark nicht erreichbar (keine Verbindung) → Web-Push statt Stille
  w.barkReply = () => new TypeError('fetch failed');
  await w.until(tf.dhuhr + 3 * MIN);
  say('Bark nicht erreichbar → Web-Push', p.got((x) => x.msg.tag === 'athan-2026-11-28-dhuhr').length === 1);
  await p.sync({ ...st, bark: { key: 'https://evil.example/x' } });
  say('Ungültiger Bark-Schlüssel verworfen', w.object.all()[0].settings.bark === null);
  w.close();
});

// 15b) Auf Wunsch die Dua als zweiter Ton, wenn der Athan-Ton zu Ende ist – unter derselben Kennung (eine Mitteilung)
await quiet(async () => {
  const say = (...a) => { console.log = log; ok(...a); console.log = () => {}; };
  const w = world(t.dhuhr - MIN), key = 'Du4Fq9Lm2Zx8Vb4Np6Tr1Y';
  const st = { ...plain, pre: 10, sound: { fajr: 'makkah_fajr', other: 'makkah_mulla' }, bark: { key, dua: true } };
  const p = w.phone('iphone', st);
  await p.sync();
  await w.until(t.dhuhr + 20000);
  say('Athan-Ton zuerst, allein', w.bark.length === 1 && w.bark[0].soundUrl.endsWith('/sounds/makkah_mulla.caf'));
  await w.until(t.dhuhr + 3 * MIN);
  const [a, d] = w.bark, gap = (d?.at - a.at) / 1000;
  say('Danach die Dua: gleiche Kennung, Dua-Ton und Text', w.bark.length === 2 && d.id === a.id && d.soundUrl.endsWith('/sounds/dua.caf') && d.title === a.title && d.body.includes('الدَّعْوَةِ'), d?.id);
  say('Erst wenn der Athan-Ton (27,4 s) zu Ende ist', gap > 29 && gap < 35, `${gap} s später`);
  say('Anzeige in der App bleibt beim Gebet', (await p.sync()).last.key === 'dhuhr:2026-11-27');
  await w.until(t.maghrib - 5 * MIN);
  say('Asr (nur Hinweis) und Erinnerungen: ohne Dua', w.bark.filter((x) => x.soundUrl?.endsWith('dua.caf')).length === 1);
  // Wecker fällt aus: der Minutentakt holt den Athan nach, die Dua kommt trotzdem nie zugleich mit ihm
  w.alarms = false; w.cronDelay = () => 40000;
  const n = w.bark.length;
  await w.until(t.maghrib + 4 * MIN);
  const late = w.bark.slice(n).filter((x) => x.soundUrl);
  say('Verspätet: Dua nie zugleich mit dem Athan', late.length === 1 || late[1].at - late[0].at > 29000, late.map((x) => x.soundUrl.split('/').pop()).join(', '));
  w.alarms = true;
  // Bark lehnt ab → Web-Push übernimmt den Hinweis, ein zweiter Ton entfällt
  const fine = w.barkReply;
  w.barkReply = () => ({ code: 400, message: 'failed to get device token' });
  await w.until(t.isha + 3 * MIN);
  say('Bark geht nicht: eine Web-Push-Mitteilung, keine zweite', p.got((x) => x.msg.prayer === 'isha').length === 1);
  w.barkReply = fine;
  const m = w.bark.length;
  await w.post('/api/test', { endpoint: p.sub().endpoint });
  await w.until(w.now + 2 * MIN);
  say('Test: Athan, danach Dua', w.bark.length === m + 2 && w.bark.at(-1).id === w.bark.at(-2).id && w.bark.at(-1).soundUrl.endsWith('dua.caf'));
  await p.sync({ ...st, bark: { key } });
  const k = w.bark.length;
  await w.until(day(2026, 11, 28).dhuhr + 3 * MIN);
  say('Ausgeschaltet: genau eine pro Gebet', w.bark.slice(k).filter((x) => x.id === 'athan-2026-11-28-dhuhr').length === 1 && !w.bark.slice(k).some((x) => x.soundUrl?.endsWith('dua.caf')));
  w.close();
});

// 16) Derselbe Bark-Schlüssel zweimal
{
  const key = 'Qw7Fq9Lm2Zx8Vb4Np6Tr1Y';
  // a) App auf demselben iPhone neu installiert (vom Nutzer bestätigt), anderer Ort (Isha eine Minute früher) → nur eine Mitteilung
  let w = world(t.isha - 10 * MIN);
  const near = { ...berlin, lat: 52.62, lon: 13.2 };
  const a = w.phone('alte-installation', { ...plain, location: near, bark: { key } }), b = w.phone('neue-installation', { ...plain, bark: { key } });
  await a.sync(); w.now += 1000;
  const asked = await b.sync();
  const r = await b.sync(null, { takeover: true });
  ok('Schlüssel schon vergeben: App fragt nach, nach der Bestätigung bleibt nur das neue Abo', asked.taken === true && asked.bark === false && r.taken === false && r.bark === true && w.object.all().length === 1 && w.object.all()[0].device === b.device);
  await w.until(t.isha + 5 * MIN);
  ok('Isha nur einmal (nicht 18:25 und 18:26)', w.bark.length === 1 && w.inbox.length === 0, w.bark.length);
  w.close();
  // b) Mama trägt versehentlich Papas Schlüssel ein → Papa behält Bark, Mama bekommt ihre Mitteilungen per Web-Push
  w = world(t.isha - 10 * MIN);
  const papa = w.phone('papa', { ...plain, bark: { key } }), mama = w.phone('mama', { ...plain, bark: { key } });
  await papa.sync(); w.now += 1000; await mama.sync(); w.now += 1000; await papa.sync(); await mama.sync();
  await w.until(t.isha + 5 * MIN);
  ok('Zwei Handys mit demselben Bark-Schlüssel: beide bekommen genau eine Mitteilung', w.bark.length === 1 && papa.got().length === 0 && mama.got().length === 1, `Bark ${w.bark.length}, Mama ${mama.got().length}`);
  w.close();
}

// 17) Ramadan: eigener Fajr-Athan mit Dua, Laterne als Symbol
{
  const tr = day(2027, 2, 20), tn = day(2027, 4, 20); // 13. Ramadan 1448, danach
  const key = 'Rm4Fq9Lm2Zx8Vb4Np6Tr1Y';
  const sound = { fajr: 'makkah_mulla', other: 'makkah_mulla', ramadanFajr: 'mishary_fajr' };
  const fajr = async (at, s) => {
    const w = world(at - MIN); await w.phone('iphone', { ...plain, sound: s, bark: { key } }).sync(); await w.until(at + 30000); w.close(); return w.bark[0];
  };
  const r = await fajr(tr.fajr, sound);
  ok('Ramadan-Fajr: Fajr-Athan mit Dua (Mishary), Laterne als Symbol', r?.soundUrl.endsWith('/sounds/mishary_fajr.caf') && /Suhoor/.test(r.title) && r.icon.endsWith('/icons/icon-ramadan-192.png'), r?.title);
  const n = await fajr(tn.fajr, sound);
  ok('Nach Ramadan: gewohnter Ton und Achtstern', n?.soundUrl.endsWith('/sounds/makkah_mulla.caf') && n.icon.endsWith('/icons/icon-192.png'));
  ok('„Wie sonst“: auch im Ramadan der gewohnte Ton', (await fajr(tr.fajr, { ...sound, ramadanFajr: 'off' }))?.soundUrl.endsWith('/sounds/makkah_mulla.caf'));
  ok('Ohne Angabe: Vorgabe mit Dua', (await fajr(tr.fajr, { fajr: 'makkah_mulla', other: 'makkah_mulla' }))?.soundUrl.endsWith('/sounds/mishary_fajr.caf'));
  const off = cleanSettings({ ...plain, sound: { ramadanFajr: 'off' } });
  ok('„Wie sonst“ bleibt beim erneuten Einlesen erhalten', off.sound.ramadanFajr === null && cleanSettings(off).sound.ramadanFajr === null);
  const w = world(tr.maghrib - MIN); const p = w.phone('android', plain); await p.sync(); await w.until(tr.maghrib + 30000);
  ok('Iftar-Mitteilung mit Ramadan-Kennzeichen', /^Iftar:/.test(p.got()[0]?.msg.title) && p.got()[0].msg.ramadan === true, p.got()[0]?.msg.title);
  w.close();
}

// 18) Weltweit: andere Zeitzonen, Sommerzeit, hoher Norden
{
  const places = [
    { name: 'Auckland', lat: -36.85, lon: 174.76, tz: 'Pacific/Auckland' }, { name: 'New York', lat: 40.71, lon: -74.0, tz: 'America/New_York' },
    { name: 'Mekka', lat: 21.42, lon: 39.83, tz: 'Asia/Riyadh' }, { name: 'Tromsø', lat: 69.65, lon: 18.96, tz: 'Europe/Oslo' }, { name: 'Kabul', lat: 34.53, lon: 69.17, tz: 'Asia/Kabul' },
  ];
  const w = world(Date.UTC(2027, 2, 26)); // Umstellung auf Sommerzeit am 28.3.2027
  const list = places.map((l) => w.phone(l.name, { ...plain, location: l }));
  for (const p of list) await p.sync();
  await w.until(Date.UTC(2027, 2, 31));
  const bad = list.filter((p) => { const g = p.got(); return g.length !== 25 || new Set(g.map((x) => x.msg.tag)).size !== 25 || g.some((x) => Math.abs(x.at - x.msg.at) > 1000); });
  ok('Fünf Orte weltweit, über die Zeitumstellung: je 5 Gebete am Tag, pünktlich', !bad.length, list.map((p) => `${p.name} ${p.got().length}`).join(', '));
  // Mitteilungen in der Sprache der App; ältere Apps ohne Angabe: Deutsch
  const day = Date.parse('2027-02-20T00:00:00+01:00'), said = (lang) => messagesFor(cleanSettings({ ...plain, location: { name: 'Köln', lat: 50.94, lon: 6.96, tz: 'Europe/Berlin' }, modes: { fajr: 'athan', sunrise: 'notify', maghrib: 'athan', isha: 'athan' }, pre: 10, lang }), day, day + DAY).sort((a, b) => a.at - b.at).map((m) => m.data.title);
  ok('Texte auf Deutsch, Englisch und Arabisch', said().join('|') === 'Fajr in 10 Minuten|Suhoor endet: Zeit für Fajr (الفجر)|Shuruq in 10 Minuten|Sonnenaufgang (الشروق)|Maghrib in 10 Minuten|Iftar: Zeit für Maghrib (المغرب)|Isha in 10 Minuten|Zeit für Isha (العشاء)'
    && said('en').join('|') === 'Fajr in 10 minutes|Suhoor ends: time for Fajr (الفجر)|Sunrise in 10 minutes|Sunrise (الشروق)|Maghrib in 10 minutes|Iftar: time for Maghrib (المغرب)|Isha in 10 minutes|Time for Isha (العشاء)'
    && said('ar').join('|') === 'الفجر بعد 10 دقائق|انتهى السحور: حان وقت صلاة الفجر|الشروق بعد 10 دقائق|الشروق|المغرب بعد 10 دقائق|الإفطار: حان وقت صلاة المغرب|العشاء بعد 10 دقائق|حان وقت صلاة العشاء', said('ar').join('|'));
  ok('Sprache: unbekannte wird Deutsch, das Widget bekommt sie mit', cleanSettings({ ...plain, lang: 'constructor' }).lang === 'de' && widgetSettings(cleanSettings({ ...plain, lang: 'ar' })).lang === 'ar');
  ok('Alles aus: kein nächster Termin', nextMessage(cleanSettings({ ...plain, modes: {} }), w.now) === null);
  w.close();
}

// 19) Sicherheit
{
  const w = world(t.dhuhr);
  const p = w.phone('handy', plain), subscription = p.sub();
  const strict = { ...w.env, ATHAN_TEST_ENDPOINTS: undefined };
  const post = (body) => worker.fetch(new Request('https://athan.test/api/subscribe', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }), strict);
  ok('Fremder Push-Host abgelehnt', (await post({ subscription: { ...subscription, endpoint: 'https://evil.example/x' }, settings })).status === 400);
  ok('http-Endpoint abgelehnt', (await post({ subscription: { ...subscription, endpoint: 'http://web.push.apple.com/x' }, settings })).status === 400);
  ok('Apple, Google, Mozilla und Microsoft erlaubt', (await Promise.all(['web.push.apple.com/Q', 'fcm.googleapis.com/fcm/send/x', 'updates.push.services.mozilla.com/wpush/v2/x', 'wns2-by3p.notify.windows.com/w/?token=x'].map((e) => post({ subscription: { ...subscription, endpoint: 'https://' + e }, settings })))).every((r) => r.status === 200));
  ok('Fremde Herkunft abgelehnt', (await w.post('/api/subscribe', { subscription, settings }, { Origin: 'https://evil.example' })).status === 403);
  ok('Kein JSON abgelehnt', (await w.call('/api/subscribe', { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: 'x' })).status === 415);
  ok('Zu große Anfrage abgelehnt', (await w.post('/api/subscribe', { pad: 'x'.repeat(20000) })).status === 413);
  ok('Ungültiger Ort abgelehnt', (await w.post('/api/subscribe', { subscription, settings: { ...settings, location: { lat: 999 } } })).status === 400);
  ok('GET auf POST-Route abgelehnt', (await w.call('/api/subscribe')).status === 405);
  let last; for (let i = 0; i < 61; i++) last = await w.post('/api/subscribe', { subscription, settings }, { 'cf-connecting-ip': '192.0.2.7' });
  ok('Zu viele Anfragen von einer Adresse gebremst', last.status === 429);
  ok('Unbekannte Adresse → 404', (await w.post('/api/gibtsnicht', {})).status === 404);
  ok('Ungültige Test-Adresse → 400', (await w.post('/api/test', { endpoint: 'x' })).status === 400);
  ok('Fremde können kein Handy abmelden, ohne dessen geheime Adresse zu kennen', (await (await w.post('/api/unsubscribe', { endpoint: 'https://push.test/geraten' })).json()).ok && w.object.all().length > 0);
  ok('Statische Dateien über ASSETS', (await (await w.call('/index.html')).text()) === 'asset');
  const d = await w.call('/athan.caf?v=abdulbaset');
  ok('Bark-Import: athan.caf zum Laden', d.status === 200 && d.headers.get('content-disposition') === 'attachment; filename="athan.caf"' && d.headers.get('content-type') === 'audio/x-caf');
  w.close();
}

// 20) Audio: einmal laden, dann aus dem KV, mit Range (Safari)
{
  const w = world(t.dhuhr);
  const fake = new Uint8Array(5000); fake.set([0x49, 0x44, 0x33, 4]);
  let n = 0;
  w.net = async () => { n++; return new Response(fake, { headers: { 'Content-Type': 'audio/mpeg' } }); };
  let a = await w.call('/audio/makkah_mulla');
  ok('Audio geladen', a.status === 200 && a.headers.get('content-type') === 'audio/mpeg' && (await a.arrayBuffer()).byteLength === 5000);
  a = await w.call('/audio/makkah_mulla', { headers: { Range: 'bytes=0-1' } });
  ok('Range 0-1 → 206', a.status === 206 && a.headers.get('content-range') === 'bytes 0-1/5000' && (await a.arrayBuffer()).byteLength === 2);
  a = await w.call('/audio/makkah_mulla', { headers: { Range: 'bytes=4000-' } });
  ok('Range 4000- → 206', a.status === 206 && a.headers.get('content-range') === 'bytes 4000-4999/5000');
  ok('Quelle nur einmal geladen', n === 1, n);
  ok('Unbekannte Stimme → 404', (await w.call('/audio/gibtsnicht')).status === 404);
  w.net = async () => new Response('<html>Fehler</html>', { headers: { 'Content-Type': 'text/html' } });
  ok('Quelle liefert keine Aufnahme → 502, nichts gespeichert', (await w.call('/audio/husary')).status === 502 && (await w.env.ATHAN.get('audio:husary')) === null);
  w.close();
}

// 21) Rezitation fürs Gebet: Vers für Vers, geprüfte Adressen, zweite Quelle, kurze Suren im KV
{
  const w = world(t.dhuhr);
  const fake = new Uint8Array(900); fake.set([0x49, 0x44, 0x33, 4]);
  let asked = [];
  w.net = async (u) => { asked.push(String(u)); return /islamic\.network/.test(u) ? new Response('weg', { status: 503 }) : new Response(fake); };
  const r = await w.call('/quran/alafasy/112004');
  ok('Vers geladen, zweite Quelle hilft aus', r.status === 200 && (await r.arrayBuffer()).byteLength === 900
    && asked.join() === 'https://cdn.islamic.network/quran/audio/128/ar.alafasy/6225.mp3,https://everyayah.com/data/Alafasy_128kbps/112004.mp3', asked.join());
  asked = [];
  ok('Kurze Sure danach aus dem KV', (await w.call('/quran/alafasy/112004')).status === 200 && !asked.length);
  await w.call('/quran/sudais/114006');
  ok('Letzter Vers = Nummer 6236', asked[0]?.endsWith('/192/ar.abdurrahmaansudais/6236.mp3'), asked[0]);
  await w.call('/quran/husary/078001');
  ok('Lange Sure wird nicht im KV abgelegt', (await w.env.ATHAN.get('quran:husary:078001')) === null && (await w.env.ATHAN.get('quran:sudais:114006')) !== null);
  const bad = await Promise.all(['alafasy/112005', 'alafasy/115001', 'alafasy/000001', 'alafasy/001000', 'niemand/001001'].map((x) => w.call(`/quran/${x}`)));
  ok('Unbekannte Verse und Rezitatoren → 404', bad.every((x) => x.status === 404), bad.map((x) => x.status).join());
  w.close();
}

console.log(failed ? `\n${failed} Test(s) fehlgeschlagen` : '\nAlle Worker-Tests bestanden');
process.exit(failed ? 1 : 0);
