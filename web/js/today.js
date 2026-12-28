// Ansicht „Heute“: Sonnenbahn mit dem nächsten Gebet, die Zeiten als Fenster – und das Himmelsbild dahinter
import { computeDay, upcomingEvents, zonedParts, addDays, sunAltitude, PRAYERS } from './praytimes.js';
import { moonPosition, moonIllumination, moonLitPath, moonRotation } from './astro.js';
import { specialDay, hijriParts, moonPhaseName } from './hijri.js';
import { skyAt } from './palette.js';
import { windowFrame } from './fenster.js';
import * as plat from './platform.js';
import { $, app, t as tx, LOCALE, INFO, MODES, esc, setHTML, setText, tz, fmtTime, hijri, hijriAdj, isRamadanDay, hms, commit, toast, openSheet, closeSheet, bindSheet } from './state.js';

// ---------------- Himmel ----------------
const rgb = (c) => `rgb(${c.join(',')})`;
function paintSky(now, ctx) {
  const root = document.documentElement.style;
  if (!app.S.location || !ctx) { root.setProperty('--stars', 0.6); return; }
  const alt = sunAltitude(now, app.S.location.lat, app.S.location.lon);
  const evening = isFinite(ctx.t.dhuhr) ? now >= ctx.t.dhuhr || now < ctx.t.fajr - 6 * 3600000 : zonedParts(now, tz()).h >= 12;
  const c = skyAt(alt, evening, isRamadanDay(now));
  root.setProperty('--sky-top', rgb(c.top));
  root.setProperty('--sky-mid', rgb(c.mid));
  root.setProperty('--sky-low', rgb(c.low));
  root.setProperty('--glow', `rgba(${c.glow.slice(0, 3).map(Math.round).join(',')},${c.glow[3].toFixed(3)})`);
  root.setProperty('--stars', c.stars.toFixed(2));
  // Lichtschein dort, wo die Sonne gerade steht (links morgens, rechts abends)
  const rise = ctx.t.sunrise, set = ctx.t.sunset;
  let fx = evening ? 0.9 : 0.1, fy = 0.34;
  if (isFinite(rise) && isFinite(set) && now >= rise && now <= set) {
    const f = (now - rise) / (set - rise);
    fx = 0.1 + 0.8 * f; fy = 0.32 - 0.2 * Math.sin(Math.PI * f);
  }
  root.setProperty('--glow-x', `${Math.round(fx * 100)}%`);
  root.setProperty('--glow-y', `${Math.round(fy * 100)}%`);
  document.querySelector('meta[name="theme-color"]').content = '#' + c.top.map((x) => x.toString(16).padStart(2, '0')).join('');
}

// ---------------- Tag berechnen ----------------
function dayContext(now) {
  const { S } = app, zone = tz();
  const today = zonedParts(now, zone);
  const date = { y: today.y, m: today.m, d: today.d };
  const t = computeDay(date, S.location, S.calc);
  const yest = computeDay(addDays(date, -1), S.location, S.calc);
  const tomo = computeDay(addDays(date, 1), S.location, S.calc);
  const next = upcomingEvents(S.location, S.calc, now, 2).find((e) => e.at > now);
  let current = null;
  for (const k of PRAYERS) if (isFinite(t[k]) && t[k] <= now) current = k;
  return { date, t, yest, tomo, next, current };
}

// Sonnenbahn: Halbellipse über dem Horizont, darunter der flache Weg durch die Nacht (Maße wie im SVG)
const ARC = { x: 180, y: 192, rx: 166, up: 174, down: 34 };
const dayPoint = (f) => ({ x: ARC.x - ARC.rx * Math.cos(Math.PI * f), y: ARC.y - ARC.up * Math.sin(Math.PI * f), day: true });
function arcPos(e, ctx) {
  const { t, yest, tomo } = ctx;
  const rise = t.sunrise, set = t.sunset;
  if (isFinite(rise) && isFinite(set) && e >= rise && e <= set) return dayPoint((e - rise) / (set - rise));
  let start, end;
  if (isFinite(set) && e > set) { start = set; end = tomo.sunrise; } else { start = yest.sunset; end = rise; }
  const g = isFinite(start) && isFinite(end) ? Math.min(1, Math.max(0, (e - start) / (end - start))) : 0.5;
  return { x: ARC.x + ARC.rx * Math.cos(Math.PI * g), y: ARC.y + ARC.down * Math.sin(Math.PI * g), day: false };
}

function renderArc(now, ctx) {
  const nextKey = ctx.next && ctx.next.date.d === ctx.date.d ? ctx.next.prayer : null;
  setHTML($('#arcMarks'), PRAYERS.filter((k) => isFinite(ctx.t[k])).map((k) => {
    const p = arcPos(ctx.t[k], ctx);
    return `<circle class="mark ${k === nextKey ? 'next' : ctx.t[k] <= now ? 'passed' : ''}" cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${k === nextKey ? 6 : 4}"><title>${esc(INFO[k].name)} ${esc(fmtTime(ctx.t[k]))}</title></circle>`;
  }).join(''));
  const o = arcPos(now, ctx), at = `cx="${o.x.toFixed(1)}" cy="${o.y.toFixed(1)}"`;
  $('#orb').innerHTML = o.day ? `<circle ${at} r="34" fill="url(#sunGlow)"/><circle ${at} r="10.5" fill="#FFE3A0"/>`
    : `<circle ${at} r="5.5" class="sun-below"><title>${esc(tx('Sonne unter dem Horizont'))}</title></circle>`;
  renderMoon(now, o.day ? o : null);
  setText($('#arcRise'), fmtTime(ctx.t.sunrise)); setText($('#arcSet'), fmtTime(ctx.t.sunset));
  const done = $('#dayDone');
  if (isFinite(ctx.t.sunrise) && now > ctx.t.sunrise) {
    const p = now >= ctx.t.sunset ? { x: ARC.x + ARC.rx, y: ARC.y } : o;
    done.setAttribute('d', `M${ARC.x - ARC.rx} ${ARC.y}A${ARC.rx} ${ARC.up} 0 0 1 ${p.x.toFixed(2)} ${p.y.toFixed(2)}`);
  } else done.setAttribute('d', '');
}

// Uhrzeit am Ort – nur auf dem Computer (das Handy zeigt sie selbst)
let clockFmt = null, clockKey = '';
function renderClock(now) {
  if (!plat.isComputer) return;
  const key = `${tz()}|${app.S.clock}`;
  if (key !== clockKey) { clockKey = key; clockFmt = new Intl.DateTimeFormat(LOCALE, { timeZone: tz(), hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: app.S.clock === '12' ? 'h12' : 'h23' }); }
  const p = Object.fromEntries(clockFmt.formatToParts(now).map((x) => [x.type, x.value]));
  setHTML($('#clock'), `${p.hour}:${p.minute}<small>${p.second}</small>`);
}

// Mond auf derselben Bahn wie die Sonne, von Ost nach West nach seinem echten Azimut; Phase und Lage der hellen Seite berechnet
function renderMoon(now, sun) {
  const g = $('#moonG');
  const { lat, lon } = app.S.location;
  const pos = moonPosition(now, lat, lon);
  const { x, y } = dayPoint(Math.min(0.94, Math.max(0.06, (pos.azimuth + 110) / 220)));
  if (pos.altitude < -1 || (sun && Math.hypot(sun.x - x, sun.y - y) < 32)) { g.innerHTML = ''; return; }
  const ill = moonIllumination(now), r = 11.5, rot = moonRotation(now, lat, lon);
  g.style.opacity = sun ? '0.6' : '1';
  g.innerHTML = `<title>${esc(tx('Mond: {phase}, {n} % beleuchtet', { phase: tx(moonPhaseName(ill.phase)), n: Math.round(ill.fraction * 100) }))}</title>
    <circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${(20 + 16 * ill.fraction).toFixed(1)}" fill="url(#moonHalo)" opacity="${(0.35 + 0.65 * ill.fraction).toFixed(2)}"/>
    <g transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${rot.toFixed(1)})"><circle r="${r}" class="moon-dark"/><path d="${moonLitPath(ill.fraction, r)}" class="moon-lit"/></g>`;
}

// ---------------- Gebetszeiten als Fenster ----------------
function renderList(now, ctx) {
  const { t, next, current } = ctx, ramadan = isRamadanDay(now);
  setHTML($('#times'), PRAYERS.map((k) => {
    const L = INFO[k], mode = app.S.modes[k], M = MODES[mode];
    const soon = next?.prayer === k, at = soon ? next.at : t[k]; // nach Isha steht hier schon das Fajr von morgen
    const cls = soon ? 'next' : current === k ? 'current' : t[k] <= now ? 'passed' : '';
    return `<li class="win ${cls}">${windowFrame(k, 'w', ramadan)}
      <button class="t-mode" type="button" data-prayer="${k}" data-mode="${mode}" aria-haspopup="dialog" aria-label="${esc(tx('{name}, {about}, {time}. {mode}, ändern', { ...L, time: fmtTime(at), mode: M.name }))}">
        <span class="w-name">${L.name}</span><span class="w-ar" lang="ar">${L.ar}</span><span class="w-time">${fmtTime(at)}</span><svg class="w-mode"><use href="#${M.icon}"/></svg>
      </button></li>`;
  }).join(''));
  $('#times').classList.toggle('h12', app.S.clock === '12');
  const ill = moonIllumination(now);
  setHTML($('#extras'), [[tx('Imsak'), fmtTime(t.imsak), tx('Beginn der Enthaltung vor Fajr')], [tx('Mitternacht'), fmtTime(t.midnight), tx('Mitte der islamischen Nacht')], [tx('Qiyam'), fmtTime(t.lastThird), tx('Qiyam al-Layl: Beginn des letzten Drittels der Nacht')], [tx('Mond'), `${Math.round(ill.fraction * 100)}${LOCALE === 'de-DE' ? ' ' : ''}%`, tx(moonPhaseName(ill.phase))]]
    .map(([n, v, title]) => `<div title="${esc(title)}"><dt>${esc(n)}</dt><dd>${esc(v)}</dd></div>`).join(''));
}

function renderHeader(now) {
  setText($('#placeName'), app.S.location ? app.S.location.name : tx('Ort wählen'));
  // lang (Computer) und kurz (Handy: neben dem Ort, ohne eigene Zeile)
  setText($('#hijriLong'), hijri(now, { day: 'numeric', month: 'long', year: 'numeric' }, 'ar'));
  setText($('#hijriShort'), hijri(now, { day: 'numeric', month: 'long' }, 'ar'));
  $('#hijriAr').title = hijri(now, { day: 'numeric', month: 'long', year: 'numeric' });
  const date = (o) => new Intl.DateTimeFormat(LOCALE, { timeZone: tz(), ...o }).format(now);
  setText($('#gregDate'), date({ weekday: 'long', day: 'numeric', month: 'long' }));
  setText($('#gregYear'), ' ' + date({ year: 'numeric' }));
  setText($('#gregShort'), date({ weekday: 'short', day: 'numeric', month: 'short' }));
}

let ctx = null, minute = -1;
/** Beim nächsten Takt alles neu berechnen (Einstellungen geändert, App wieder sichtbar) */
export function resetToday() { minute = -1; }

export function renderToday(now) {
  const { S } = app, fresh = Math.floor(now / 60000) !== minute || (ctx?.next && now >= ctx.next.at);
  if (!S.location) {
    if (!fresh) return;
    minute = Math.floor(now / 60000);
    renderHeader(now);
    document.documentElement.classList.add('no-place');
    $('#onboard').hidden = $('#obLangs').hidden = false;
    $('#arc').toggleAttribute('hidden', true);
    setText($('#nextLabel'), tx('Willkommen'));
    setText($('#nextName'), tx('Wo betest du?'));
    setText($('#nextAr'), '');
    setText($('#nextAt'), tx('Wähle deinen Ort, dann berechnet Athan die Gebetszeiten.'));
    for (const id of ['#countdownRow', '#dayChip', '#ramadanBar', '#lanterns', '#timesPanel']) $(id).hidden = true;
    paintSky(now, null);
    renderPrompts();
    return;
  }
  if (fresh) {
    minute = Math.floor(now / 60000);
    ctx = dayContext(now);
    document.documentElement.classList.remove('no-place');
    $('#onboard').hidden = $('#obLangs').hidden = true; $('#timesPanel').hidden = false;
    $('#arc').toggleAttribute('hidden', false);
    renderHeader(now); renderArc(now, ctx); renderList(now, ctx); paintSky(now, ctx); renderSeason(now, ctx); renderPrompts();
    const n = ctx.next;
    $('#countdownRow').hidden = !n;
    if (n) {
      const L = INFO[n.prayer], ram = hijriParts(n.at, tz(), hijriAdj()).m === 9, tomorrow = n.date.d !== ctx.date.d;
      const label = tx(n.prayer === 'sunrise' ? 'Die Fajr-Zeit endet mit'
        : ram && n.prayer === 'maghrib' ? 'Iftar mit' : ram && n.prayer === 'fajr' ? 'Suhoor endet mit' : 'Nächstes Gebet');
      setText($('#nextLabel'), tomorrow ? tx('{label}, morgen', { label }) : label);
      setText($('#nextName'), L.name);
      setText($('#nextAr'), L.ar);
      setText($('#nextAt'), fmtTime(n.at));
    }
  }
  renderClock(now);
  if (ctx.next) {
    const left = ctx.next.at - now, name = INFO[ctx.next.prayer].name;
    setText($('#countdown'), left < 3600000 ? hms(left).slice(2) : hms(left)); // unter einer Stunde: 16:58
    const title = tx('{name} in {time}', { name, time: hms(left).slice(0, -3) });
    // Windows sucht das Fenster an „Athan – …“ wieder (platform_windows.go)
    document.title = plat.isDesktop ? `Athan – ${title}` : `${title} – Athan`;
  }
}

// ---------------- Ramadan, Eid und besondere Tage ----------------
// Logo überall tauschen: Laterne im Ramadan, sonst Achtstern (App, Fenster- und Tab-Symbol)
function setBrand(ramadan) {
  const icon = ramadan ? 'icons/icon-ramadan.svg' : 'icons/icon.svg', png = ramadan ? 'icons/icon-ramadan-192.png' : 'icons/icon-192.png';
  for (const img of document.querySelectorAll('.brand-logo')) if (img.getAttribute('src') !== icon) img.setAttribute('src', icon);
  for (const [sel, href] of [['link[rel="icon"][type="image/svg+xml"]', icon], ['link[rel="icon"][type="image/png"]', png]]) {
    const l = document.querySelector(sel);
    if (l && l.getAttribute('href') !== href) l.setAttribute('href', href);
  }
}
// Handy: ganze Girlande schmal über die Breite (eigener Streifen oben), Computer: großzügiger Ausschnitt
const phoneMQ = matchMedia('(max-width: 899px)');
const fitGarland = () => $('#garland')?.setAttribute('preserveAspectRatio', phoneMQ.matches ? 'xMidYMin meet' : 'xMidYMin slice');
phoneMQ.addEventListener?.('change', fitGarland);

function renderSeason(now, c) {
  const sp = specialDay(now, tz(), hijriAdj()), root = document.documentElement.classList;
  $('#dayChip').hidden = !sp;
  $('#dayChip').classList.toggle('eid', sp?.kind === 'eid');
  if (sp) { setText($('#dayChipText'), sp.day >= 21 && phoneMQ.matches ? tx('Tag {n}, letzte zehn Nächte', { n: sp.day }) : tx(sp.text, { n: sp.n })); setText($('#dayChipAr'), sp.day >= 21 && phoneMQ.matches ? '' : sp.ar); }
  const ramadan = sp?.kind === 'ramadan', deco = ramadan || sp?.kind === 'eid';
  root.toggle('ramadan', ramadan);
  root.toggle('eid', sp?.kind === 'eid');
  root.toggle('deco', deco);
  $('#garland').toggleAttribute('hidden', !deco); // SVG kennt .hidden nicht
  fitGarland();
  setBrand(ramadan);
  $('#ramadanBar').hidden = !ramadan;
  $('#lanterns').hidden = !deco;
  if (ramadan) {
    const today = now < c.t.fajr;
    setText($('#suhoorL'), tx(today ? 'Suhoor bis' : 'Suhoor morgen bis'));
    setText($('#suhoorT'), fmtTime(today ? c.t.fajr : c.tomo.fajr));
    setText($('#iftarT'), fmtTime(c.t.maghrib));
  }
}

// ---------------- Hinweise ----------------
let installEvent = null; // Android/Chrome: „App installieren“ anbieten
const hinted = (k) => { try { return !!localStorage.getItem(k); } catch { return false; } };
const setHint = (k) => { try { localStorage.setItem(k, '1'); } catch { /* privat */ } };
export function renderPrompts() {
  const has = !plat.isDesktop && !!app.S.location;
  const ios = has && plat.isIOS && !plat.isStandalone;
  $('#iosPrompt').hidden = !ios || hinted('athan.iosHint');
  $('#installPrompt').hidden = !has || !installEvent || hinted('athan.installHint');
  $('#enablePrompt').hidden = !has || ios || !plat.notifSupported() || plat.notifPermission() !== 'default';
}

export function bindToday({ onEnable }) {
  $('#enableBtn').onclick = onEnable;
  $('#iosDismiss').onclick = () => { setHint('athan.iosHint'); renderPrompts(); };
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvent = e; renderPrompts(); });
  window.addEventListener('appinstalled', () => { installEvent = null; renderPrompts(); });
  $('#installBtn').onclick = async () => {
    const e = installEvent; installEvent = null;
    try { await e.prompt(); await e.userChoice; } catch { /* abgebrochen */ }
    renderPrompts();
  };
  $('#installDismiss').onclick = () => { setHint('athan.installHint'); renderPrompts(); };

  // Tippen auf ein Fenster: Athan, Hinweis oder Aus
  const dlg = $('#modeSheet');
  bindSheet(dlg);
  $('#times').addEventListener('click', (e) => {
    const b = e.target.closest('.t-mode'); if (!b) return;
    const k = b.dataset.prayer;
    $('#modeTitle').textContent = INFO[k].name;
    const soon = ctx?.next?.prayer === k ? ctx.next : null; // nach Isha gehört das Fajr-Fenster schon zu morgen
    $('#modeSub').textContent = !ctx ? INFO[k].about : tx(soon && soon.date.d !== ctx.date.d ? '{about}, morgen um {time}' : '{about}, heute um {time}', { about: INFO[k].about, time: fmtTime(soon ? soon.at : ctx.t[k]) });
    $('#modeList').innerHTML = Object.entries(MODES).filter(([m]) => k !== 'sunrise' || m !== 'athan').map(([m, M]) => `
      <button class="choice" type="button" data-mode="${m}" aria-pressed="${app.S.modes[k] === m}">
        <svg class="c-ic"><use href="#${M.icon}"/></svg><span><b>${M.name}</b><small>${M.text}</small></span><svg class="c-check"><use href="#i-check"/></svg>
      </button>`).join('');
    $('#modeList').onclick = (ev) => {
      const c = ev.target.closest('[data-mode]'); if (!c) return;
      closeSheet(dlg);
      commit({ modes: { ...app.S.modes, [k]: c.dataset.mode } });
      toast(`${INFO[k].name}: ${MODES[c.dataset.mode].name}`);
    };
    openSheet(dlg);
  });
}
