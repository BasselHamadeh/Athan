# Athan – Gebetszeiten, Athan, Gebet & Qibla

Ohne Werbung, ohne Konto, ohne Tracking. Eine Oberfläche für drei Wege:

| | Windows | iPhone / Android (Web-App) |
|---|---|---|
| Installation | `Athan-Setup-….msi` doppelklicken | Web-App hosten → in Safari „Zum Home-Bildschirm“ |
| Sprachen | Deutsch, English, العربية (Einstellungen ganz oben), auch in Mitteilungen und im Infobereich | Deutsch, English, العربية, auch in Mitteilungen, Widget und Bildern |
| Gebetszeiten, Kalender | ✓ alle Zeiten des Monats als Tabelle, Bild oder PDF (mit Vorschau) | ✓ alle Zeiten des Monats als Tabelle, Bild oder PDF (mit Vorschau) |
| Gebet mit Begleitung | ✓ Stimme, Text und Haltung, Schritt für Schritt | ✓ auch bei gesperrtem Bildschirm |
| Qibla | Richtung und Uhrzeit, zu der die Sonne dort steht (ein PC lässt sich nicht drehen) | Live-Kompass mit Handy-Sensor, auf echten Norden umgerechnet. Stimmt die Richtung, leuchtet er auf; Android vibriert, das iPhone (ab iOS 17.4) tickt unter dem Daumen und gibt einen leisen Ton. Auf dem iPhone fragt Apple nach jedem App-Start einmal um Erlaubnis, sobald du den Reiter antippst; ohne ihn hilft die Sonne auf der Scheibe |
| Ramadan | eigenes Design, Suhoor & Iftar, Ramadan-Kalender als Bild (dunkel, zum Teilen) oder PDF (hell, zum Drucken) | eigenes Design, auch im Widget, Suhoor & Iftar, Ramadan-Kalender als Bild oder PDF |
| Athan zur Gebetszeit | ✓ auch bei geschlossenem Fenster (läuft im Infobereich) | ✓ solange die App geöffnet ist |
| Dua nach dem Athan | ✓ läuft am Ende des Athans (abschaltbar) | ✓ solange die App geöffnet ist (abschaltbar); bei gesperrtem iPhone auf Wunsch über Bark |
| Athan-Länge | 1 Vers, 2 Verse oder ganz | 1 Vers, 2 Verse oder ganz |
| Fajr im Ramadan | Fajr-Athan mit Dua von Mishary Alafasy (einstellbar) | Fajr-Athan mit Dua von Mishary Alafasy (einstellbar; als Bark-Ton die ersten Verse) |
| Widget | – | ✓ iPhone (Home- und Sperrbildschirm, CarPlay) über **Scriptable** |
| Benachrichtigung | ✓ Windows-Benachrichtigung | ✓ bei geschlossener App **mit Push-Server** (siehe unten) |
| Autostart | ✓ (abschaltbar) | – |
| Updates | meldet neue Versionen | holt sich neue Versionen beim Öffnen selbst |

## Gebet mit Begleitung

**Beten → Suren wählen → beginnen.** Nach drei Sekunden kommt der erste Takbir, gleich danach al-Fatiha – ab da läuft alles von selbst, mit Stimme, Text, Umschrift, Bedeutung und Haltung:

- **Fajr 2, Dhuhr 4, Asr 4, Maghrib 3, Isha 4 Rak’a**, jede mit al-Fatiha, Verbeugung, Aufrichten, zwei Niederwerfungen und kurzem Sitzen dazwischen.
- **Schlicht, wie es überall gebetet wird:** beim Aufrichten nur „Sami’a llahu liman hamidah, Rabbana wa laka l-hamd“, im letzten Sitzen at-Tahiyyat mit dem Bekenntnis und die Segenswünsche für den Propheten, dann der Schlussgruß nach rechts und nach links. Damit ist es zu Ende, und die App geht zurück zur Startseite.
- **Suren** für die 1. und 2. Rak’a: 78–114, Ayat al-Kursi, Ende von al-Baqara und al-Hashr, Anfang von al-Kahf – oder jedes Mal eine andere kurze. Bei al-Inshiqaq und al-Alaq folgt die Niederwerfung zum Vers.
- **Rezitation:** Mishary Alafasy, as-Sudais, al-Muaiqly, al-Husary, al-Minshawi oder Abdul Basit.
- **Pausen:** zwischen den Worten rund eine halbe Sekunde, beim Wechsel der Haltung ein bis zwei. Auf Wunsch mehr Zeit zum Nachsprechen und vorher zwei Verse Athan.
- Eröffnungsgebet (Thana), „Rabbi ghfir li“ im Sitzen und weitere Bittgebete vor dem Schlussgruß spricht die App nicht vor. Wer mag, spricht sie still selbst.

Der Ablauf steht in `web/js/gebet-plan.js` und wird bei jeder Änderung geprüft (`tests/gebet.test.mjs`). Aus allen Teilen entsteht auf dem Gerät eine einzige Aufnahme, darum läuft das Gebet auch bei gesperrtem Handy ohne Lücke. Nach dem ersten Mal geht es ohne Internet.

> Die App ist eine Hilfe, kein Imam: Man betet selbst und spricht alles selbst mit. Kleine Unterschiede zwischen den Rechtsschulen sind normal.

**Quellen:** Korantext vom [Tanzil Project](https://tanzil.net) (CC BY 3.0, unverändert), Rezitation Vers für Vers von [Islamic Network](https://alquran.cloud/cdn) und [EveryAyah](https://everyayah.com), die Worte im Gebet aus den Aufnahmen von [Hisn al-Muslim](https://www.hisnmuslim.com) (auf die einzelnen Sätze geschnitten, Vogelstimmen im Hintergrund herausgefiltert; der Schlussgruß ist aus zwei Aufnahmen desselben Sprechers zusammengesetzt). Arabische Schrift: [Amiri](https://github.com/aliftype/amiri), SIL Open Font License (`web/fonts/OFL.txt`). Kompass: magnetisch zu echt Nord nach dem [World Magnetic Model 2025](https://www.ncei.noaa.gov/products/world-magnetic-model) (NOAA und British Geological Survey, gemeinfrei).

## Muezzins

Ali Ahmed Mulla (Mekka), Haram-Athan (Mekka), Prophetenmoschee (Medina), Abdul Basit Abdus-Samad, Mahmoud Khalil Al-Husary, Muhammad Rifaat, Muhammad Siddiq Al-Minshawi (Ägypten), Athan aus Syrien, Naji Qazzaz (Al-Aqsa), Mishary Rashid Alafasy (Kuwait), Nasser Al-Qatami, Ezan aus der Türkei, Kamal Al-Maroosh (Marokko) – dazu eigene **Fajr-Athans** (Mekka, Medina, Kairo, Jerusalem, Kuwait, Mishary Alafasy mit Dua), ein **sanfter Gong** (ohne Download) und **eigene Aufnahmen** (MP3/M4A).

Die Aufnahmen kommen von islamweb.net (Ministerium für Awqaf, Katar), das sie frei zum Download anbietet, der Fajr-Athan mit Dua von archive.org. Sie werden beim ersten Abspielen geladen und danach lokal gespeichert. Ist die Quelle einmal nicht erreichbar, erklingt der Gong – kein Gebet wird verpasst. Die Liste steht in `web/muezzins.json` und lässt sich erweitern.

---

## Windows

1. `Athan-Setup-….msi` von der [neuesten Version](https://github.com/BasselHamadeh/Athan/releases/latest) herunterladen und doppelklicken.
2. Windows zeigt bei neuen, nicht signierten Programmen „Der Computer wurde durch Windows geschützt“ → **Weitere Informationen → Trotzdem ausführen**.
3. Athan installiert sich **ohne Admin-Rechte** nach `%LOCALAPPDATA%\Programs\Athan`, legt Startmenü- und Desktop-Verknüpfung an, startet mit Windows und öffnet sich direkt.
4. Ort wählen – fertig. Das Fenster darf geschlossen werden: Athan bleibt im Infobereich (Symbol unten rechts, hinter dem Pfeil nach oben), spielt den Athan und danach die Dua und zeigt Benachrichtigungen. Klick oder Doppelklick aufs Symbol: Fenster zeigen (immer nur eins). Rechtsklick: Öffnen, Athan stoppen, Autostart, Beenden.

Deinstallieren: Einstellungen → Apps → Athan. Ohne Installation geht es auch: `Athan.exe` einfach starten.

> Gibt es eine neue Version, meldet sich Athan auf der Seite „Heute“. Einfach die neue MSI doppelklicken: Sie löst die laufende Version ohne Rückfrage ab, Einstellungen bleiben erhalten. Zurück zu einer älteren Version geht genauso.

Im Ramadan (nach dem Kalender von Mekka, Umm al-Qura) wechseln Farben und Symbol von selbst zur Laterne: Fenster, Infobereich, Benachrichtigungen, Desktop- und Startmenü-Verknüpfung. Danach geht alles automatisch zurück.

## iPhone & Android (Web-App)

iPhone-Apps außerhalb des App Stores gehen nur über eine Web-App. Die braucht eine **HTTPS-Adresse**. Zwei Wege:

### A) Schnell und kostenlos – ohne Push

Den Ordner `web/` auf einen kostenlosen Static-Host legen:

- **Netlify Drop**: <https://app.netlify.com/drop> öffnen und den Ordner `web` hineinziehen → du bekommst sofort eine `https://…netlify.app`-Adresse.
- **GitHub Pages**: Projekt auf GitHub hochladen, unter Settings → Pages „GitHub Actions“ wählen. Der mitgelieferte Workflow `.github/workflows/pages.yml` veröffentlicht `web/` automatisch.

Gebetszeiten, Qibla, Monatsplan und Athan funktionieren – Athan und Hinweise aber nur, **solange die App geöffnet ist**.

### B) Kostenlos mit Mitteilungen bei geschlossener App: Cloudflare (empfohlen)

Cloudflare Workers ist kostenlos und schickt die Mitteilung **auf die Sekunde zur Gebetszeit** – auch wenn das Handy gesperrt ist. Keine Datenbank, kein eigener Server. (Vercel kann das im Gratis-Tarif nicht: dort laufen zeitgesteuerte Aufgaben nur einmal am Tag.)

1. Kostenloses Konto auf **dash.cloudflare.com** anlegen.
2. Links **Workers & Pages** öffnen (legt deine Adresse `…workers.dev` an).
3. Die **Account ID** kopieren (steht auf der Workers-Seite rechts).
4. **Profil → API Tokens → Create Token → Vorlage „Edit Cloudflare Workers“** → Token kopieren.
5. Im GitHub-Repo unter **Settings → Secrets and variables → Actions** zwei Secrets anlegen: `CLOUDFLARE_API_TOKEN` und `CLOUDFLARE_ACCOUNT_ID`.
6. **Actions → „Athan auf Cloudflare“ → Run workflow.** In der Zusammenfassung steht danach deine Adresse.

Ab dann veröffentlicht jeder Push auf `main` automatisch neu – vorher laufen alle Prüfungen (Push, Widget, die App im echten Browser). Schlägt eine fehl, bleibt die bisherige Version online.

### C) Eigener Server (Alternative)

Der Node-Server (`server/`, keine Pakete, Node 22.13 oder neuer) führt denselben Code auf einem VPS oder Raspberry Pi aus: `cd deploy && ATHAN_DOMAIN=athan.deine-domain.de ATHAN_EMAIL=du@example.org docker compose up -d`.

### Auf dem iPhone einrichten

1. Adresse in **Safari** öffnen.
2. **Teilen** (neuere iPhones: zuerst **•••**) → **Zum Home-Bildschirm** → Hinzufügen.
3. Athan **vom Home-Bildschirm** öffnen, Ort wählen, **Mitteilungen erlauben** tippen.

Android (Chrome): Adresse öffnen → **App installieren** → Mitteilungen erlauben.

Beliebig viele Handys: Jedes Familienmitglied öffnet einfach dieselbe Adresse. Jedes Gerät zählt für sich, auch in derselben Wohnung. Kommt eine Mitteilung nicht an oder fehlt die Erlaubnis, steht das unter Einstellungen → Mitteilungen; **Mitteilung testen** schickt nach zehn Sekunden eine echte.

**Neue Versionen** holt sich die App beim Öffnen von selbst (Einstellungen → Über Athan → „Nach Update suchen“ geht auch).

### Athan-Ton bei gesperrtem iPhone (Bark)

Apple erlaubt Web-Apps keinen eigenen Mitteilungston. Die kostenlose App [Bark](https://apps.apple.com/app/id1403753865) spielt ihn:

1. Bark laden, öffnen, Mitteilungen erlauben.
2. In Bark auf **Copy** tippen, in Athan unter Einstellungen → Athan bei gesperrtem iPhone einfügen, **Speichern**.

- **Ton bricht ab?** Bei entsperrtem iPhone spielt iOS den Ton nur, solange die Mitteilung oben zu sehen ist: iPhone-Einstellungen → Mitteilungen → Bark → Bannerstil **Dauerhaft**. Länger als 30 Sekunden erlaubt Apple nicht – darum spielt Bark die ersten Verse.
- **Dua auch bei gesperrtem iPhone:** Schalter **Danach die Dua**. Sie kommt als zweiter Ton, sobald der Athan-Ton endet, und ersetzt dessen Mitteilung – in der Mitteilungszentrale bleibt es eine.
- **Nur ein Glockenton?** Athan-Ton in den Einstellungen laden, teilen und in Bark unter **Custom Sounds** hinzufügen.
- Ein Bark-Schlüssel gehört zu genau einem iPhone. Tragen zwei Handys denselben ein, fragt die App nach.

### Dua nach dem Athan

Am Ende des Athans folgt das Bittgebet (al-Buchari), in der App mit Text zum Mitlesen. Ausschalten: Einstellungen → Athan → Danach die Dua. Die Aufnahme „Dua after Adhan“ stammt aus dem Internet-Archive-Beitrag [Adhan Notifications](https://archive.org/details/adhan.notifications) und ist dort mit dem Public Domain Mark 1.0 gekennzeichnet.

### Widget (Scriptable)

Das Aussehen der App auf dem Home- und Sperrbildschirm, in jeder Größe (ab iOS 27 auch als ganze Seite):

- **Tagesbogen** über der Stadt: Die Sonne steht dort, wo sie beim nächsten Gebet stehen wird; nachts der Mond von Maghrib bis Shuruq. Darunter Fenster mit allen Zeiten (Fajr, Shuruq, Dhuhr, Asr, Maghrib, Isha, Qiyam), Hidschri-Datum, Mitternacht und Mondphase.
- **Sperrbildschirm:** groß das nächste Gebet, klein das danach, darüber der Bogen. Rund: ein Ring mit allen Gebeten des Tages.
- **Im Ramadan von selbst anders** (schon ab dem Abend davor): eine Kette mit einer Perle für jeden Tag, die Laterne hängt am heutigen, ✦ sind die ungeraden der letzten zehn. Dazu „Suhoor bis“ und „Iftar“. An Eid hängt eine Girlande.

Zehn Minuten lang nach Beginn steht dort „Maghrib seit 16:40“ (`NOW_WINDOW` in `widget/widget.js`). Rechnet ohne Internet und zeichnet nur neu, wenn sich etwas ändert (rund 20-mal am Tag) – so bleibt iOS-Budget, um pünktlich zum Gebet umzuschalten. Mit Internet übernimmt es Ort und Berechnung aus der App (stündlich, `GET /api/widget`) und aktualisiert sich selbst; sofort geht das durch Antippen.

Einrichten: [Scriptable](https://apps.apple.com/app/id1405459188) laden → Athan: Einstellungen → Widget → Widget-Code kopieren → in Scriptable als neues Skript einfügen → Widget hinzufügen → Scriptable → Skript wählen. Der Code entsteht mit `node scripts/build.mjs` aus derselben Engine wie die App.

CarPlay (iOS 26): iPhone-Einstellungen → Allgemein → CarPlay → Auto → Widgets → Scriptable (klein) hinzufügen → Skript „Athan“, Parameter `carplay`. Dann zeigt das Widget nur das nächste Gebet, groß und auf einen Blick lesbar.

### Genau eine Mitteilung pro Gebet – für jedes Handy

Eine **Versand-Zentrale** (`cloudflare/ledger.js`, ein Durable Object mit SQLite, im kostenlosen Tarif enthalten) kennt alle angemeldeten Handys:

- **Pünktlich:** Ihr Wecker klingelt zum nächsten Gebet. Der Minutentakt von Cloudflare ist nur die Absicherung.
- **Genau einmal:** Jede Mitteilung wird vor dem Versand abgehakt (Empfänger + Gebet + Tag).
- **Keins geht verloren:** Antwortet Apple oder Google nicht, wird wiederholt und bis zu zehn Minuten nachgeholt. Ein erloschenes Abo erneuert die App beim nächsten Öffnen selbst.
- **Kein Handy stört ein anderes:** Nur eine Neuinstallation desselben Geräts ersetzt die alte. Fällt die Zentrale aus, verschickt der Worker aus einer Kopie im KV-Speicher.

---

## Berechnung

Astronomische Berechnung (Verfahren von PrayTimes.org), geprüft gegen veröffentlichte Tabellen – z. B. Mekka/Umm al-Qura am 9.11. und 1.12.2026 minutengenau wie Halaltrip. Methoden: Muslimische Weltliga, ISNA, Ägypten, Umm al-Qura (Ramadan +30 Min. Isha), Karachi, Diyanet, Dubai, Kuwait, Katar, Golf, Singapur, JAKIM, UOIF, Russland, Teheran, Ithna Ashari, eigene Winkel. Asr Standard oder Hanafi. Die Methode wird nach Land vorgeschlagen.

**Deutschland im Sommer:** Ab etwa 48° Nord wird es im Juni nachts nicht mehr dunkel genug für 18°. Die Regel „Helle Nächte im Sommer“ (Standard: nach Winkel) ergibt dann sinnvolle Fajr- und Isha-Zeiten. Unter Einstellungen → Zeiten anpassen lassen sich alle Zeiten minutengenau an deine Moschee anpassen.

## Sicherheit & Datenschutz

- Keine Werbung, keine Analyse, keine Konten, keine Drittanbieter-Skripte. Strenge Content-Security-Policy.
- Einstellungen bleiben auf dem Gerät. Der Push-Server kennt nur den Ort, den du ihm schickst – und er gehört dir.
- Windows-App: lauscht nur auf `127.0.0.1`, jede Anfrage braucht ein zufälliges Sitzungs-Token, fremde Host-Namen werden abgewiesen (Schutz vor DNS-Rebinding). Keine Admin-Rechte.
- Ortssuche über Open-Meteo, Standortname über OpenStreetMap – nur, wenn du suchst.

## Selbst bauen

Voraussetzung: Go ≥ 1.24 und Node.js ≥ 22.13. Die Versionsnummer steht in `web/js/version.js`.

```bash
node scripts/build.mjs        # nach Änderungen in web/ oder widget/: Widget-Code und Prüfsumme (GitHub macht das selbst)
./build.sh                    # → dist/Athan.exe, dist/Athan-Setup-….msi
```

Die MSI entsteht ohne WiX mit `tools/mkmsi` (eigener MSI-Erzeuger in Go). Wer lieber das offizielle WiX-Toolset nutzt: `installer/athan.wxs`. Der Workflow `.github/workflows/build.yml` baut bei jedem Push auf `main` die MSI auf Windows, **installiert und deinstalliert sie testweise** und stellt sie als Release bereit.

Tests:

```bash
node tests/engine.test.mjs         # Gebetszeiten an Referenzorten, Sonnenstand
node tests/lang.test.mjs           # Deutsch, Englisch und Arabisch vollständig
node tests/gebet.test.mjs          # Ablauf der fünf Gebete, Suren, Korantext
cd windows && go test ./...        # Go-Engine = JS-Engine (7.140 Fälle)
node tests/worker.test.mjs         # Push mit künstlicher Uhr: Familie am selben Ort, Störungen, Bark, weltweit, Sicherheit
node tests/e2e-push.mjs            # Server → Push-Dienst → Entschlüsselung, in Echtzeit
node tests/ui.test.mjs             # App im echten Browser (vorher: npm install --no-save playwright-core@1.63.0)
node tests/widget.test.mjs         # iPhone-Widget mit nachgebauter Scriptable-API, iOS-Budget
node tests/widget-preview.mjs w.html   # Widget-Vorschau zum Ansehen
python3 tests/msicheck.py dist/Athan-Setup-….msi dist/Athan.exe   # MSI zurücklesen
```

## Aufbau

```
web/        Web-App (PWA) – auch die Oberfläche der Windows-App
  js/app.js         Start, Speichern, Updates        js/athan.js      Athan zur Gebetszeit, Dua, Athan-Bildschirm
  js/today.js       „Heute“ mit Sonnenbogen          js/settings.js   Einstellungen, Mitteilungen
  js/iphone.js      Bark und Widget                  js/praytimes.js  Gebetszeiten, Qibla, Zeitzonen
  js/i18n.js        Sprache; Texte: text-en.js, text-ar.js (Deutsch steht im Code)
  js/vollbild.js    iPhone: App beim Öffnen auf volle Höhe   js/spuerbar.js  Vibrieren und Ticken bei der Qibla
  sw.js             Offline, Push, Versionen
cloudflare/ Worker und Versand-Zentrale (ledger.js, deliver.js)
server/     gemeinsamer Kern (core.mjs) und derselbe Worker für den eigenen Server
widget/     iPhone-Widget (Scriptable)
windows/    Windows-App (Go): Infobereich, Athan, Dua, Benachrichtigungen, Autostart
tools/      mksyso (Icon/Version für die EXE), mkmsi (MSI-Erzeuger)
installer/  WiX-Quelle (Alternative)
deploy/     Docker, Caddy, systemd
```
