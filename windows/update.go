package main

import (
	"encoding/json"
	"io"
	"net/http"
	"strconv"
	"strings"
	"time"
)

const (
	releasePage = "https://github.com/BasselHamadeh/Athan/releases/latest"
	releaseAPI  = "https://api.github.com/repos/BasselHamadeh/Athan/releases/latest"
)

// updateInfo: neueste veröffentlichte Version auf GitHub
type updateInfo struct {
	Latest string `json:"latest"`
	Newer  bool   `json:"newer"`
	msi    string
	asked  time.Time
}

// download: Link zum Installer – nur aus dem eigenen Projekt, sonst die Übersichtsseite
func (u updateInfo) download() string {
	if strings.HasPrefix(strings.ToLower(u.msi), "https://github.com/basselhamadeh/athan/releases/download/") {
		return u.msi
	}
	return releasePage
}

// latestVersion fragt höchstens zweimal am Tag nach (now: auf Knopfdruck, höchstens einmal pro Minute).
func (a *App) latestVersion(now bool) updateInfo {
	a.mu.Lock()
	u := a.update
	a.mu.Unlock()
	if age := time.Since(u.asked); age < time.Minute || (!now && age < 12*time.Hour) {
		return u
	}
	u = updateInfo{asked: time.Now()}
	req, _ := http.NewRequest("GET", releaseAPI, nil)
	req.Header.Set("User-Agent", "AthanApp/"+version)
	if r, err := (&http.Client{Timeout: 10 * time.Second}).Do(req); err == nil {
		defer r.Body.Close()
		var j struct {
			Tag    string `json:"tag_name"`
			Assets []struct {
				Name string `json:"name"`
				URL  string `json:"browser_download_url"`
			} `json:"assets"`
		}
		if r.StatusCode == 200 && json.NewDecoder(io.LimitReader(r.Body, 1<<20)).Decode(&j) == nil {
			u.Latest = strings.TrimPrefix(j.Tag, "v")
			u.Newer = isNewer(u.Latest, version)
			for _, f := range j.Assets {
				if strings.HasPrefix(f.Name, "Athan-Setup-") && strings.HasSuffix(f.Name, ".msi") && !strings.Contains(f.Name, "wix") {
					u.msi = f.URL
				}
			}
		}
	}
	a.mu.Lock()
	a.update = u
	a.mu.Unlock()
	return u
}

// isNewer vergleicht „1.11.0“ mit „1.10.8“ Zahl für Zahl.
func isNewer(latest, mine string) bool {
	l, m := strings.Split(latest, "."), strings.Split(mine, ".")
	for i := 0; i < 3; i++ {
		n := func(p []string) int {
			if i >= len(p) {
				return 0
			}
			v, _ := strconv.Atoi(p[i])
			return v
		}
		if n(l) != n(m) {
			return n(l) > n(m)
		}
	}
	return false
}
