# Echter Funktionstest der Windows-App auf einem Windows-Rechner (GitHub Actions):
# MSI installieren → Athan.exe starten → Gebet in ~2 Minuten → Download, Benachrichtigung, Athan, Stopp → deinstallieren.
param([Parameter(Mandatory)][string]$Version)
$ErrorActionPreference = 'Stop'
$script:fail = @()
function Check($name, $cond) { if ($cond) { Write-Host "OK   $name" } else { Write-Host "FAIL $name"; Write-Host "::error title=Windows-Prüfung::$name"; $script:fail += $name } }
# Wartet, bis etwas im Protokoll steht: Der Testrechner startet die Wiedergabe mal schneller, mal langsamer
function Wait-Log($pattern, $seconds = 20) {
  $file = Join-Path $env:LOCALAPPDATA 'Athan\athan.log'
  $end = (Get-Date).AddSeconds($seconds)
  do { Start-Sleep -Milliseconds 500; $m = [regex]::Match((Get-Content $file -Raw), $pattern) } until ($m.Success -or (Get-Date) -gt $end)
  return $m
}
# Wartet, bis etwas zutrifft
function Wait-For([scriptblock]$cond, $seconds = 20) {
  $end = (Get-Date).AddSeconds($seconds)
  while (-not (& $cond)) { if ((Get-Date) -gt $end) { return $false }; Start-Sleep -Milliseconds 500 }
  return $true
}
function Playing { (Invoke-RestMethod "$base/api/status" -Headers $h).playing }

# Audiodienst starten (auf Windows Server standardmäßig aus)
Set-Service -Name Audiosrv -StartupType Automatic -ErrorAction SilentlyContinue
Start-Service -Name Audiosrv -ErrorAction SilentlyContinue

$msi = Resolve-Path "dist/Athan-Setup-$Version.msi"
$p = Start-Process msiexec -ArgumentList "/i `"$msi`" /qn /l*v install.log" -Wait -PassThru
if ($p.ExitCode -ne 0) {
  Get-Content install.log -Encoding Unicode | Select-String 'Return value 3|Note: 1: 1[0-9]{3}' | Select-Object -Last 30 | ForEach-Object { $_.Line }
  throw "Installation fehlgeschlagen: $($p.ExitCode)"
}
$exe = Join-Path $env:LOCALAPPDATA 'Programs\Athan\Athan.exe'
Check 'Athan.exe installiert' (Test-Path $exe)
Check 'Startmenü-Verknüpfung' (Test-Path (Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs\Athan.lnk'))
Check 'Desktop-Verknüpfung' (Test-Path (Join-Path ([Environment]::GetFolderPath('Desktop')) 'Athan.lnk'))
$run = (Get-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run' -ErrorAction SilentlyContinue).Athan
Check "Autostart-Eintrag ($run)" ($run -like '*Athan.exe*--background')

# Ort so wählen, dass in 1–2 Minuten ein Gebet fällig ist
$f = node tests/find-prayer.mjs | ConvertFrom-Json
Write-Host "Testgebet: $($f.prayer) um $([DateTimeOffset]::FromUnixTimeMilliseconds($f.at).UtcDateTime.ToString('HH:mm')) UTC (Längengrad $($f.lon))"
$cfg = Join-Path $env:APPDATA 'Athan'
New-Item -ItemType Directory -Force $cfg | Out-Null
$settings = @{
  location = @{ name = 'Testort'; lat = 25; lon = $f.lon; tz = 'UTC' }
  calc = @{ method = 'MWL' }; voice = 'makkah_mulla'; fajrVoice = 'auto'; volume = 0.8; pre = 0; clock = '24'
  modes = @{ fajr = 'athan'; sunrise = 'off'; dhuhr = 'athan'; asr = 'athan'; maghrib = 'athan'; isha = 'athan' }
} | ConvertTo-Json -Depth 5
[IO.File]::WriteAllText((Join-Path $cfg 'settings.json'), $settings)

$proc = Start-Process $exe -ArgumentList '--background' -PassThru
Start-Sleep 6
$sess = (Get-Content (Join-Path $cfg 'session')) -split ' '
$base = "http://127.0.0.1:$($sess[0])"
$h = @{ 'X-Athan-Token' = $sess[1] }
Check 'Lokale API antwortet' ((Invoke-RestMethod "$base/api/ping") -eq 'athan')
$st = Invoke-RestMethod "$base/api/state" -Headers $h
Check 'Einstellungen geladen' ($st.settings.location.name -eq 'Testort')
$blocked = $false
try { Invoke-RestMethod "$base/api/state" | Out-Null } catch { $blocked = $true }
Check 'API ohne Token gesperrt' $blocked
$ui = Invoke-WebRequest "$base/" -UseBasicParsing
Check 'Oberfläche ausgeliefert' ($ui.Content -match 'athan-desktop')

$wait = [Math]::Max(0, ($f.at - [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()) / 1000) + 25
Write-Host "Warte $([int]$wait) s bis nach dem Gebet …"
Start-Sleep $wait
$st = Invoke-RestMethod "$base/api/status" -Headers $h
$log = Get-Content (Join-Path $env:LOCALAPPDATA 'Athan\athan.log') -Raw
Write-Host "Audiogeräte: $((Get-CimInstance Win32_SoundDevice | ForEach-Object Name) -join ', ')"
Write-Host '---- athan.log ----'; Write-Host $log; Write-Host '-------------------'
Check 'Tray-Symbol angelegt' ($log -match 'Tray-Symbol bereit')
Check 'Athan-Aufnahme heruntergeladen' ($log -match 'Aufnahme makkah_mulla geladen')
Check 'Gebet ausgelöst' ($log -match '\(athan\)')
Check 'Benachrichtigung angezeigt' ($log -match 'Benachrichtigung angezeigt: Zeit für')
Check 'Athan spielt' ($log -match 'Athan spielt: makkah')
Check 'Status meldet laufenden Athan' ($null -ne $st.playing)
Invoke-RestMethod "$base/api/stop" -Method Post -Headers $h | Out-Null
Check 'Stopp funktioniert' (Wait-For { $null -eq (Playing) } 10)

# „1 Vers“: Athan endet an der Atempause (makkah_mulla: 27,7 s)
$short = @{
  location = @{ name = 'Testort'; lat = 25; lon = $f.lon; tz = 'UTC' }
  calc = @{ method = 'MWL' }; voice = 'makkah_mulla'; fajrVoice = 'auto'; volume = 0.8; pre = 0; clock = '24'; athanLength = 'short'
  modes = @{ fajr = 'athan'; sunrise = 'off'; dhuhr = 'athan'; asr = 'athan'; maghrib = 'athan'; isha = 'athan' }
} | ConvertTo-Json -Depth 5
Invoke-RestMethod "$base/api/settings" -Method Put -Headers $h -ContentType 'application/json' -Body $short | Out-Null
Invoke-RestMethod "$base/api/test-athan" -Method Post -Headers $h | Out-Null
Check '1 Vers: kurzer Athan' (Wait-Log 'gekürzt \(1 Vers\) bis 27\.7 s').Success
Check 'Kurzer Athan läuft' ((Playing).kind -eq 'athan')
$t0 = Get-Date
$dua = (Wait-Log 'Dua nach dem Athan spielt' 60).Success -and (Wait-For { (Playing).kind -eq 'dua' } 5)
$sec = [int]((Get-Date) - $t0).TotalSeconds
Check "Nach dem Athan: die Dua spielt (nach $sec s)" ($dua -and $sec -ge 20)
Check 'Nach der Dua ist Schluss' (Wait-For { $null -eq (Playing) } 60)

# „2 Verse“: länger als „1 Vers“, aber nicht der ganze Athan
Invoke-RestMethod "$base/api/settings" -Method Put -Headers $h -ContentType 'application/json' -Body ($short -replace '"short"', '"medium"') | Out-Null
Invoke-RestMethod "$base/api/test-athan" -Method Post -Headers $h | Out-Null
$m = Wait-Log 'gekürzt \(2 Verse\) bis ([\d.]+) s'
Check '2 Verse: mittlerer Athan' ($m.Success -and [double]::Parse($m.Groups[1].Value, [cultureinfo]::InvariantCulture) -gt 35)
Invoke-RestMethod "$base/api/stop" -Method Post -Headers $h | Out-Null
Start-Sleep 3
Check 'Gestoppt: keine Dua danach' ($null -eq (Invoke-RestMethod "$base/api/status" -Headers $h).playing)
$u = Invoke-RestMethod "$base/api/update" -Headers $h
Check "Update-Abfrage (neueste: $($u.latest))" ($null -ne $u.newer)

# Doppelklick auf das Symbol neben der Uhr (Pfeil nach oben): genau ein Fenster
Add-Type @'
using System; using System.Text; using System.Collections.Generic; using System.Runtime.InteropServices;
public static class Win {
  delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr FindWindowW(string c, string t);
  [DllImport("user32.dll")] static extern bool PostMessageW(IntPtr h, uint m, IntPtr w, IntPtr l);
  [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc p, IntPtr l);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassNameW(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowTextW(IntPtr h, StringBuilder s, int n);
  public static bool DoubleClick() {
    IntPtr h = FindWindowW("AthanTrayWindow", "Athan");
    if (h == IntPtr.Zero) return false;
    foreach (int m in new[] { 0x0201, 0x0202, 0x0203, 0x0202 }) { PostMessageW(h, 0x8001, IntPtr.Zero, (IntPtr)m); System.Threading.Thread.Sleep(60); }
    return true;
  }
  public static string[] Windows() { // alle sichtbaren Athan-Fenster
    var r = new List<string>();
    EnumWindows((h, l) => {
      if (!IsWindowVisible(h)) return true;
      var c = new StringBuilder(64); GetClassNameW(h, c, 64);
      if (c.ToString() != "Chrome_WidgetWin_1") return true;
      var t = new StringBuilder(256); GetWindowTextW(h, t, 256);
      if (t.ToString().StartsWith("Athan") || t.ToString().StartsWith("127.0.0.1")) r.Add(t.ToString());
      return true;
    }, IntPtr.Zero);
    return r.ToArray();
  }
}
'@
Stop-Process -Name msedge -Force -ErrorAction SilentlyContinue
Start-Sleep 3
$before = @([Win]::Windows()).Count
Check 'Symbol neben der Uhr erreichbar' ([Win]::DoubleClick())
Start-Sleep 15
$w = @([Win]::Windows())
Check "Doppelklick öffnet genau ein Fenster (vorher $before, jetzt $($w.Count): $($w -join ' | '))" ($before -eq 0 -and $w.Count -eq 1)
Check 'Fenstertitel „Athan – …“' ($w[0] -like 'Athan*')
[Win]::DoubleClick() | Out-Null
Start-Sleep 4
Check 'Noch ein Doppelklick: weiterhin eins' (@([Win]::Windows()).Count -eq 1)

# Nur eine Instanz: ein zweiter Start zeigt nur das Fenster der laufenden App und beendet sich (sonst käme jeder Athan doppelt)
$p2 = Start-Process $exe -ArgumentList '--background' -PassThru
Start-Sleep 5
Check 'Zweiter Start: nur eine Instanz' ($p2.HasExited)

# Neustart kurz nach dem Gebet (z. B. Update): derselbe Athan kommt nicht noch einmal
$logPath = Join-Path $env:LOCALAPPDATA 'Athan\athan.log'
$n1 = ([regex]::Matches((Get-Content $logPath -Raw), ' um \d\d:\d\d \(athan\)')).Count
Stop-Process -Id $proc.Id -Force -ErrorAction SilentlyContinue
Start-Sleep 2
$proc = Start-Process $exe -ArgumentList '--background' -PassThru
Start-Sleep 7
$sess = (Get-Content (Join-Path $cfg 'session')) -split ' '
$base = "http://127.0.0.1:$($sess[0])"
$h = @{ 'X-Athan-Token' = $sess[1] }
$n2 = ([regex]::Matches((Get-Content $logPath -Raw), ' um \d\d:\d\d \(athan\)')).Count
Check 'Neustart: Gebet nicht doppelt' ($n1 -ge 1 -and $n2 -eq $n1)
Check 'Neustart: altes Fenster geschlossen' (@([Win]::Windows()).Count -eq 0)

# Ramadan: Laterne als Symbol – auch bei den Verknüpfungen, danach wieder der Achtstern
$lnk = Join-Path ([Environment]::GetFolderPath('Desktop')) 'Athan.lnk'
$icon = { (New-Object -ComObject WScript.Shell).CreateShortcut($lnk).IconLocation }
foreach ($ram in '13', '') {
  Stop-Process -Id $proc.Id -Force -ErrorAction SilentlyContinue
  Start-Sleep 2
  $env:ATHAN_TEST_RAMADAN = $ram
  $proc = Start-Process $exe -ArgumentList '--background' -PassThru
  Start-Sleep 7
  $now = & $icon
  if ($ram) {
    Check "Ramadan: Verknüpfung mit Laterne ($now)" ($now -like '*athan-ramadan.ico*')
    Check 'Ramadan: Symbol neben der Uhr' ((Get-Content $logPath -Raw) -match 'Symbol: Ramadan-Laterne')
  } else { Check "Nach Ramadan: wieder das normale Symbol ($now)" ($now -notlike '*ramadan*') }
}
$target = (New-Object -ComObject WScript.Shell).CreateShortcut($lnk).TargetPath
Check "Verknüpfung startet weiter Athan ($target)" ($target -like '*Athan.exe')
$sess = (Get-Content (Join-Path $cfg 'session')) -split ' '
$base = "http://127.0.0.1:$($sess[0])"
$h = @{ 'X-Athan-Token' = $sess[1] }

# Sichtprüfung: Oberfläche mit Berlin als Ort im Edge-Fenster fotografieren
$berlin = @{
  location = @{ name = 'Berlin'; region = 'Berlin'; country = 'Deutschland'; cc = 'DE'; lat = 52.52; lon = 13.405; tz = 'Europe/Berlin' }
  calc = @{ method = 'MWL'; asr = 'standard'; highLat = 'angle' }; voice = 'makkah_mulla'; fajrVoice = 'auto'; volume = 0.8; pre = 0; clock = '24'
  modes = @{ fajr = 'athan'; sunrise = 'off'; dhuhr = 'athan'; asr = 'athan'; maghrib = 'athan'; isha = 'athan' }
} | ConvertTo-Json -Depth 5
Invoke-RestMethod "$base/api/settings" -Method Put -Headers $h -ContentType 'application/json' -Body $berlin | Out-Null
try { node tests/windows-shots.mjs $base } catch { Write-Host "Screenshots nicht möglich: $_" }

Stop-Process -Id $proc.Id -Force -ErrorAction SilentlyContinue
Start-Sleep 1
$p = Start-Process msiexec -ArgumentList "/x `"$msi`" /qn" -Wait -PassThru
Check 'Deinstallation' ($p.ExitCode -eq 0)
Check 'Programm entfernt' (-not (Test-Path $exe))
Check 'Autostart entfernt' ($null -eq (Get-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run' -ErrorAction SilentlyContinue).Athan)
if ($script:fail) {
  Write-Host '::group::Protokoll'; Get-Content (Join-Path $env:LOCALAPPDATA 'Athan\athan.log') -ErrorAction SilentlyContinue | Select-Object -Last 80; Write-Host '::endgroup::'
  Write-Host "$($script:fail.Count) Prüfung(en) fehlgeschlagen: $($script:fail -join ' | ')"
  exit 1
}
Write-Host 'Windows-App: alle Prüfungen bestanden'
