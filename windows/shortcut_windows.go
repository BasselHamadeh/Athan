//go:build windows

package main

import (
	"fmt"
	"log"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"syscall"
	"unsafe"
)

// Symbol der Verknüpfungen (Desktop, Startmenü, Taskleiste) austauschen – über die COM-Schnittstellen
// IShellLinkW und IPersistFile von Windows, ohne Hilfsprogramme.

type guid struct {
	A    uint32
	B, C uint16
	D    [8]byte
}

var (
	comTail        = [8]byte{0xC0, 0, 0, 0, 0, 0, 0, 0x46}
	clsidShellLink = guid{0x00021401, 0, 0, comTail}
	iidShellLinkW  = guid{0x000214F9, 0, 0, comTail}
	iidPersistFile = guid{0x0000010B, 0, 0, comTail}
)

const (
	clsctxInproc     = 1
	stgmReadWrite    = 2
	methQuery        = 0 // IUnknown
	methRelease      = 2
	methGetIcon      = 16 // IShellLinkW
	methSetIcon      = 17
	methLoad         = 5 // IPersistFile
	methSave         = 6
	shcneUpdateItem  = 0x2000
	shcnfPathW       = 0x0005
	maxPath          = 260
	shortcutFileName = "Athan.lnk"
)

// call ruft Methode n eines COM-Objekts auf.
func call(obj unsafe.Pointer, n int, args ...uintptr) error {
	vtable := *(**[32]uintptr)(obj)
	r, _, _ := syscall.SyscallN(vtable[n], append([]uintptr{uintptr(obj)}, args...)...)
	if int32(r) < 0 {
		return fmt.Errorf("COM 0x%08X", uint32(r))
	}
	return nil
}

// setShortcutIcon ändert das Symbol einer .lnk-Datei; false = war schon richtig (ohne Angabe gilt das der Datei exe).
func setShortcutIcon(lnk, icon, exe string) (bool, error) {
	var link, file unsafe.Pointer
	if r, _, _ := pCoCreateInstance.Call(uintptr(unsafe.Pointer(&clsidShellLink)), 0, clsctxInproc, uintptr(unsafe.Pointer(&iidShellLinkW)), uintptr(unsafe.Pointer(&link))); int32(r) < 0 || link == nil {
		return false, fmt.Errorf("Verknüpfung: COM 0x%08X", uint32(r))
	}
	defer call(link, methRelease)
	if err := call(link, methQuery, uintptr(unsafe.Pointer(&iidPersistFile)), uintptr(unsafe.Pointer(&file))); err != nil {
		return false, err
	}
	defer call(file, methRelease)
	path := u16(lnk)
	if err := call(file, methLoad, uintptr(unsafe.Pointer(path)), stgmReadWrite); err != nil {
		return false, err
	}
	have := make([]uint16, maxPath)
	var index int32
	call(link, methGetIcon, uintptr(unsafe.Pointer(&have[0])), maxPath, uintptr(unsafe.Pointer(&index)))
	if got := syscall.UTF16ToString(have); strings.EqualFold(got, icon) || (got == "" && icon == exe) {
		return false, nil
	}
	want := u16(icon)
	if err := call(link, methSetIcon, uintptr(unsafe.Pointer(want)), 0); err != nil {
		return false, err
	}
	if err := call(file, methSave, uintptr(unsafe.Pointer(path)), 1); err != nil {
		return false, err
	}
	pSHChangeNotify.Call(shcneUpdateItem, shcnfPathW, uintptr(unsafe.Pointer(path)), 0)
	return true, nil
}

func (p *winPlatform) setShortcutIcons(ramadan bool) {
	exe, err := os.Executable()
	if err != nil {
		return
	}
	runtime.LockOSThread()
	defer runtime.UnlockOSThread()
	pCoInitializeEx.Call(0, 0x2)
	home, roaming := os.Getenv("USERPROFILE"), os.Getenv("APPDATA")
	for _, dir := range []string{
		filepath.Join(home, "Desktop"), filepath.Join(os.Getenv("OneDrive"), "Desktop"),
		filepath.Join(roaming, `Microsoft\Windows\Start Menu\Programs`),
		filepath.Join(roaming, `Microsoft\Internet Explorer\Quick Launch\User Pinned\TaskBar`),
	} {
		lnk := filepath.Join(dir, shortcutFileName)
		if _, err := os.Stat(lnk); err != nil || !filepath.IsAbs(lnk) {
			continue
		}
		icon := exe
		if ramadan {
			icon = p.iconFile(true)
		}
		if changed, err := setShortcutIcon(lnk, icon, exe); err != nil {
			log.Printf("Symbol der Verknüpfung nicht geändert: %v", err)
		} else if changed {
			log.Printf("Verknüpfung %s: %s", filepath.Base(dir), map[bool]string{true: "Ramadan-Laterne", false: "Achtstern"}[ramadan])
		}
	}
}
