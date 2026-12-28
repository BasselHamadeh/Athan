// Ablauf des Pflichtgebets: aus Gebet und gewählten Suren wird die genaue Folge aller Schritte – ohne Ton und Anzeige,
// damit sich jede Reihenfolge und Anzahl prüfen lässt (tests/gebet.test.mjs).
// Grundlage ist die überlieferte Form, in der die Rechtsschulen übereinstimmen; Wortlaut wie in „Hisn al-Muslim“.

/** Anzahl der Rakʿa */
export const PRAYER = { fajr: { rakat: 2 }, dhuhr: { rakat: 4 }, asr: { rakat: 4 }, maghrib: { rakat: 3 }, isha: { rakat: 4 } };
export const PRAYERS5 = Object.keys(PRAYER);

// Worte im Gebet als eine Datei, darin die Bausteine: [Beginn, Länge] in Sekunden. Ändert sich die Datei, muss v steigen –
// sonst träfe eine auf dem Handy gespeicherte ältere Fassung auf neue Stellen.
export const WORDS = 'audio/gebet.mp3?v=2';
export const CLIPS = {
  takbir: [0.3, 1.6], ruku: [2.25, 2.5], tasmi: [5.1, 2.42], tahmid1: [7.87, 2.42], tahmid2: [10.64, 4.08], sujud: [15.07, 2.58],
  ghfir: [18, 1.66], tah1: [20.01, 1.8], tah2: [22.16, 2.54], tah3: [25.05, 4.42], tah4: [29.82, 4.46], tah5: [34.63, 3.22],
  tah6: [38.2, 3.94], sal1: [42.49, 4.2], sal2: [47.04, 5.06], sal3: [52.45, 2.22], sal4: [55.02, 4.48], sal5: [59.85, 4.84],
  sal6: [65.04, 2.16], dua1: [67.55, 3.38], dua2: [71.28, 2.18], dua3: [73.81, 2.72], dua4: [76.88, 3.2], salam: [80.43, 2.94],
};

// Worte im Gebet: Baustein in audio/gebet.mp3, arabisch, Umschrift, Bedeutung
const w = (clip, ar, tr, de) => ({ clip, ar, tr, de });
export const SAY = {
  takbir: w('takbir', 'اللَّهُ أَكْبَرُ', 'Allahu akbar', 'Allah ist am größten'),
  amin: w(null, 'آمِينَ', 'Amin', 'Erhöre uns.'),
  ruku: w('ruku', 'سُبْحَانَ رَبِّيَ الْعَظِيمِ', 'Subhana rabbiya l-’azim', 'Gepriesen sei mein Herr, der Gewaltige.'),
  tasmi: w('tasmi', 'سَمِعَ اللَّهُ لِمَنْ حَمِدَهُ', 'Sami’a llahu liman hamidah', 'Allah hört den, der Ihn lobt.'),
  tahmid: [
    w('tahmid1', 'رَبَّنَا وَلَكَ الْحَمْدُ', 'Rabbana wa laka l-hamd', 'Unser Herr, Dir gebührt alles Lob,'),
    w('tahmid2', 'حَمْدًا كَثِيرًا طَيِّبًا مُبَارَكًا فِيهِ', 'hamdan kathiran tayyiban mubarakan fih', 'viel, reines und gesegnetes Lob.'),
  ],
  sujud: w('sujud', 'سُبْحَانَ رَبِّيَ الْأَعْلَى', 'Subhana rabbiya l-a’la', 'Gepriesen sei mein Herr, der Höchste.'),
  ghfir: w('ghfir', 'رَبِّ اغْفِرْ لِي', 'Rabbi ghfir li', 'Mein Herr, vergib mir.'),
  tashahhud: [
    w('tah1', 'التَّحِيَّاتُ لِلَّهِ', 'At-tahiyyatu li-llah', 'Alle Ehrerbietung gebührt Allah,'),
    w('tah2', 'وَالصَّلَوَاتُ وَالطَّيِّبَاتُ', 'wa s-salawatu wa t-tayyibat', 'alle Gebete und alles Gute.'),
    w('tah3', 'السَّلَامُ عَلَيْكَ أَيُّهَا النَّبِيُّ وَرَحْمَةُ اللَّهِ وَبَرَكَاتُهُ', 'As-salamu ’alayka ayyuha n-nabiyyu wa rahmatu llahi wa barakatuh', 'Friede sei mit dir, o Prophet, und Allahs Barmherzigkeit und Sein Segen.'),
    w('tah4', 'السَّلَامُ عَلَيْنَا وَعَلَى عِبَادِ اللَّهِ الصَّالِحِينَ', 'As-salamu ’alayna wa ’ala ’ibadi llahi s-salihin', 'Friede sei mit uns und mit Allahs rechtschaffenen Dienern.'),
    w('tah5', 'أَشْهَدُ أَنْ لَا إِلَهَ إِلَّا اللَّهُ', 'Ashhadu an la ilaha illa llah', 'Ich bezeuge: Es gibt keinen Gott außer Allah,'),
    w('tah6', 'وَأَشْهَدُ أَنَّ مُحَمَّدًا عَبْدُهُ وَرَسُولُهُ', 'wa ashhadu anna Muhammadan ’abduhu wa rasuluh', 'und ich bezeuge: Muhammad ist Sein Diener und Gesandter.'),
  ],
  salawat: [
    w('sal1', 'اللَّهُمَّ صَلِّ عَلَى مُحَمَّدٍ وَعَلَى آلِ مُحَمَّدٍ', 'Allahumma salli ’ala Muhammadin wa ’ala ali Muhammad', 'O Allah, segne Muhammad und die Familie Muhammads,'),
    w('sal2', 'كَمَا صَلَّيْتَ عَلَى إِبْرَاهِيمَ وَعَلَى آلِ إِبْرَاهِيمَ', 'kama sallayta ’ala Ibrahima wa ’ala ali Ibrahim', 'wie Du Ibrahim und die Familie Ibrahims gesegnet hast.'),
    w('sal3', 'إِنَّكَ حَمِيدٌ مَجِيدٌ', 'innaka hamidun majid', 'Du bist der Gelobte, der Ruhmreiche.'),
    w('sal4', 'اللَّهُمَّ بَارِكْ عَلَى مُحَمَّدٍ وَعَلَى آلِ مُحَمَّدٍ', 'Allahumma barik ’ala Muhammadin wa ’ala ali Muhammad', 'O Allah, schenke Muhammad und der Familie Muhammads Deine Gnade,'),
    w('sal5', 'كَمَا بَارَكْتَ عَلَى إِبْرَاهِيمَ وَعَلَى آلِ إِبْرَاهِيمَ', 'kama barakta ’ala Ibrahima wa ’ala ali Ibrahim', 'wie Du sie Ibrahim und der Familie Ibrahims geschenkt hast.'),
    w('sal6', 'إِنَّكَ حَمِيدٌ مَجِيدٌ', 'innaka hamidun majid', 'Du bist der Gelobte, der Ruhmreiche.'),
  ],
  dua: [
    w('dua1', 'اللَّهُمَّ إِنِّي أَعُوذُ بِكَ مِنْ عَذَابِ الْقَبْرِ', 'Allahumma inni a’udhu bika min ’adhabi l-qabr', 'O Allah, ich suche Zuflucht bei Dir vor der Strafe des Grabes,'),
    w('dua2', 'وَمِنْ عَذَابِ جَهَنَّمَ', 'wa min ’adhabi jahannam', 'vor der Strafe der Hölle,'),
    w('dua3', 'وَمِنْ فِتْنَةِ الْمَحْيَا وَالْمَمَاتِ', 'wa min fitnati l-mahya wa l-mamat', 'vor der Prüfung des Lebens und des Todes'),
    w('dua4', 'وَمِنْ شَرِّ فِتْنَةِ الْمَسِيحِ الدَّجَّالِ', 'wa min sharri fitnati l-masihi d-dajjal', 'und vor dem Übel der Prüfung durch den Dajjal.'),
  ],
  salam: w('salam', 'السَّلَامُ عَلَيْكُمْ وَرَحْمَةُ اللَّهِ', 'As-salamu ’alaykum wa rahmatu llah', 'Friede sei mit euch und Allahs Barmherzigkeit.'),
};

// al-Fatiha: Umschrift und Bedeutung je Vers (der arabische Text kommt wie bei allen Suren aus quran.json)
export const FATIHA = [
  ['Bismi llahi r-rahmani r-rahim', 'Im Namen Allahs, des Allerbarmers, des Barmherzigen.'],
  ['Al-hamdu li-llahi rabbi l-’alamin', 'Alles Lob gebührt Allah, dem Herrn der Welten,'],
  ['Ar-rahmani r-rahim', 'dem Allerbarmer, dem Barmherzigen,'],
  ['Maliki yawmi d-din', 'dem Herrscher am Tag des Gerichts.'],
  ['Iyyaka na’budu wa iyyaka nasta’in', 'Dir allein dienen wir, und Dich allein bitten wir um Hilfe.'],
  ['Ihdina s-sirata l-mustaqim', 'Führe uns den geraden Weg,'],
  ['Sirata lladhina an’amta ’alayhim, ghayri l-maghdubi ’alayhim wa la d-dallin', 'den Weg derer, denen Du Gnade geschenkt hast, nicht derer, die Deinen Zorn tragen, und nicht der Irrenden.'],
];

/** Suren mit einem Vers, bei dem man sich auch im Gebet einmal niederwirft (Sadschdat at-Tilawa): Sure → Vers */
export const SAJDA = { 84: 21, 96: 19 };

const NAMES = { fajr: 'Fajr', dhuhr: 'Dhuhr', asr: 'Asr', maghrib: 'Maghrib', isha: 'Isha' };
export const NUM = { 2: 'zwei', 3: 'drei', 4: 'vier' };
const nr = (s, a) => String(s).padStart(3, '0') + String(a).padStart(3, '0');
/** Koranstelle mit Text und Rezitation: { verse: '112001', ar, no } */
const verses = (sura) => sura.verse.map((ar, i) => ({ verse: nr(sura.s, sura.a + i), ar, no: sura.a + i }));

/**
 * Alle Schritte eines Gebets. fatiha und suras: Einträge aus quran.json (suras für die 1. und 2. Rakʿa).
 * Ein Schritt ist eine Haltung oder ein Abschnitt darin: { rakat, pose, title, ar, items }.
 * Ein item: { clip | verse | athan | wait, ar, tr, de, hint, n, of, pose, move } – move: so lange nach dem Wort noch Zeit zum Bewegen (s).
 * Nach dem Takbir folgt sofort al-Fatiha, mit dem Schlussgruß ist das Gebet zu Ende.
 */
export function buildPrayer({ prayer, fatiha, suras, athan = false }) {
  const { rakat } = PRAYER[prayer], out = [];
  const step = (r, pose, title, ar, items) => out.push({ rakat: r, pose, title, ar, items: items.flat() });
  const takbir = (move, hint) => ({ ...SAY.takbir, move, hint });
  const times = (x, of) => Array.from({ length: of }, (_, i) => ({ ...x, n: i + 1, of }));
  const sitting = [{ ...takbir(1, 'Aufsetzen. Beim Bekenntnis den rechten Zeigefinger heben.'), pose: 'jalsa' }, ...SAY.tashahhud.map((x, i) => (i < 4 ? { ...x, pose: 'jalsa' } : x))];

  if (athan) step(0, 'stand', 'Athan', 'الأذان', [{ athan: true, ar: 'اللَّهُ أَكْبَرُ، اللَّهُ أَكْبَرُ', tr: 'Allahu akbar, Allahu akbar', de: 'Der Ruf zum Gebet' }]);
  step(0, 'stand', 'Gleich geht es los', '', [{ wait: athan ? 1.5 : 3, ar: '', tr: 'Stell dich in Richtung Qibla.', de: `${NAMES[prayer]}, ${NUM[rakat]} Rak’a, für Allah.` }]);

  for (let r = 1; r <= rakat; r++) {
    if (r === 1) step(1, 'takbir', 'Beginn', 'تكبيرة الإحرام', [takbir(0.7, 'Hände bis zu den Ohren oder Schultern heben.')]);
    const open = verses(fatiha).map((v, i) => ({ ...v, tr: FATIHA[i][0], de: FATIHA[i][1] }));
    step(r, 'qiyam', 'al-Fatiha', fatiha.ar, [...(r > 1 ? [takbir(1.5, 'Aufstehen, Hände wieder übereinanderlegen.')] : []), open, SAY.amin]);
    if (r <= 2) {
      const s = suras[r - 1], basmala = { verse: '001001', ar: fatiha.verse[0], no: 0 };
      const list = [...(s.basmala ? [basmala] : []), ...verses(s)], cut = list.findIndex((v) => v.no && v.no === SAJDA[s.s]) + 1;
      step(r, 'qiyam', s.name, s.ar, cut ? list.slice(0, cut) : list);
      if (cut) {
        step(r, 'sujud', 'Niederwerfung zum Vers', 'سجدة التلاوة', [takbir(1.3, 'Nach diesem Vers wirft man sich einmal nieder.'), times(SAY.sujud, 3)]);
        step(r, 'qiyam', cut < list.length ? s.name : 'Wieder stehen', s.ar, [takbir(1.5, 'Wieder aufstehen.'), list.slice(cut)]);
      }
    }
    step(r, 'ruku', 'Verbeugung', 'الركوع', [takbir(0.8, 'Verbeugen: Hände auf die Knie, Rücken gerade.'), times(SAY.ruku, 3)]);
    step(r, 'itidal', 'Aufrichten', 'الاعتدال', [{ ...SAY.tasmi, move: 0.4, hint: 'Ganz aufrichten und ruhig stehen.' }, SAY.tahmid]);
    step(r, 'sujud', 'Erste Niederwerfung', 'السجود', [takbir(1.3, 'Auf den Boden: Stirn und Nase, beide Hände, Knie und Zehen.'), times(SAY.sujud, 3)]);
    step(r, 'jalsa', 'Sitzen', 'الجلوس', [takbir(0.9, 'Aufsetzen, Hände auf die Oberschenkel.'), times(SAY.ghfir, 2)]);
    step(r, 'sujud', 'Zweite Niederwerfung', 'السجود', [takbir(0.9, 'Noch einmal niederwerfen.'), times(SAY.sujud, 3)]);
    if (r === 2 && rakat > 2) step(r, 'tashahhud', 'Erstes Sitzen', 'التشهد الأول', sitting);
  }
  step(rakat, 'tashahhud', 'Letztes Sitzen', 'التشهد الأخير', [sitting, SAY.salawat, SAY.dua]);
  step(rakat, 'salam', 'Schlussgruß', 'التسليم', [
    { ...SAY.salam, pose: 'salam-r', hint: 'Kopf nach rechts drehen.', move: 0.8, n: 1, of: 2 },
    { ...SAY.salam, pose: 'salam-l', hint: 'Kopf nach links drehen.', move: 1.2, n: 2, of: 2 },
  ]);
  return out;
}

/** Welches Gebet ist dran? current: Name der laufenden Zeit aus dem Tagesplan (null = vor Fajr) */
export const duePrayer = (current) => (current === 'sunrise' ? 'dhuhr' : current || 'isha');

/**
 * Zeit für einen Teil (Sekunden): sound = Länge der Aufnahme, gap = Stille danach (die Aufnahmen klingen schon kurz aus).
 * repeat: nach jedem Teil so viel Zeit, dass man ihn nachsprechen kann.
 */
export function timing(item, length, repeat = false) {
  if (item.wait) return { sound: 0, gap: item.wait };
  if (item.athan) return { sound: length, gap: 0.8 };
  if (!item.clip && !item.verse) return { sound: 0, gap: repeat ? 2.4 : 1.3 }; // Amin: still selbst sagen
  const gap = item.verse ? 0.15 : 0.2;
  return { sound: length, gap: Math.max(item.move || 0, repeat ? 0.6 + length * 1.05 : gap) };
}

/** Länge eines Verses, geschätzt aus der Zahl der Buchstaben */
export const guess = (ar) => 0.271 * ar.replace(/[^\u0621-\u064a]/g, '').length + 2;

/** Ungefähre Dauer in Minuten – ohne etwas zu laden. */
export function estimate(steps, repeat = false) {
  let s = 0;
  for (const x of steps.flatMap((q) => q.items)) {
    const t = timing(x, x.athan ? 28 : x.clip ? CLIPS[x.clip][1] : x.ar ? guess(x.ar) : 0, repeat);
    s += t.sound + t.gap;
  }
  return Math.max(1, Math.round(s / 60));
}

/** Zwei Suren für „Abwechselnd“: kurze, verschiedene, in der Reihenfolge des Korans. fixed: schon gewählte Seite. */
export function mixSuras(list, [first, second], random = Math.random) {
  const short = list.filter((s) => s.basmala && s.s >= 93 && !SAJDA[s.s]).sort((a, b) => a.s - b.s);
  const pick = (from) => from[Math.floor(random() * from.length)];
  const by = (id) => list.find((s) => s.id === id);
  let a = first === 'mix' ? null : by(first), b = second === 'mix' ? null : by(second);
  if (!a && !b) { a = pick(short.slice(0, -1)); b = pick(short.filter((s) => s.s > a.s)); }
  else if (!a) { const before = short.filter((s) => s.s < b.s); a = pick(before.length ? before : short.filter((s) => s !== b)); }
  else if (!b) { const next = short.filter((s) => s.s > a.s); b = pick(next.length ? next : short.filter((s) => s !== a)); }
  return [a, b];
}
