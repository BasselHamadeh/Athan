// Ansicht „Heute“: Sonnenbogen, nächstes Gebet, Zeiten – und das Himmelsbild dahinter
import { computeDay, upcomingEvents, zonedParts, addDays, sunAltitude, METHODS, PRAYERS } from './praytimes.js';
import { moonPosition, moonIllumination, moonLitPath, moonRotation } from './astro.js';
import { specialDay, hijriParts, moonPhaseName } from './hijri.js';
import { skyAt } from './palette.js';
import * as plat from './platform.js';
import { $, app, INFO, MODES, esc, setHTML, setText, tz, fmtTime, hijri, hijriAdj, isRamadanDay, hms, commit, toast, openSheet, closeSheet, bindSheet } from './state.js';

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

function arcPos(e, ctx) {
  const { t, yest, tomo } = ctx;
  const rise = t.sunrise, set = t.sunset;
  if (isFinite(rise) && isFinite(set) && e >= rise && e <= set) {
    const f = (e - rise) / (set - rise);
    return { x: 180 - 140 * Math.cos(Math.PI * f), y: 120 - 98 * Math.sin(Math.PI * f), day: true };
  }
  let start, end;
  if (isFinite(set) && e > set) { start = set; end = tomo.sunrise; } else { start = yest.sunset; end = rise; }
  const g = isFinite(start) && isFinite(end) ? Math.min(1, Math.max(0, (e - start) / (end - start))) : 0.5;
  return { x: 180 + 140 * Math.cos(Math.PI * g), y: 120 + 36 * Math.sin(Math.PI * g), day: false };
}

function renderArc(now, ctx) {
  const nextKey = ctx.next && ctx.next.date.d === ctx.date.d ? ctx.next.prayer : null;
  const placed = [], labelled = new Set();
  const order = PRAYERS.filter((k) => isFinite(ctx.t[k]));
  for (const k of [...order].sort((a, b) => (b === nextKey) - (a === nextKey))) {
    const p = arcPos(ctx.t[k], ctx);
    if (placed.every((q) => Math.abs(q - p.x) > 34)) { labelled.add(k); placed.push(p.x); }
  }
  let html = '';
  for (const k of order) {
    const p = arcPos(ctx.t[k], ctx);
    const cls = k === nextKey ? 'next' : ctx.t[k] <= now ? 'passed' : '';
    html += `<circle class="mark ${cls}" cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${k === nextKey ? 6 : 4.4}"/>`;
    if (labelled.has(k)) {
      // nahe am Horizont-Ende: Beschriftung nach innen, sonst läge sie auf der Sonnenbahn
      const edge = p.day && p.y > 92 && (p.x > 288 || p.x < 72);
      const lx = edge ? (p.x > 180 ? p.x - 10 : p.x + 10) : p.x, anchor = edge ? (p.x > 180 ? 'end' : 'start') : 'middle';
      const ly = edge ? p.y - 15 : p.day ? p.y - 21 : p.y + 18, ty = edge ? p.y - 4 : p.day ? p.y - 10 : p.y + 29;
      html += `<text class="mark-label ${cls}" x="${lx.toFixed(1)}" y="${ly.toFixed(1)}" text-anchor="${anchor}">${esc(INFO[k].name)}</text>`;
      html += `<text class="mark-time ${cls}" x="${lx.toFixed(1)}" y="${ty.toFixed(1)}" text-anchor="${anchor}">${esc(fmtTime(ctx.t[k]))}</text>`;
    }
  }
  setHTML($('#arcMarks'), html);
  const o = arcPos(now, ctx);
  $('#orb').innerHTML = o.day
    ? `<circle cx="${o.x}" cy="${o.y}" r="22" fill="url(#sunGlow)"/><circle cx="${o.x}" cy="${o.y}" r="6.5" fill="#FFE3A0"/>`
    : `<circle cx="${o.x.toFixed(1)}" cy="${o.y.toFixed(1)}" r="4" class="sun-below"><title>Sonne unter dem Horizont</title></circle>`;
  renderMoon(now, o.day);
  const done = $('#dayDone');
  if (isFinite(ctx.t.sunrise) && now > ctx.t.sunrise) {
    const p = now >= ctx.t.sunset ? { x: 320, y: 120 } : o;
    done.setAttribute('d', `M40 120 A140 98 0 0 1 ${p.x.toFixed(2)} ${p.y.toFixed(2)}`);
  } else done.setAttribute('d', '');
  // Sonnenaufgang am linken Ende – nur, wenn Shuruq dort nicht ohnehin beschriftet ist
  setText($('#hzRise'), labelled.has('sunrise') ? '' : fmtTime(ctx.t.sunrise));
}

// Uhrzeit am Ort, groß im Bogen (Sekunden klein)
let clockFmt = null, clockKey = '';
function renderClock(now) {
  const key = `${tz()}|${app.S.clock}`;
  if (key !== clockKey) { clockKey = key; clockFmt = new Intl.DateTimeFormat('de-DE', { timeZone: tz(), hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: app.S.clock === '12' ? 'h12' : 'h23' }); }
  const p = Object.fromEntries(clockFmt.formatToParts(now).map((x) => [x.type, x.value]));
  $('#arcClock').innerHTML = `${p.hour}:${p.minute}<tspan class="sec" dx="2">${p.second}</tspan>`;
}

// Mond am Himmel: Position nach Azimut/Höhe am Ort, Phase und Lage der hellen Seite echt berechnet
function renderMoon(now, isDay) {
  const g = $('#moonG');
  const { lat, lon } = app.S.location;
  const pos = moonPosition(now, lat, lon);
  if (pos.altitude < -2) { g.innerHTML = ''; return; }
  const ill = moonIllumination(now);
  const az = (pos.azimuth * Math.PI) / 180, alt = (Math.max(0, pos.altitude) * Math.PI) / 180;
  const x = 180 + 140 * Math.sin(az), y = 118 - 96 * Math.sin(alt);
  const r = 9, rot = moonRotation(now, lat, lon);
  g.style.opacity = isDay ? '0.55' : '1';
  g.innerHTML = `<title>Mond: ${moonPhaseName(ill.phase)}, ${Math.round(ill.fraction * 100)} % beleuchtet</title>
    <circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${(16 + 14 * ill.fraction).toFixed(1)}" fill="url(#moonHalo)" opacity="${(0.35 + 0.65 * ill.fraction).toFixed(2)}"/>
    <g transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${rot.toFixed(1)})">
      ${isDay ? '' : `<circle r="${r}" class="moon-dark"/>`}
      <path d="${moonLitPath(ill.fraction, r)}" class="moon-lit"/>
    </g>`;
}

// ---------------- Liste ----------------
function renderList(now, ctx) {
  const { t, next, current, date } = ctx;
  setHTML($('#times'), PRAYERS.map((k) => {
    const L = INFO[k], mode = app.S.modes[k], M = MODES[mode];
    const cls = [t[k] <= now && 'passed', current === k && 'current', next?.prayer === k && next.date.d === date.d && 'next'].filter(Boolean).join(' ');
    return `<li class="time-row ${cls}">
      <div class="t-names"><span class="t-name">${L.name}</span><span class="t-ar" lang="ar">${L.ar}</span><span class="t-de">${L.de}</span></div>
      <span class="t-time">${fmtTime(t[k])}</span>
      <button class="t-mode" type="button" data-prayer="${k}" data-mode="${mode}" aria-haspopup="dialog" aria-label="${L.name}: ${M.name}. Ändern" title="${M.name}"><svg><use href="#${M.icon}"/></svg></button>
    </li>`;
  }).join(''));
  const ill = moonIllumination(now);
  setHTML($('#extras'), [['Imsak', fmtTime(t.imsak), 'Beginn der Enthaltung vor Fajr'], ['Mitternacht', fmtTime(t.midnight), 'Mitte der islamischen Nacht'], ['Qiyam', fmtTime(t.lastThird), 'Qiyam al-Layl: Beginn des letzten Drittels der Nacht'], ['Mond', `${Math.round(ill.fraction * 100)} %`, moonPhaseName(ill.phase)]]
    .map(([n, v, title]) => `<div title="${esc(title)}"><dt>${esc(n)}</dt><dd>${esc(v)}</dd></div>`).join(''));
  const m = METHODS[app.S.calc.method] || METHODS.MWL;
  setText($('#methodNote'), `${m.name}, Asr ${app.S.calc.asr === 'hanafi' ? 'Hanafi' : 'Standard'}`);
}

function renderHeader(now) {
  setText($('#placeName'), app.S.location ? app.S.location.name : 'Ort wählen');
  // lang (Computer) und kurz (Handy: neben dem Ort, ohne eigene Zeile)
  setText($('#hijriLong'), hijri(now, { day: 'numeric', month: 'long', year: 'numeric' }, 'ar'));
  setText($('#hijriShort'), hijri(now, { day: 'numeric', month: 'long' }, 'ar'));
  $('#hijriAr').title = hijri(now, { day: 'numeric', month: 'long', year: 'numeric' });
  const de = (o) => new Intl.DateTimeFormat('de-DE', { timeZone: tz(), ...o }).format(now);
  setText($('#gregDate'), de({ weekday: 'long', day: 'numeric', month: 'long' }));
  setText($('#gregYear'), ' ' + de({ year: 'numeric' }));
  setText($('#gregShort'), de({ weekday: 'short', day: 'numeric', month: 'short' }));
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
    $('#onboard').hidden = false;
    $('#arc').toggleAttribute('hidden', true);
    setText($('#nextLabel'), 'Willkommen');
    setText($('#nextName'), 'Wo betest du?');
    setText($('#nextAr'), '');
    setText($('#nextAt'), 'Wähle deinen Ort, dann berechnet Athan die Gebetszeiten.');
    for (const id of ['#countdownRow', '#dayChip', '#ramadanBar', '#lanterns', '#timesPanel']) $(id).hidden = true;
    paintSky(now, null);
    renderPrompts();
    return;
  }
  if (fresh) {
    minute = Math.floor(now / 60000);
    ctx = dayContext(now);
    document.documentElement.classList.remove('no-place');
    $('#onboard').hidden = true; $('#timesPanel').hidden = false;
    $('#arc').toggleAttribute('hidden', false);
    renderHeader(now); renderArc(now, ctx); renderList(now, ctx); paintSky(now, ctx); renderSeason(now, ctx); renderPrompts();
    const n = ctx.next;
    $('#countdownRow').hidden = !n;
    if (n) {
      const L = INFO[n.prayer], ram = hijriParts(n.at, tz(), hijriAdj()).m === 9, tomorrow = n.date.d !== ctx.date.d;
      setText($('#nextLabel'), (n.prayer === 'sunrise' ? 'Die Fajr-Zeit endet mit'
        : ram && n.prayer === 'maghrib' ? 'Iftar mit' : ram && n.prayer === 'fajr' ? 'Suhoor endet mit' : 'Nächstes Gebet') + (tomorrow ? ', morgen' : ''));
      setText($('#nextName'), L.name);
      setText($('#nextAr'), L.ar);
      setText($('#nextAt'), fmtTime(n.at));
    }
  }
  renderClock(now);
  if (ctx.next) {
    const left = ctx.next.at - now, name = INFO[ctx.next.prayer].name;
    setText($('#countdown'), left < 3600000 ? hms(left).slice(2) : hms(left)); // unter einer Stunde: 16:58
    const title = `${name} in ${hms(left).slice(0, -3)}`;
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
  if (sp) { setText($('#dayChipText'), sp.de); setText($('#dayChipAr'), sp.ar); }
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
    setText($('#suhoorL'), today ? 'Suhoor bis' : 'Suhoor morgen bis');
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

  // Tippen auf Glocke/Lautsprecher: Auswahl öffnen statt still weiterzuschalten
  const dlg = $('#modeSheet');
  bindSheet(dlg);
  $('#times').addEventListener('click', (e) => {
    const b = e.target.closest('.t-mode'); if (!b) return;
    const k = b.dataset.prayer;
    $('#modeTitle').textContent = INFO[k].name;
    $('#modeSub').textContent = ctx ? `${INFO[k].de}, heute um ${fmtTime(ctx.t[k])}` : INFO[k].de;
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
