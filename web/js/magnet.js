// Missweisung: Ein Handy-Kompass zeigt zum magnetischen Norden. Wie weit der vom echten Norden abweicht, sagt das World
// Magnetic Model 2025 von NOAA und British Geological Survey (gemeinfrei). Hier bis Grad 8 und auf ganze Nanotesla gerundet:
// höchstens 1° daneben und damit genauer als jeder Handy-Kompass.
const FIELD = [ // je n = 1 … 8 und m = 0 … n: g und h
  -29352, 0, -1411, 4545,
  -2557, 0, 2951, -3134, 1649, -815,
  1361, 0, -2404, -57, 1244, 238, 454, -550,
  895, 0, 800, 279, 56, -134, -281, 212, 12, -376,
  -233, 0, 369, 45, 187, 220, -139, -123, -142, 43, 21, 106,
  64, 0, 64, -18, 77, 17, -116, 49, -41, -60, 15, 11, -61, 73,
  80, 0, -77, -49, -9, -14, 59, -1, 16, 23, 2, -7, -11, -25, 14, -2,
  23, 0, 11, 7, -18, -13, 2, 11, -22, -10, 17, 13, 15, 1, -17, -5, 1, 4,
];
const DRIFT = [12, 0, 10, -22, -12, 0, -5, -28, -8, -12, -1, 0, -4, 4, 0, 0, -16, -4, -2, 0, -2, -1, -6, 4, 6, 2, -7, -4]; // Änderung pro Jahr bis Grad 4
const rad = Math.PI / 180;

/** Grad, um die magnetisch Nord östlich (+) oder westlich (−) von echt Nord liegt. */
export function declination(lat, lon, ms) {
  const years = Math.min(10, Math.max(0, (ms - Date.UTC(2025, 0, 1)) / 31557600000)); // später ändert sich das Modell selbst
  const phi = Math.atan(0.99330562 * Math.tan(lat * rad)), s = Math.sin(phi), c = Math.max(1e-6, Math.cos(phi)), lam = lon * rad;
  // Legendre-Funktionen (nach Schmidt normiert) und ihre Ableitung nach der Breite; nur die zwei vorigen Grade werden gebraucht
  let old = [], last = [[1, 0]], i = 0, north = 0, east = 0;
  for (let n = 1; n <= 8; n++) {
    const now = [];
    for (let m = 0; m <= n; m++, i += 2) {
      if (m === n) {
        const k = n === 1 ? 1 : Math.sqrt((2 * n - 1) / (2 * n)), [p, d] = last[n - 1];
        now.push([k * c * p, k * (c * d - s * p)]);
      } else {
        const q = Math.sqrt(n * n - m * m), a = (2 * n - 1) / q, b = Math.sqrt((n - 1) ** 2 - m * m || 0) / q, [p, d] = last[m] || [0, 0], [p2, d2] = old[m] || [0, 0];
        now.push([a * s * p - b * p2, a * (s * d + c * p) - b * d2]);
      }
      const g = FIELD[i] + years * (DRIFT[i] || 0), h = FIELD[i + 1] + years * (DRIFT[i + 1] || 0), C = Math.cos(m * lam), S = Math.sin(m * lam);
      north -= (g * C + h * S) * now[m][1];
      east += (m * (g * S - h * C) * now[m][0]) / c;
    }
    old = last; last = now;
  }
  return Math.atan2(east, north) / rad;
}
