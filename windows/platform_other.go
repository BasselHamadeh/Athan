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
	done  func(bool)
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
func (p *devPlatform) Play(file string, volume float64, from, limit time.Duration, done func(bool)) error {
	if os.Getenv("ATHAN_DEV_PLAY_FAIL") == "1" {
		return errors.New("simuliert: kein Audiogerät")
	}
	p.complete(false)
	p.mu.Lock()
	d := 20 * time.Second
	if limit > 0 && limit-from < d {
		d = limit - from
	}
	log.Printf("[Wiedergabe] %s (Lautstärke %.0f%%, ab %s, Dauer %s)", file, volume*100, from, d)
	p.done = done
	p.timer = time.AfterFunc(d, func() { p.complete(true) })
	p.mu.Unlock()
	return nil
}
func (p *devPlatform) complete(completed bool) {
	p.mu.Lock()
	timer, done := p.timer, p.done
	p.timer, p.done = nil, nil
	p.mu.Unlock()
	if timer != nil {
		timer.Stop()
	}
	if done != nil {
		done(completed)
		if !completed {
			log.Print("[Wiedergabe] gestoppt")
		}
	}
}
func (p *devPlatform) Stop() {
	p.complete(false)
}
func (p *devPlatform) SetVolume(v float64)        { log.Printf("[Wiedergabe] Lautstärke %.0f%%", v*100) }
func singleInstance() bool                        { return true }
func (p *devPlatform) SetTooltip(s string)        {}
func (p *devPlatform) SetRamadan(on bool)         {}
func (p *devPlatform) OpenWindow(url string)      { log.Printf("[Fenster] %s", url) }
func (p *devPlatform) Autostart() bool            { return p.auto }
func (p *devPlatform) SetAutostart(on bool) error { p.auto = on; return nil }
