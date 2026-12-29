// Screenshots der echten Windows-App (Oberfläche im Edge-Fenster) für die Sichtprüfung.
// Sie liegen als Dateien im Artefakt des Laufs (bilder/); auf Zweigen stehen sie auch als Base64 im zugeklappten Log (SHOT-BEGIN/SHOT-END).
import { chromium } from 'playwright-core';
import { mkdirSync, writeFileSync } from 'node:fs';

const base = process.argv[2];
async function shot(pg, name, note = '') {
  const buf = await pg.screenshot({ type: 'jpeg', quality: 72 }), b64 = buf.toString('base64');
  mkdirSync('bilder', { recursive: true });
  writeFileSync(`bilder/${name}.jpg`, buf);
  console.log(`BILD ${name}.jpg ${note}`);
  if (process.env.GITHUB_REF === 'refs/heads/main') return;
  console.log(`::group::Bild ${name}`);
  console.log(`SHOT-BEGIN ${name}`);
  for (let i = 0; i < b64.length; i += 4000) console.log('SHOT ' + b64.slice(i, i + 4000));
  console.log(`SHOT-END ${name}`);
  console.log('::endgroup::');
}
const shots = [
  ['heute-nacht', 1180, 820, 'heute', '2026-11-27T22:30:00Z'],
  ['heute-ramadan', 1180, 820, 'heute', '2027-02-20T15:10:00Z'],
  ['beten', 1180, 820, 'beten', '2026-11-27T12:00:00Z'],
  ['einstellungen', 1180, 820, 'einstellungen', '2026-11-27T12:00:00Z'],
  ['monat', 1180, 820, 'monat', '2026-11-18T12:00:00Z'],
  ['heute-gross', 1920, 1040, 'heute', '2026-11-27T14:20:00Z'],
];
const browser = await chromium.launch({ channel: 'msedge' });
for (const [name, w, h, hash, time] of shots) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, timezoneId: 'Europe/Berlin' });
  const pg = await ctx.newPage();
  await pg.clock.setFixedTime(new Date(time));
  await pg.goto(`${base}/#${hash}`);
  await pg.waitForTimeout(2000);
  const fonts = await pg.evaluate(() => [...document.fonts].length + ' Webfonts; Arabisch: ' + getComputedStyle(document.querySelector('.w-ar') || document.body).fontFamily);
  await shot(pg, name, fonts);
  await ctx.close();
}
// Ein ganzes Gebet mit der echten Rezitation: laden, zusammensetzen, abspielen, an die Fatiha springen
try {
  const pg = await (await browser.newContext({ viewport: { width: 1180, height: 820 }, timezoneId: 'Europe/Berlin' })).newPage();
  await pg.goto(`${base}/#beten`);
  await pg.click('#prayStart', { timeout: 20000 });
  for (let i = 0; i < 90; i++) { // (kein waitForFunction: diese Playwright-Version bräuchte dafür eval, das die App verbietet)
    if (await pg.evaluate(() => document.querySelector('#prayer').dataset.state === 'run' || !document.querySelector('#prayError').hidden)) break;
    await pg.waitForTimeout(1000);
  }
  await pg.waitForTimeout(2500);
  const r = await pg.evaluate(async () => {
    const { inspect } = await import('/js/gebet.js'), { player } = await import('/js/athan.js'), t = inspect();
    if (!t) return { error: document.querySelector('#prayError').textContent };
    const i = t.cues.findIndex((c) => t.steps[c.step].items[c.item].verse === '001002'), from = player.time;
    inspect(i);
    return { schritte: t.steps.length, teile: t.cues.length, minuten: +(t.seconds / 60).toFixed(1), lief: +from.toFixed(1), fatiha: t.cues.slice(i - 1, i + 6).map((c) => +(c.end - c.t).toFixed(1)) };
  });
  await pg.waitForTimeout(1500);
  console.log(`GEBET ${JSON.stringify(r)} ${await pg.textContent('#prStep')} | ${await pg.textContent('#prTr')}`);
  await shot(pg, 'gebet');
} catch (e) { console.log(`GEBET nicht geprüft: ${e.message.split('\n')[0]}`); }
await browser.close();
