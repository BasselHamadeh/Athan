# Update wie zu Hause (auf echtem Windows): Die alte Version läuft, die neue MSI wird doppelgeklickt.
# Erwartet: keine Rückfrage, kein Neustart – danach läuft nur noch die neue Version, mit einem Fenster und einem Symbol.
param([Parameter(Mandatory)][string]$Version, [string[]]$From = @('1.10.8', '1.10.1'))
$ErrorActionPreference = 'Stop'
$script:fail = @()
function Check($name, $cond) { if ($cond) { Write-Host "OK   $name" } else { Write-Host "FAIL $name"; Write-Host "::error title=Windows-Prüfung::$name"; $script:fail += $name } }
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
function Shot($name) { # Bildschirmfoto als Datei ins Artefakt, auf Zweigen auch als Base64 ins zugeklappte Log
  try {
    $b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
    $bmp = New-Object System.Drawing.Bitmap $b.Width, $b.Height
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $g.CopyFromScreen($b.Location, [System.Drawing.Point]::Empty, $b.Size)
    $ms = New-Object System.IO.MemoryStream
    $bmp.Save($ms, [System.Drawing.Imaging.ImageFormat]::Jpeg)
    $g.Dispose(); $bmp.Dispose()
    New-Item -ItemType Directory -Force bilder | Out-Null
    [IO.File]::WriteAllBytes((Join-Path (Get-Location).Path "bilder\$name.jpg"), $ms.ToArray())
    if ($env:GITHUB_REF -eq 'refs/heads/main') { return }
    $t = [Convert]::ToBase64String($ms.ToArray())
    Write-Host "::group::Bild $name"
    Write-Host "SHOT-BEGIN $name"
    for ($i = 0; $i -lt $t.Length; $i += 4000) { Write-Host "SHOT $($t.Substring($i, [Math]::Min(4000, $t.Length - $i)))" }
    Write-Host "SHOT-END $name"
    Write-Host '::endgroup::'
  } catch { Write-Host "Kein Bildschirmfoto: $_" }
}
Add-Type @'
using System; using System.Text; using System.Collections.Generic; using System.Runtime.InteropServices;
public static class UpdWin {
  delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc p, IntPtr l);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassNameW(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowTextW(IntPtr h, StringBuilder s, int n);
  public static string[] Windows() { // sichtbare Athan-Fenster (alt: „Isha in 1:42 – Athan“, neu: „Athan – Isha in 1:42“)
    var r = new List<string>();
    EnumWindows((h, l) => {
      if (!IsWindowVisible(h)) return true;
      var c = new StringBuilder(64); GetClassNameW(h, c, 64);
      if (c.ToString() != "Chrome_WidgetWin_1") return true;
      var t = new StringBuilder(256); GetWindowTextW(h, t, 256);
      if (t.ToString().Contains("Athan") || t.ToString().StartsWith("127.0.0.1")) r.Add(t.ToString());
      return true;
    }, IntPtr.Zero);
    return r.ToArray();
  }
  public static bool InFront() { // liegt das Athan-Fenster vor dem Terminal? (EnumWindows liefert von vorn nach hinten)
    int athan = -1, term = 9999, i = 0;
    EnumWindows((h, l) => {
      if (!IsWindowVisible(h)) return true;
      var c = new StringBuilder(64); GetClassNameW(h, c, 64);
      var t = new StringBuilder(256); GetWindowTextW(h, t, 256);
      if (athan < 0 && c.ToString() == "Chrome_WidgetWin_1" && t.ToString().StartsWith("Athan")) athan = i;
      if (term == 9999 && (c.ToString() == "CASCADIA_HOSTING_WINDOW_CLASS" || c.ToString() == "ConsoleWindowClass")) term = i;
      i++; return true;
    }, IntPtr.Zero);
    return athan >= 0 && athan < term;
  }
}
'@
$cfg = Join-Path $env:APPDATA 'Athan'
$exe = Join-Path $env:LOCALAPPDATA 'Programs\Athan\Athan.exe'
$run = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run'
$lnk = @((Join-Path ([Environment]::GetFolderPath('Desktop')) 'Athan.lnk'), (Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs\Athan.lnk'))
function Session { $s = (Get-Content (Join-Path $cfg 'session')) -split ' '; @{ url = "http://127.0.0.1:$($s[0])"; h = @{ 'X-Athan-Token' = $s[1] } } }
function Running { try { $s = Session; (Invoke-RestMethod "$($s.url)/api/state" -Headers $s.h -TimeoutSec 5).version } catch { '' } } # Version der laufenden App
function Entries { # Athan in der App-Liste von Windows (Versionen)
  foreach ($root in 'HKCU:\Software', 'HKLM:\Software', 'HKLM:\Software\WOW6432Node') {
    foreach ($k in @(Get-ChildItem "$root\Microsoft\Windows\CurrentVersion\Uninstall" -ErrorAction SilentlyContinue)) {
      if ($k.GetValue('DisplayName') -eq 'Athan') { $k.GetValue('DisplayVersion') }
    }
  }
}
function Products { # dasselbe aus Sicht des Windows Installers
  $wi = New-Object -ComObject WindowsInstaller.Installer
  foreach ($c in $wi.GetType().InvokeMember('RelatedProducts', 'GetProperty', $null, $wi, @('{6B1D3A54-2F0E-4C8B-9A61-7E35C2D4A9F1}'))) {
    $wi.GetType().InvokeMember('ProductInfo', 'GetProperty', $null, $wi, @($c, 'VersionString'))
  }
}
function Quit { Get-Process Athan -ErrorAction SilentlyContinue | Stop-Process -Force; Start-Sleep 2 }

$msi = Resolve-Path "dist/Athan-Setup-$Version.msi"
New-Item -ItemType Directory -Force $cfg | Out-Null
foreach ($v in $From) {
  Write-Host "=== $v → $Version"
  $old = Join-Path $env:TEMP "Athan-Setup-$v.msi"
  Invoke-WebRequest "https://github.com/BasselHamadeh/Athan/releases/download/v$v/Athan-Setup-$v.msi" -OutFile $old -UseBasicParsing
  [IO.File]::WriteAllText((Join-Path $cfg 'settings.json'), '{"location":{"name":"Berlin","lat":52.52,"lon":13.405,"tz":"Europe/Berlin"},"calc":{"method":"MWL"},"voice":"makkah_mulla","volume":0.5,"modes":{}}')
  $p = Start-Process msiexec -ArgumentList "/i `"$old`" /qn" -Wait -PassThru
  $o = Start-Process $exe -PassThru
  Start-Sleep 12
  Check "Alte Version läuft ($(Running))" ($p.ExitCode -eq 0 -and (Running) -eq $v)
  # Doppelklick auf die neue MSI (mit Oberfläche)
  $m = Start-Process msiexec -ArgumentList "/i `"$msi`" /l*v update.log" -PassThru
  for ($i = 0; $i -lt 30 -and -not $m.HasExited; $i++) { Start-Sleep 2 }
  Check "Installiert ohne Rückfrage (Code $(if ($m.HasExited) { $m.ExitCode }))" ($m.HasExited -and $m.ExitCode -in 0, 3010)
  if (-not $m.HasExited) { Shot "rueckfrage-$v"; Stop-Process -Id $m.Id -Force -ErrorAction SilentlyContinue }
  Start-Sleep 14
  Check "Alte Version hat sich beendet" $o.HasExited
  Check "Es läuft nur noch die neue ($(Running))" ((Running) -eq $Version -and @(Get-Process Athan -ErrorAction SilentlyContinue).Count -eq 1)
  Check "Programmdatei ist neu ($((Get-Item $exe -ErrorAction SilentlyContinue).VersionInfo.FileVersion))" ((Get-Item $exe -ErrorAction SilentlyContinue).VersionInfo.FileVersion -like "$Version*")
  $w = @([UpdWin]::Windows())
  Check "Ein Fenster ($($w -join ' | '))" ($w.Count -eq 1)
  Check 'Fenster liegt vorn' ([UpdWin]::InFront())
  $e = @(Entries); $r = @(Products)
  Check "Ein Eintrag in der App-Liste ($($e -join ', ') / Installer: $($r -join ', '))" ($e.Count -eq 1 -and $e[0] -eq $Version -and $r.Count -eq 1 -and $r[0] -eq $Version)
  Check 'Verknüpfungen und Autostart noch da' (@($lnk | Where-Object { Test-Path $_ }).Count -eq 2 -and (Get-ItemProperty $run).Athan -like '*Athan.exe*--background')
  Shot "fertig-$v"
  if ($script:fail) { Get-Content update.log -Encoding Unicode | Select-String 'RESTART MANAGER|FilesInUse|In Use|Return value 3|eboot|LaunchAthan|RemoveExisting|Athan\.exe' | Select-Object -Last 60 | ForEach-Object { $_.Line } }
  # Deinstallieren, während Athan läuft: Windows schließt es
  $n = Get-Process Athan -ErrorAction SilentlyContinue | Select-Object -First 1
  $p = Start-Process msiexec -ArgumentList "/x `"$msi`" /qn /l*v update.log" -Wait -PassThru
  Start-Sleep 2
  Check "Deinstalliert bei laufender App (Code $($p.ExitCode)): beendet, alles weg" ($p.ExitCode -eq 0 -and $n.HasExited -and -not (Test-Path $exe) -and @(Entries).Count -eq 0 -and @(Products).Count -eq 0 -and @($lnk | Where-Object { Test-Path $_ }).Count -eq 0)
  if (-not $n.HasExited) { Get-Content update.log -Encoding Unicode | Select-String 'RESTART MANAGER|In Use|eboot|Athan\.exe' | Select-Object -Last 30 | ForEach-Object { $_.Line } }
  Quit
}

# Autostart abgeschaltet: bleibt aus, auch wenn das Installationsprogramm ihn wieder einträgt
Start-Process msiexec -ArgumentList "/i `"$msi`" /qn" -Wait
Start-Process $exe -ArgumentList '--background'
Start-Sleep 6
$s = Session
Invoke-RestMethod "$($s.url)/api/autostart" -Method Post -Headers $s.h -ContentType 'application/json' -Body '{"enabled":false}' | Out-Null
Check 'Autostart aus' ($null -eq (Get-ItemProperty $run -ErrorAction SilentlyContinue).Athan)
Set-ItemProperty $run -Name Athan -Value "`"$exe`" --background"
$o = @(Get-Process Athan)[0]
Start-Process $exe -ArgumentList '--installed'
Start-Sleep 12
Check 'Nach einem Update weiterhin aus' ($o.HasExited -and (Running) -eq $Version -and $null -eq (Get-ItemProperty $run -ErrorAction SilentlyContinue).Athan)
Quit
Start-Process msiexec -ArgumentList "/x `"$msi`" /qn" -Wait
Get-Process msedge -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
Start-Sleep 2
Remove-Item $cfg, (Join-Path $env:LOCALAPPDATA 'Athan') -Recurse -Force -ErrorAction SilentlyContinue
if ($script:fail) { Write-Host "$($script:fail.Count) Prüfung(en) fehlgeschlagen: $($script:fail -join ' | ')"; exit 1 }
Write-Host 'Update: alle Prüfungen bestanden'
