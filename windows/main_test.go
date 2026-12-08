package main

import (
	"os"
	"path/filepath"
	"testing"
	"time"
)

type recordingPlatform struct {
	files []string
	done  []func(bool)
}

func (p *recordingPlatform) Run(*App)                    {}
func (p *recordingPlatform) Notify(string, string, bool) {}
func (p *recordingPlatform) SetVolume(float64)           {}
func (p *recordingPlatform) Stop()                       {}
func (p *recordingPlatform) SetTooltip(string)           {}
func (p *recordingPlatform) SetRamadan(bool)             {}
func (p *recordingPlatform) OpenWindow(string)           {}
func (p *recordingPlatform) Autostart() bool             { return false }
func (p *recordingPlatform) SetAutostart(bool) error     { return nil }
func (p *recordingPlatform) Play(file string, _ float64, _, _ time.Duration, done func(bool)) error {
	p.files = append(p.files, file)
	p.done = append(p.done, done)
	return nil
}

func TestPlayVoiceDuaAfterAthan(t *testing.T) {
	for _, tc := range []struct {
		name      string
		playDua   bool
		completed bool
		wantPlays int
	}{
		{name: "disabled", completed: true, wantPlays: 1},
		{name: "stopped", playDua: true, completed: false, wantPlays: 1},
		{name: "after natural end", playDua: true, completed: true, wantPlays: 2},
	} {
		t.Run(tc.name, func(t *testing.T) {
			cacheDir := t.TempDir()
			audioDir := filepath.Join(cacheDir, "audio")
			if err := os.MkdirAll(audioDir, 0o700); err != nil {
				t.Fatal(err)
			}
			customAudio := filepath.Join(audioDir, "custom.mp3")
			if err := os.WriteFile(customAudio, []byte("audio"), 0o600); err != nil {
				t.Fatal(err)
			}
			plat := &recordingPlatform{}
			app := &App{cacheDir: cacheDir, s: Settings{Volume: 0.8}, plat: plat}
			at := time.Now()

			app.playVoice("custom", "maghrib", at, tc.playDua)
			if len(plat.files) != 1 || plat.files[0] != customAudio {
				t.Fatalf("first playback = %v, want custom Athan", plat.files)
			}
			plat.done[0](tc.completed)

			if len(plat.files) != tc.wantPlays {
				t.Fatalf("playbacks = %d, want %d", len(plat.files), tc.wantPlays)
			}
			if tc.wantPlays == 2 {
				if filepath.Base(plat.files[1]) != "dua-after-athan.mp3" {
					t.Fatalf("second playback = %q, want Dua recording", plat.files[1])
				}
				plat.done[1](true)
			}
			app.mu.Lock()
			defer app.mu.Unlock()
			if app.playing != nil {
				t.Fatal("playback status was not cleared after completion")
			}
		})
	}
}
