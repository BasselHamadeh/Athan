package main

import (
	"encoding/json"
	"os"
	"path/filepath"
	"testing"
	"time"
)

func TestMatchesJavaScript(t *testing.T) {
	raw, err := os.ReadFile("testdata/fixtures.json")
	if err != nil {
		t.Fatal(err)
	}
	var fx []struct {
		Date     Date `json:"date"`
		Lat, Lon float64
		Calc     CalcSettings     `json:"calc"`
		Res      map[string]int64 `json:"res"`
	}
	if err := json.Unmarshal(raw, &fx); err != nil {
		t.Fatal(err)
	}
	bad := 0
	for _, f := range fx {
		got := ComputeDay(f.Date, f.Lat, f.Lon, f.Calc)
		for k, want := range f.Res {
			if got[k] != want {
				bad++
				if bad < 10 {
					t.Errorf("%+v %v/%v %s %s: got %d want %d (diff %ds)", f.Date, f.Lat, f.Lon, f.Calc.Method, k, got[k], want, (got[k]-want)/1000)
				}
			}
		}
	}
	t.Logf("%d Fälle verglichen, %d Abweichungen", len(fx), bad)
}

func TestHijri(t *testing.T) {
	if h := hijriArithmetic(2026, 2, 20); h.M != 9 || h.D != 3 || h.Y != 1447 {
		t.Fatalf("hijri %+v", h)
	}
}

// Ramadan beginnt und endet unter Windows am selben Tag wie in der App (Umm al-Qura).
func TestRamadanMatchesJavaScript(t *testing.T) {
	raw, err := os.ReadFile("testdata/ramadan.json")
	if err != nil {
		t.Fatal(err)
	}
	want := map[string]int{}
	if err := json.Unmarshal(raw, &want); err != nil {
		t.Fatal(err)
	}
	for d := time.Date(2025, 6, 1, 23, 30, 0, 0, time.UTC); d.Year() < 2078; d = d.AddDate(0, 0, 1) {
		if got := ramadanDay(d, 0); got != want[d.Format("2006-01-02")] {
			t.Fatalf("%s: Tag %d, in der App %d", d.Format("2006-01-02"), got, want[d.Format("2006-01-02")])
		}
	}
	first := time.Date(2027, 2, 8, 12, 0, 0, 0, time.UTC)
	if ramadanDay(first, -1) != 0 || ramadanDay(first, 1) != 2 || ramadanDay(first.AddDate(0, 0, -1), 1) != 1 {
		t.Fatal("Korrektur um einen Tag stimmt nicht")
	}
}

// „vor 2 Stunden installiert“: der erste Start einer Version zählt, erst ein Update beginnt neu
func TestInstalledAt(t *testing.T) {
	file := filepath.Join(t.TempDir(), "version")
	first := time.Date(2026, 12, 29, 9, 0, 0, 0, time.UTC)
	for _, c := range []struct {
		version string
		start   time.Time
		want    time.Time
	}{
		{"1.15.0", first, first},
		{"1.15.0", first.Add(48 * time.Hour), first},
		{"1.15.1", first.Add(72 * time.Hour), first.Add(72 * time.Hour)},
		{"1.15.1", first.Add(96 * time.Hour), first.Add(72 * time.Hour)},
	} {
		if got := installedAt(file, c.version, c.start); got != c.want.UnixMilli() {
			t.Errorf("%s am %s: %d statt %d", c.version, c.start, got, c.want.UnixMilli())
		}
	}
	os.WriteFile(file, []byte("kaputt"), 0o600)
	if got := installedAt(file, "1.15.1", first); got != first.UnixMilli() {
		t.Errorf("kaputte Datei: %d", got)
	}
}

func TestNewer(t *testing.T) {
	for _, c := range []struct {
		latest, mine string
		want         bool
	}{{"1.11.0", "1.10.8", true}, {"1.10.8", "1.11.0", false}, {"1.11.0", "1.11.0", false}, {"2.0", "1.99.9", true}, {"", "1.0.0", false}} {
		if isNewer(c.latest, c.mine) != c.want {
			t.Errorf("isNewer(%q, %q)", c.latest, c.mine)
		}
	}
	if (updateInfo{msi: "https://evil.example/Athan-Setup-9.msi"}).download() != releasePage {
		t.Error("fremder Link wird geöffnet")
	}
}

type fakePlatform struct {
	Platform
	done  func(bool)
	files []string
}

func (f *fakePlatform) Play(file string, _ float64, _, _ time.Duration, done func(bool)) (time.Duration, error) {
	f.files = append(f.files, file)
	f.done = done
	return time.Minute, nil
}
func (f *fakePlatform) Stop() { f.done(false) }

// Nach dem Athan folgt die Dua – nicht nach dem Gong, nicht nach „Stoppen“, nicht doppelt.
func TestDuaAfterAthan(t *testing.T) {
	f := &fakePlatform{}
	a := &App{voices: map[string]Voice{"v": {ID: "v"}, "mit": {ID: "mit", Dua: true}}, plat: f, cacheDir: t.TempDir()}
	os.MkdirAll(a.cacheDir+"/audio", 0o700)
	for _, id := range []string{"v", "mit"} {
		os.WriteFile(a.cacheDir+"/audio/"+id+".mp3", []byte("ID3 Testaufnahme"), 0o600)
	}
	a.s.DuaAfter = true
	at := time.Now()
	kind := func() string {
		if a.playing == nil {
			return "-"
		}
		return a.playing.Kind
	}
	a.playVoice("v", "maghrib", at)
	if kind() != "athan" || a.playing.Length != 60000 {
		t.Fatalf("Athan läuft nicht: %s", kind())
	}
	f.done(true)
	if kind() != "dua" || len(f.files) != 2 {
		t.Fatalf("nach dem Athan: %s, %v", kind(), f.files)
	}
	f.done(true)
	if kind() != "-" || len(f.files) != 2 {
		t.Fatalf("nach der Dua: %s", kind())
	}
	a.playVoice("v", "isha", at)
	a.stop()
	if kind() != "-" || len(f.files) != 3 {
		t.Fatalf("nach Stoppen: %s, %v", kind(), f.files)
	}
	a.playVoice("mit", "fajr", at)
	f.done(true)
	if kind() != "-" || len(f.files) != 4 {
		t.Fatalf("Aufnahme mit eigener Dua: %s, %v", kind(), f.files)
	}
	a.s.AthanLength = "short"
	a.playVoice("mit", "fajr", at) // gekürzt: die Dua am Ende fehlt, also folgt sie einzeln
	old := f.done
	f.done(true)
	if kind() != "dua" {
		t.Fatalf("gekürzte Aufnahme: %s", kind())
	}
	old(false) // verspätete Meldung der vorigen Wiedergabe ändert nichts
	if kind() != "dua" {
		t.Fatal("verspätete Meldung beendet die laufende Wiedergabe")
	}
	a.stop()
	a.playVoice("chime", "asr", at)
	f.done(true)
	if kind() != "-" {
		t.Fatalf("nach dem Gong: %s", kind())
	}
}

func TestOldSettings(t *testing.T) {
	a := &App{wake: make(chan struct{}, 1)}
	if err := a.applySettings([]byte(`{"v":3,"duaAfterAthan":false,"voice":"madinah","volume":0.5}`)); err != nil {
		t.Fatal(err)
	}
	if !a.s.DuaAfter || a.s.V != 4 || a.s.Voice != "madinah" {
		t.Fatalf("%+v", a.s)
	}
	a.applySettings([]byte(`{"v":4,"duaAfterAthan":false}`))
	if a.s.DuaAfter {
		t.Fatal("ausgeschaltete Dua bleibt nicht aus")
	}
}

func TestVerseSources(t *testing.T) {
	a := &App{voices: map[string]Voice{}}
	a.loadQuran()
	if s := a.sources("quran-alafasy-112004"); len(s) != 2 || s[0] != "https://cdn.islamic.network/quran/audio/128/ar.alafasy/6225.mp3" || s[1] != "https://everyayah.com/data/Alafasy_128kbps/112004.mp3" {
		t.Fatal(s)
	}
	if s := a.sources("quran-husary-114006"); len(s) == 0 || s[0] != "https://cdn.islamic.network/quran/audio/128/ar.husary/6236.mp3" {
		t.Fatal(s)
	}
	for _, id := range []string{"quran-alafasy-112005", "quran-alafasy-115001", "quran-alafasy-000001", "quran-alafasy-001000", "quran-niemand-001001", "quran-alafasy-1121", "../quran-alafasy-001001"} {
		if s := a.sources(id); s != nil {
			t.Fatalf("%s: %v", id, s)
		}
	}
}

func TestTexte(t *testing.T) {
	for _, c := range [][3]string{{"de", "maghrib", "Iftar: Zeit für Maghrib (المغرب)"}, {"en", "asr", "Time for Asr (العصر)"}, {"ar", "fajr", "انتهى السحور: حان وقت صلاة الفجر"}, {"en", "sunrise", "Sunrise (الشروق)"}} {
		n := prayerNames[c[1]]
		if got := prayerTitle(c[0], c[1], n[0], n[1], c[1] != "asr"); got != c[2] {
			t.Errorf("%v: %q", c, got)
		}
	}
	if got := preTitle("ar", "العصر", 10); got != "العصر بعد 10 دقائق" {
		t.Error(got)
	}
	if (Settings{}).lang() != "de" || (Settings{Lang: "ar"}).lang() != "ar" {
		t.Error("Sprache")
	}
}
