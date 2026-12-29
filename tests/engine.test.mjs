import { computeDay, zonedParts, qiblaBearing, distanceToKaabaKm, upcomingEvents, hijriArithmetic } from '../web/js/praytimes.js';
const fmt = (e, tz) => isFinite(e) ? new Intl.DateTimeFormat('de-DE', { timeZone: tz, hour: '2-digit', minute: '2-digit' }).format(e) : '—';
function show(label, date, loc, calc) {
  const t = computeDay(date, loc, calc);
  console.log(label.padEnd(34), ['fajr','sunrise','dhuhr','asr','maghrib','isha','midnight'].map(k => k.slice(0,3)+' '+fmt(t[k], loc.tz)).join('  '));
}
show('Raleigh 2015-07-12 ISNA hanafi', {y:2015,m:7,d:12}, {lat:35.7750, lon:-78.6336, tz:'America/New_York'}, {method:'ISNA', asr:'hanafi'});
show('Mekka 2026-11-27 Umm al-Qura', {y:2026,m:11,d:27}, {lat:21.4225, lon:39.8262, tz:'Asia/Riyadh'}, {method:'Makkah'});
show('Kairo 2026-11-27 Egypt', {y:2026,m:11,d:27}, {lat:30.0444, lon:31.2357, tz:'Africa/Cairo'}, {method:'Egypt'});
show('Berlin 2026-11-27 MWL', {y:2026,m:11,d:27}, {lat:52.52, lon:13.405, tz:'Europe/Berlin'}, {method:'MWL'});
show('Berlin 2026-06-21 MWL angle', {y:2026,m:6,d:21}, {lat:52.52, lon:13.405, tz:'Europe/Berlin'}, {method:'MWL'});
show('Berlin 2026-06-21 MWL none', {y:2026,m:6,d:21}, {lat:52.52, lon:13.405, tz:'Europe/Berlin'}, {method:'MWL', highLat:'none'});
show('Istanbul 2026-11-27 Diyanet', {y:2026,m:11,d:27}, {lat:41.0082, lon:28.9784, tz:'Europe/Istanbul'}, {method:'Turkey'});
show('Auckland 2026-11-27 MWL', {y:2026,m:11,d:27}, {lat:-36.85, lon:174.76, tz:'Pacific/Auckland'}, {method:'MWL'});
show('Tromsø 2026-06-21 MWL angle', {y:2026,m:6,d:21}, {lat:69.65, lon:18.96, tz:'Europe/Oslo'}, {method:'MWL'});
console.log('Qibla Berlin', qiblaBearing(52.52, 13.405).toFixed(2), 'km', distanceToKaabaKm(52.52,13.405).toFixed(0));
console.log('Qibla New York', qiblaBearing(40.7128, -74.006).toFixed(2));
console.log('Hijri 2026-11-27', hijriArithmetic(2026,11,27), ' Intl:', new Intl.DateTimeFormat('de-u-ca-islamic-umalqura',{day:'numeric',month:'long',year:'numeric'}).format(new Date(Date.UTC(2026,10,27,12))));
console.log('Hijri 2026-02-20 (Ramadan?)', hijriArithmetic(2026,2,20));
const ev = upcomingEvents({lat:52.52, lon:13.405, tz:'Europe/Berlin'}, {method:'MWL'}, Date.UTC(2026,10,27,13,44));
console.log('next', ev.slice(0,3).map(e => e.prayer + ' ' + fmt(e.at,'Europe/Berlin')));
show('Mekka 2026-12-01 Umm al-Qura', {y:2026,m:12,d:1}, {lat:21.4225, lon:39.8262, tz:'Asia/Riyadh'}, {method:'Makkah'});
show('Mekka 2026-11-09 Umm al-Qura', {y:2026,m:11,d:9}, {lat:21.4225, lon:39.8262, tz:'Asia/Riyadh'}, {method:'Makkah'});

// Sonnenstand (Qibla ohne Kompass): Höhe wie in der Gebetszeiten-Rechnung, mittags genau im Süden, Uhrzeiten nachgerechnet
{
  const { sunPosition, sunGuide } = await import('../web/js/sonne.js'), { sunAltitude } = await import('../web/js/praytimes.js');
  const places = [[49.2354, 6.9965], [21.4225, 39.8262], [-33.87, 151.21], [64.1, -21.9], [1.35, 103.8]];
  let off = 0, noon = 0;
  for (const [lat, lon] of places) for (let i = 0; i < 400; i++) { const ms = Date.UTC(2026, 0, 1) + i * 23.7 * 3600000; off = Math.max(off, Math.abs(sunPosition(ms, lat, lon).altitude - sunAltitude(ms, lat, lon))); }
  for (const m of [1, 4, 7, 10, 12]) noon = Math.max(noon, Math.abs(sunPosition(computeDay({ y: 2026, m, d: 15 }, { lat: 49.2354, lon: 6.9965, tz: 'Europe/Berlin' }, { method: 'MWL' }).dhuhr, 49.2354, 6.9965).azimuth - 180));
  let ok = off < 0.25 && noon < 0.6, n = 0;
  for (const [lat, lon] of places) for (let d = 0; d < 360; d += 24) {
    const now = Date.UTC(2026, 0, 1, 18) + d * 86400000, b = qiblaBearing(lat, lon), g = sunGuide(now, lat, lon, b);
    if (!g) continue;
    n++;
    const s = sunPosition(g.at, lat, lon), diff = Math.abs(((s.azimuth - b - g.turn + 900) % 360) - 180);
    if (diff > (s.altitude > 80 ? 20 : 2.5) || s.altitude < 3 || g.at < now) { ok = false; console.log('  falsch', lat, d, g, s, b); }
  }
  console.log(`Sonnenstand: Höhe ±${off.toFixed(2)}°, mittags ±${noon.toFixed(2)}° von Süden, ${n} Qibla-Zeiten geprüft: ${ok ? 'OK' : 'FEHLER'}`);
  if (!ok) process.exit(1);
}

// Missweisung für den Kompass: amtliche Prüfwerte des WMM2025 (NOAA) und das volle Modell (Grad 12) an bekannten Orten
{
  const { declination } = await import('../web/js/magnet.js'), at = (year) => Date.UTC(2025, 0, 1) + (year - 2025) * 31557600000;
  const list = [[80, 0, 2025, 1.28], [0, 120, 2025, -0.16], [-80, 240, 2025, 68.78], [80, 0, 2027.5, 2.59], [0, 120, 2027.5, -0.24], [-80, 240, 2027.5, 68.49],
    [49.2354, 6.9965, 2026.99, 3.36], [52.52, 13.4, 2026.99, 5.21], [51.5, -0.12, 2026.99, 1.25], [40.71, -74, 2026.99, -12.46], [34.05, -118.24, 2026.99, 11.32], [33.51, 36.29, 2026.99, 5.19],
    [41.01, 28.98, 2026.99, 6.09], [24.71, 46.67, 2026.99, 3.09], [-6.2, 106.8, 2026.99, 0.65], [-33.87, 151.21, 2026.99, 12.83], [64.15, -21.94, 2026.99, -10.99], [-36.85, 174.76, 2026.99, 20.35]];
  const worst = list.map(([lat, lon, year, want]) => [Math.abs(declination(lat, lon, at(year)) - want), lat, lon]).sort((a, b) => b[0] - a[0])[0];
  let broken = 0;
  for (let lat = -90; lat <= 90; lat += 10) for (let lon = -180; lon <= 180; lon += 20) if (!isFinite(declination(lat, lon, at(2040)))) broken++;
  console.log(`Missweisung: ${list.length} Orte, höchstens ${worst[0].toFixed(2)}° daneben: ${worst[0] < 0.5 && !broken ? 'OK' : 'FEHLER'}`);
  if (worst[0] >= 0.5 || broken) process.exit(1);
}
