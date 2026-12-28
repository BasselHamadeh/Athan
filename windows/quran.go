package main

import (
	"encoding/json"
	"net/http"
	"regexp"
	"strconv"
	"strings"
)

// Rezitation fürs Gebet, Vers für Vers (web/quran.json – dieselben Angaben wie in der App und beim Server).
type quranFile struct {
	Ayahs    []int `json:"ayahs"`
	Reciters []struct {
		ID  string   `json:"id"`
		Src []string `json:"src"`
	} `json:"reciters"`
}

// quran-<Rezitator>-<Sure><Vers>, Sure und Vers mit je drei Stellen
var verseID = regexp.MustCompile(`^quran-([a-z]{1,20})-(\d{3})(\d{3})$`)

func (a *App) loadQuran() {
	if b, err := webFS.ReadFile("web/quran.json"); err == nil {
		json.Unmarshal(b, &a.quran)
	}
}

// sources liefert die Adressen einer Aufnahme: Athan-Stimme oder Koranvers. Leer = unbekannt.
func (a *App) sources(id string) []string {
	if v, ok := a.voices[id]; ok {
		return v.Src
	}
	m := verseID.FindStringSubmatch(id)
	if m == nil {
		return nil
	}
	sura, _ := strconv.Atoi(m[2])
	ayah, _ := strconv.Atoi(m[3])
	if sura < 1 || sura > len(a.quran.Ayahs) || ayah < 1 || ayah > a.quran.Ayahs[sura-1] {
		return nil
	}
	n := ayah
	for _, c := range a.quran.Ayahs[:sura-1] {
		n += c
	}
	for _, r := range a.quran.Reciters {
		if r.ID != m[1] {
			continue
		}
		var out []string
		for _, s := range r.Src {
			out = append(out, strings.NewReplacer("{id}", m[2]+m[3], "{n}", strconv.Itoa(n)).Replace(s))
		}
		return out
	}
	return nil
}

func (a *App) serveVerse(w http.ResponseWriter, r *http.Request) {
	id := "quran-" + r.PathValue("reciter") + "-" + r.PathValue("verse")
	if a.sources(id) == nil {
		http.Error(w, "unbekannter Vers", 404)
		return
	}
	p, err := a.ensureAudio(id)
	a.serveAudio(w, r, p, err)
}
