package main

import (
	"os"
	"strconv"
	"time"
)

// Ramadan nach Umm al-Qura (Kalender von Mekka) – dieselben Tage wie in der App und auf dem Handy
// (dort rechnet Intl „islamic-umalqura“; ramadan_test.go vergleicht beide). {Jahr, Monat, Tag des 1. Ramadan, Länge}
var ramadanStarts = [][4]int{
	{2025, 3, 1, 29}, {2026, 2, 18, 30}, {2027, 2, 8, 29}, {2028, 1, 28, 29}, {2029, 1, 16, 29},
	{2030, 1, 5, 30}, {2030, 12, 26, 29}, {2031, 12, 16, 29}, {2032, 12, 4, 30}, {2033, 11, 23, 30},
	{2034, 11, 12, 30}, {2035, 11, 1, 30}, {2036, 10, 21, 29}, {2037, 10, 10, 30}, {2038, 9, 30, 29},
	{2039, 9, 19, 30}, {2040, 9, 8, 29}, {2041, 8, 28, 30}, {2042, 8, 17, 30}, {2043, 8, 6, 30},
	{2044, 7, 26, 29}, {2045, 7, 16, 29}, {2046, 7, 5, 30}, {2047, 6, 25, 29}, {2048, 6, 13, 30},
	{2049, 6, 2, 30}, {2050, 5, 22, 30}, {2051, 5, 12, 29}, {2052, 4, 30, 30}, {2053, 4, 20, 29},
	{2054, 4, 9, 30}, {2055, 3, 30, 29}, {2056, 3, 18, 29}, {2057, 3, 7, 29}, {2058, 2, 24, 30},
	{2059, 2, 14, 29}, {2060, 2, 4, 29}, {2061, 1, 23, 30}, {2062, 1, 12, 30}, {2063, 1, 1, 30},
	{2063, 12, 21, 30}, {2064, 12, 10, 29}, {2065, 11, 29, 30}, {2066, 11, 19, 29}, {2067, 11, 9, 29},
	{2068, 10, 28, 29}, {2069, 10, 17, 29}, {2070, 10, 6, 29}, {2071, 9, 25, 29}, {2072, 9, 14, 29},
	{2073, 9, 3, 30}, {2074, 8, 24, 29}, {2075, 8, 13, 30}, {2076, 8, 1, 30}, {2077, 7, 21, 30}}

// ramadanDay: der wievielte Tag im Ramadan ist dieses Datum? 0 = kein Ramadan. adj = eingestellte Korrektur in Tagen.
func ramadanDay(t time.Time, adj int) int {
	if n, err := strconv.Atoi(os.Getenv("ATHAN_TEST_RAMADAN")); err == nil {
		return n // nur für tests/windows-smoke.ps1
	}
	y, m, d := t.Date()
	day := time.Date(y, m, d+adj, 0, 0, 0, 0, time.UTC)
	for _, r := range ramadanStarts {
		first := time.Date(r[0], time.Month(r[1]), r[2], 0, 0, 0, 0, time.UTC)
		if n := int(day.Sub(first).Hours()/24) + 1; !day.Before(first) && n <= r[3] {
			return n
		}
	}
	if day.Year() > ramadanStarts[len(ramadanStarts)-1][0] {
		if h := hijriArithmetic(day.Year(), int(day.Month()), day.Day()); h.M == 9 {
			return h.D
		}
	}
	return 0
}
