// Stand der Sonne und daraus die Qibla ohne Kompass. Näherungsformeln des US Naval Observatory (Genauigkeit etwa 0,01°).

const rad = Math.PI / 180, sin = (x) => Math.sin(x * rad), cos = (x) => Math.cos(x * rad);

/** Azimut (Grad, 0 = Norden, im Uhrzeigersinn) und Höhe (Grad) der Sonne. */
export function sunPosition(ms, lat, lon) {
  const d = ms / 86400000 - 10957.5; // Tage seit 1.1.2000, 12 Uhr
  const g = 357.529 + 0.98560028 * d, L = 280.459 + 0.98564736 * d + 1.915 * sin(g) + 0.02 * sin(2 * g), e = 23.439 - 0.00000036 * d;
  const ra = Math.atan2(cos(e) * sin(L), cos(L)) / rad, dec = Math.asin(sin(e) * sin(L)) / rad;
  const H = 280.46061837 + 360.98564736629 * d + lon - ra; // Stundenwinkel
  return {
    azimuth: (Math.atan2(-cos(dec) * sin(H), sin(dec) * cos(lat) - cos(dec) * sin(lat) * cos(H)) / rad + 360) % 360,
    altitude: Math.asin(sin(lat) * sin(dec) + cos(lat) * cos(dec) * cos(H)) / rad,
  };
}

/**
 * Wann steht die Sonne in den nächsten 24 Stunden genau in Richtung bearing (turn 0), dahinter (180), rechts (90) oder
 * links (-90) davon? Vorne oder hinten hat Vorrang. null = gar nicht (Polarnacht).
 */
export function sunGuide(now, lat, lon, bearing) {
  for (const turn of [0, 180, 90, -90]) {
    const off = (ms) => ((sunPosition(ms, lat, lon).azimuth - bearing - turn + 900) % 360) - 180;
    for (let t = now, a = off(now); t < now + 86400000; t += 60000) {
      const b = off(t + 60000);
      if (a <= 0 !== b <= 0 && Math.abs(a - b) < 90 && sunPosition(t, lat, lon).altitude > 4) return { at: t + 30000, turn };
      a = b;
    }
  }
  return null;
}
