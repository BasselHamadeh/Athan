package main

import (
	"fmt"
	"strings"
)

// Texte außerhalb des Fensters (Mitteilungen, Symbol neben der Uhr) in der Sprache, die in der App gewählt ist –
// gleicher Wortlaut wie server/core.mjs und web/js/text-*.js.
type textSet struct {
	choose, tip, ramadanTip, at, test   string
	sunrise, prayer, iftar, suhoor, pre string // {name}, {ar} = arabischer Name; pre: Name und Minuten
	open, stop, autostart, quit, am, pm string
}

var texts = map[string]textSet{
	"de": {
		choose: "Ort wählen", tip: "Athan – %s um %s (%s)", ramadanTip: "Ramadan, Tag %d – %s um %s", at: "Um %s", test: "So sieht eine Gebetszeit-Benachrichtigung aus.",
		sunrise: "Sonnenaufgang ({ar})", prayer: "Zeit für {name} ({ar})", iftar: "Iftar: Zeit für {name} ({ar})", suhoor: "Suhoor endet: Zeit für {name} ({ar})", pre: "%s in %d Minuten",
		open: "Athan öffnen", stop: "Athan stoppen", autostart: "Mit Windows starten", quit: "Beenden", am: "AM", pm: "PM",
	},
	"en": {
		choose: "Choose place", tip: "Athan – %s at %s (%s)", ramadanTip: "Ramadan, day %d – %s at %s", at: "At %s", test: "This is what a prayer time notification looks like.",
		sunrise: "Sunrise ({ar})", prayer: "Time for {name} ({ar})", iftar: "Iftar: time for {name} ({ar})", suhoor: "Suhoor ends: time for {name} ({ar})", pre: "%s in %d minutes",
		open: "Open Athan", stop: "Stop athan", autostart: "Start with Windows", quit: "Quit", am: "am", pm: "pm",
	},
	"ar": {
		choose: "اختر المكان", tip: "Athan – %s %s (%s)", ramadanTip: "%d رمضان – %s %s", at: "الساعة %s", test: "هكذا يظهر إشعار وقت الصلاة.",
		sunrise: "{ar}", prayer: "حان وقت صلاة {ar}", iftar: "الإفطار: حان وقت صلاة {ar}", suhoor: "انتهى السحور: حان وقت صلاة {ar}", pre: "%s بعد %d دقيقة",
		open: "فتح التطبيق", stop: "إيقاف الأذان", autostart: "التشغيل مع ويندوز", quit: "إنهاء", am: "ص", pm: "م",
	},
}

func (s Settings) lang() string {
	if _, ok := texts[s.Lang]; ok {
		return s.Lang
	}
	return "de"
}

func prayerTitle(lang, prayer, name, ar string, ramadan bool) string {
	t := texts[lang]
	f := t.prayer
	switch {
	case prayer == "sunrise":
		f = t.sunrise
	case ramadan && prayer == "maghrib":
		f = t.iftar
	case ramadan && prayer == "fajr":
		f = t.suhoor
	}
	return strings.NewReplacer("{name}", name, "{ar}", ar).Replace(f)
}

func preTitle(lang, name string, minutes int) string {
	f := texts[lang].pre
	if lang == "ar" && minutes <= 10 {
		f = "%s بعد %d دقائق"
	}
	return fmt.Sprintf(f, name, minutes)
}
