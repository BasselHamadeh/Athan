// Ablauf des Pflichtgebets: aus Gebet und gewählten Suren wird die genaue Folge aller Schritte – ohne Ton und Anzeige,
// damit sich jede Reihenfolge und Anzahl prüfen lässt (tests/gebet.test.mjs).
// Grundlage ist die überlieferte Form, in der die Rechtsschulen übereinstimmen; Wortlaut wie in „Hisn al-Muslim“.

/** Anzahl der Rakʿa und wie viele davon laut gebetet werden (immer die ersten). */
export const PRAYER = {
  fajr: { rakat: 2, aloud: 2 }, dhuhr: { rakat: 4, aloud: 0 }, asr: { rakat: 4, aloud: 0 },
  maghrib: { rakat: 3, aloud: 2 }, isha: { rakat: 4, aloud: 2 },
};
export const PRAYERS5 = Object.keys(PRAYER);

// Bausteine in audio/gebet.mp3: [Beginn, Länge] in Sekunden
export const CLIPS = {
  takbir: [0.3, 1.915], thana1: [2.565, 2.87], thana2: [5.785, 2.02], thana3: [8.155, 2.29], thana4: [10.795, 2.55], taawwudh: [13.695, 3.2],
  ruku: [17.245, 2.78], tasmi: [20.375, 2.56], tahmid1: [23.285, 2.71], tahmid2: [26.345, 4.49], sujud: [31.185, 3.12], ghfir: [34.655, 1.96],
  tah1: [36.965, 2.265], tah2: [39.58, 2.78], tah3: [42.71, 4.78], tah4: [47.84, 4.72], tah5: [52.91, 3.55], tah6: [56.81, 4.1],
  sal1: [61.26, 4.565], sal2: [66.175, 5.23], sal3: [71.755, 2.63], sal4: [74.735, 4.7], sal5: [79.785, 5.08], sal6: [85.215, 2.42],
  dua1: [87.984, 3.98], dua2: [92.314, 2.62], dua3: [95.284, 3.4], dua4: [99.034, 3.4], salam: [102.784, 3.442],
  istighfar: [106.576, 1.97], anta1: [108.896, 3.43], anta2: [112.676, 3.6],
};

// Worte im Gebet: Baustein in audio/gebet.mp3, arabisch, Umschrift, Bedeutung
const w = (clip, ar, tr, de) => ({ clip, ar, tr, de });
export const SAY = {
  takbir: w('takbir', 'اللَّهُ أَكْبَرُ', 'Allahu akbar', 'Allah ist am größten'),
  thana: [
    w('thana1', 'سُبْحَانَكَ اللَّهُمَّ وَبِحَمْدِكَ', 'Subhanaka llahumma wa bihamdik', 'Gepriesen bist Du, o Allah, und Dir gebührt das Lob.'),
    w('thana2', 'وَتَبَارَكَ اسْمُكَ', 'wa tabaraka smuk', 'Gesegnet ist Dein Name,'),
    w('thana3', 'وَتَعَالَى جَدُّكَ', 'wa ta’ala jadduk', 'erhaben ist Deine Majestät,'),
    w('thana4', 'وَلَا إِلَهَ غَيْرُكَ', 'wa la ilaha ghayruk', 'und es gibt keinen Gott außer Dir.'),
  ],
  taawwudh: w('taawwudh', 'أَعُوذُ بِاللَّهِ مِنَ الشَّيْطَانِ الرَّجِيمِ', 'A’udhu bi-llahi mina sh-shaytani r-rajim', 'Ich suche Zuflucht bei Allah vor dem verfluchten Satan.'),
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
  istighfar: w('istighfar', 'أَسْتَغْفِرُ اللَّهَ', 'Astaghfiru llah', 'Ich bitte Allah um Vergebung.'),
  after: [
    w('anta1', 'اللَّهُمَّ أَنْتَ السَّلَامُ وَمِنْكَ السَّلَامُ', 'Allahumma anta s-salamu wa minka s-salam', 'O Allah, Du bist der Friede, und von Dir kommt der Friede.'),
    w('anta2', 'تَبَارَكْتَ يَا ذَا الْجَلَالِ وَالْإِكْرَامِ', 'tabarakta ya dha l-jalali wa l-ikram', 'Gesegnet bist Du, Herr der Majestät und der Ehre.'),
  ],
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
const NUM = { 2: 'zwei', 3: 'drei', 4: 'vier' };
const nr = (s, a) => String(s).padStart(3, '0') + String(a).padStart(3, '0');
/** Koranstelle mit Text und Rezitation: { verse: '112001', ar, no } */
const verses = (sura) => sura.verse.map((ar, i) => ({ verse: nr(sura.s, sura.a + i), ar, no: sura.a + i }));

/**
 * Alle Schritte eines Gebets. fatiha und suras: Einträge aus quran.json (suras für die 1. und 2. Rakʿa).
 * Ein Schritt ist eine Haltung oder ein Abschnitt darin: { rakat, pose, title, ar, items }.
 * Ein item: { clip | verse | athan | wait, ar, tr, de, hint, aloud, n, of, pose, move } – move: so lange dauert die Bewegung (s).
 */
export function buildPrayer({ prayer, fatiha, suras, athan = false }) {
  const { rakat, aloud } = PRAYER[prayer], out = [];
  const step = (r, pose, title, ar, items) => out.push({ rakat: r, pose, title, ar, items: items.flat() });
  const takbir = (move, hint) => ({ ...SAY.takbir, aloud: true, move, hint });
  const times = (x, of) => Array.from({ length: of }, (_, i) => ({ ...x, n: i + 1, of }));
  const quran = (r, list) => list.map((v) => ({ ...v, aloud: r <= aloud }));
  const sitting = [{ ...takbir(2.6, 'Aufsetzen. Beim Bekenntnis den rechten Zeigefinger heben.'), pose: 'jalsa' }, ...SAY.tashahhud.map((x, i) => (i < 4 ? { ...x, pose: 'jalsa' } : x))];

  if (athan) step(0, 'stand', 'Athan', 'الأذان', [{ athan: true, aloud: true, ar: 'اللَّهُ أَكْبَرُ، اللَّهُ أَكْبَرُ', tr: 'Allahu akbar, Allahu akbar', de: 'Der Ruf zum Gebet' }]);
  step(0, 'stand', 'Absicht', 'النية', [{ wait: 8, ar: '', tr: 'Stell dich aufrecht in Richtung Qibla.', de: `Nimm dir im Herzen vor: ${NAMES[prayer]}, ${NUM[rakat]} Rak’a, für Allah.` }]);

  for (let r = 1; r <= rakat; r++) {
    if (r === 1) {
      step(1, 'qiyam', 'Eröffnung', 'تكبيرة الإحرام', [
        { ...takbir(2.4, 'Hände bis zu den Ohren oder Schultern heben – damit beginnt das Gebet.'), pose: 'takbir' }, SAY.thana, SAY.taawwudh,
      ]);
    }
    const open = quran(r, verses(fatiha)).map((v, i) => ({ ...v, tr: FATIHA[i][0], de: FATIHA[i][1] }));
    step(r, 'qiyam', 'al-Fatiha', fatiha.ar, [...(r > 1 ? [takbir(3.8, 'Aufstehen, Hände wieder übereinanderlegen.')] : []), open, SAY.amin]);
    if (r <= 2) {
      const s = suras[r - 1], basmala = { verse: '001001', ar: fatiha.verse[0], no: 0 };
      const list = quran(r, [...(s.basmala ? [basmala] : []), ...verses(s)]), cut = list.findIndex((v) => v.no && v.no === SAJDA[s.s]) + 1;
      step(r, 'qiyam', s.name, s.ar, cut ? list.slice(0, cut) : list);
      if (cut) {
        step(r, 'sujud', 'Niederwerfung zum Vers', 'سجدة التلاوة', [takbir(3.4, 'Nach diesem Vers wirft man sich einmal nieder.'), times(SAY.sujud, 3)]);
        step(r, 'qiyam', cut < list.length ? s.name : 'Wieder stehen', s.ar, [takbir(3.8, 'Wieder aufstehen.'), list.slice(cut)]);
      }
    }
    step(r, 'ruku', 'Verbeugung', 'الركوع', [takbir(2.4, 'Verbeugen: Hände auf die Knie, Rücken gerade.'), times(SAY.ruku, 3)]);
    step(r, 'itidal', 'Aufrichten', 'الاعتدال', [{ ...SAY.tasmi, aloud: true, move: 1.6, hint: 'Ganz aufrichten und ruhig stehen.' }, SAY.tahmid]);
    step(r, 'sujud', 'Erste Niederwerfung', 'السجود', [takbir(3.4, 'Auf den Boden: Stirn und Nase, beide Hände, Knie und Zehen.'), times(SAY.sujud, 3)]);
    step(r, 'jalsa', 'Sitzen', 'الجلوس', [takbir(2.4, 'Aufsetzen, Hände auf die Oberschenkel.'), times(SAY.ghfir, 2)]);
    step(r, 'sujud', 'Zweite Niederwerfung', 'السجود', [takbir(2.4, 'Noch einmal niederwerfen.'), times(SAY.sujud, 3)]);
    if (r === 2 && rakat > 2) {
      step(r, 'tashahhud', 'Erstes Sitzen', 'التشهد الأول', sitting);
    }
  }
  step(rakat, 'tashahhud', 'Letztes Sitzen', 'التشهد الأخير', [sitting, SAY.salawat, SAY.dua]);
  step(rakat, 'salam', 'Schlussgruß', 'التسليم', [
    { ...SAY.salam, aloud: true, pose: 'salam-r', hint: 'Kopf nach rechts drehen.', move: 1.6, n: 1, of: 2 },
    { ...SAY.salam, aloud: true, pose: 'salam-l', hint: 'Kopf nach links drehen.', move: 1.6, n: 2, of: 2 },
  ]);
  step(0, 'sitz', 'Nach dem Gebet', 'بعد الصلاة', [times({ ...SAY.istighfar, aloud: true }, 3), SAY.after.map((x) => ({ ...x, aloud: true }))]);
  return out;
}

/** Welches Gebet ist dran? current: Name der laufenden Zeit aus dem Tagesplan (null = vor Fajr) */
export const duePrayer = (current) => (current === 'sunrise' ? 'dhuhr' : current || 'isha');

/** Wird dieser Teil vorgesprochen? hear: 'all' = alles, 'imam' = nur, was ein Imam laut spricht. */
export const spoken = (item, hear) => !!(item.clip || item.verse || item.athan) && (hear !== 'imam' || !!item.aloud);

/**
 * Zeit für einen Teil (Sekunden): sound = Länge der Aufnahme, gap = Stille danach.
 * pace 'flow': fließend, man spricht leise mit ('swift' ebenso, nur schneller abgespielt). 'repeat': nach jedem Teil Zeit zum Nachsprechen.
 */
export function timing(item, length, { hear = 'all', pace = 'flow' } = {}) {
  if (item.wait) return { sound: 0, gap: item.wait };
  if (item.athan) return { sound: length, gap: 1.5 };
  if (!item.clip && !item.verse) return { sound: 0, gap: pace === 'repeat' ? 3 : 2.2 }; // Amin
  const move = item.move || 0;
  if (!spoken(item, hear)) return { sound: 0, gap: Math.max(move, (item.verse ? length * 0.8 : length * 0.9) + 0.6) }; // leise selbst sprechen
  if (pace === 'repeat') return { sound: length, gap: Math.max(move, 0.7 + length * 1.05) };
  return { sound: length, gap: Math.max(move, item.verse ? 0.4 : 0.4 + length * 0.12) };
}

/** Abspieltempo */
export const SPEED = { flow: 1, swift: 1.2, repeat: 1 };

/** Länge eines Verses, der nur still mitgelesen wird (geschätzt aus der Zahl der Buchstaben) */
export const guess = (ar) => 0.271 * ar.replace(/[^\u0621-\u064a]/g, '').length + 2.2;

/** Ungefähre Dauer in Minuten – ohne etwas zu laden. */
export function estimate(steps, plan) {
  let s = 0;
  for (const x of steps.flatMap((q) => q.items)) {
    const t = timing(x, x.athan ? 30 : x.clip ? CLIPS[x.clip][1] : x.ar ? guess(x.ar) : 0, plan);
    s += t.sound + t.gap;
  }
  return Math.max(1, Math.round(s / SPEED[plan.pace] / 60));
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
