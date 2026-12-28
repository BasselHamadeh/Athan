//go:build !windows

package main

// Entwicklungs-Platzhalter für Linux/macOS: gleiche App, aber Ausgaben nur im Terminal.

import (
	"errors"
	"log"
	"os"
	"os/signal"
	"sync"
	"time"
)

type devPlatform struct {
	mu    sync.Mutex
	timer *time.Timer
	done  func(finished bool)
	auto  bool
}

func newPlatform(app *App) Platform { return &devPlatform{} }

func (p *devPlatform) Run(app *App) {
	log.Printf("Oberfläche: %s", app.url())
	c := make(chan os.Signal, 1)
	signal.Notify(c, os.Interrupt)
	<-c
}
func (p *devPlatform) Notify(title, body string, silent bool) {
	log.Printf("[Benachrichtigung] %s – %s (leise=%v)", title, body, silent)
}
func (p *devPlatform) Play(file string, volume float64, from, limit time.Duration, done func(finished bool)) (time.Duration, error) {
	if os.Getenv("ATHAN_DEV_PLAY_FAIL") == "1" {
		return 0, errors.New("simuliert: kein Audiogerät")
	}
	p.end(false)
	p.mu.Lock()
	defer p.mu.Unlock()
	d := 20 * time.Second
	if s, err := time.ParseDuration(os.Getenv("ATHAN_DEV_PLAY")); err == nil {
		d = s
	}
	if limit > 0 && limit-from < d {
		d = limit - from
	}
	log.Printf("[Wiedergabe] %s (Lautstärke %.0f%%, ab %s, Dauer %s)", file, volume*100, from, d)
	p.done = done
	p.timer = time.AfterFunc(d, func() { p.end(true) })
	return d, nil
}
func (p *devPlatform) Stop() { p.end(false) }
func (p *devPlatform) end(finished bool) {
	p.mu.Lock()
	defer p.mu.Unlock()
	if p.timer != nil {
		p.timer.Stop()
	}
	if p.done != nil {
		go p.done(finished)
		p.done = nil
		log.Printf("[Wiedergabe] beendet (zu Ende=%v)", finished)
	}
}
func (p *devPlatform) SetVolume(v float64)        { log.Printf("[Wiedergabe] Lautstärke %.0f%%", v*100) }
func singleInstance() bool                        { return true }
func closeOther() bool                            { return false }
func (p *devPlatform) SetTooltip(s string)        {}
func (p *devPlatform) SetRamadan(on bool)         {}
func (p *devPlatform) OpenWindow(url string)      { log.Printf("[Fenster] %s", url) }
func (p *devPlatform) OpenLink(url string)        { log.Printf("[Browser] %s", url) }
func (p *devPlatform) Autostart() bool            { return p.auto }
func (p *devPlatform) SetAutostart(on bool) error { p.auto = on; return nil }
