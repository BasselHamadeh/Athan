// Sucht weitere Athan-Aufnahmen bei islamweb: prüft IDs und liest Titel/Interpret aus den ID3-Tags.
const ranges = [[1001, 1060], [4001, 4060]];
const dec = (b, enc) => (enc === 1 || enc === 2 ? new TextDecoder('utf-16').decode(b) : new TextDecoder(enc === 3 ? 'utf-8' : 'latin1').decode(b)).replace(/\0/g, '').trim();
function id3(buf) {
  if (buf.length < 10 || buf.toString('latin1', 0, 3) !== 'ID3') return {};
  const v = buf[3], size = ((buf[6] & 127) << 21) | ((buf[7] & 127) << 14) | ((buf[8] & 127) << 7) | (buf[9] & 127);
  const out = {}; let p = 10;
  while (p + 10 < Math.min(buf.length, size + 10)) {
    const fid = buf.toString('latin1', p, p + 4); if (!/^[A-Z0-9]{4}$/.test(fid)) break;
    const fs = v === 4 ? ((buf[p + 4] & 127) << 21) | ((buf[p + 5] & 127) << 14) | ((buf[p + 6] & 127) << 7) | (buf[p + 7] & 127) : buf.readUInt32BE(p + 4);
    if (['TIT2', 'TPE1', 'TALB', 'COMM'].includes(fid)) out[fid] = dec(buf.subarray(p + 11, p + 10 + fs), buf[p + 10]);
    p += 10 + fs;
  }
  return out;
}
for (const [a, b] of ranges) for (let i = a; i <= b; i++) {
  const url = `https://dl2.islamweb.net/Audio3/Adan/${i}.mp3`;
  try {
    const r = await fetch(url, { headers: { Range: 'bytes=0-16383', 'User-Agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(20000) });
    if (!r.ok) continue;
    const total = (r.headers.get('content-range') || '').split('/')[1];
    const t = id3(Buffer.from(await r.arrayBuffer()));
    console.log(`ADAN ${i} ${Math.round(total / 1024)}KB | ${t.TIT2 || ''} | ${t.TPE1 || ''} | ${t.TALB || ''}`);
  } catch { /* weiter */ }
}
