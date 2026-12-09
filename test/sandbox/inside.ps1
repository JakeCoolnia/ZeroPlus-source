# Runs INSIDE Windows Sandbox (a throwaway Windows that has never seen Zero+).
# Tests: fresh install, first start, upgrade from the previous release (keeping settings), and a
# clean uninstall. Results go to C:\results\results.json (a folder shared with your PC).
$ErrorActionPreference = 'Continue'
$in = 'C:\zeroplus-test'
$out = 'C:\results'
$log = Join-Path $out 'log.txt'
function Say($m) { "$((Get-Date).ToString('HH:mm:ss')) $m" | Tee-Object -FilePath $log -Append | Out-Null }
$results = [ordered]@{}
function Check($name, $ok, $detail) { $results[$name] = [ordered]@{ ok = [bool]$ok; detail = "$detail" }; Say "$(if ($ok) { 'PASS' } else { 'FAIL' })  $name  $detail" }

$cfg = Get-Content (Join-Path $in 'versions.json') -Raw | ConvertFrom-Json
$exe = "$env:LOCALAPPDATA\Programs\ZeroPlus\ZeroPlus.exe"
$data = "$env:APPDATA\Zero+"
$lnk = "$env:APPDATA\Microsoft\Windows\Start Menu\Programs\Zero+.lnk"
$uninstallKey = { Get-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*' -ErrorAction SilentlyContinue | Where-Object DisplayName -eq 'Zero+' }
# Run a local copy (Windows can refuse to start programs straight from the shared folder) and log why if it fails.
function Install($file) {
  try {
    $local = Join-Path $env:TEMP $file
    Copy-Item (Join-Path $in $file) $local -Force -ErrorAction Stop
    Unblock-File $local -ErrorAction SilentlyContinue
    $p = Start-Process $local -ArgumentList '/S' -PassThru -ErrorAction Stop
    $p.WaitForExit(300000) | Out-Null
    return $p.ExitCode
  } catch { Say "install error ($file): $($_.Exception.Message)"; return $null }
}
function StartApp { Start-Process $exe; $t = Get-Date; while (((Get-Date) - $t).TotalSeconds -lt 45) { $w = Get-Process ZeroPlus -ErrorAction SilentlyContinue | Where-Object MainWindowTitle; if ($w) { return $w }; Start-Sleep 1 }; return $null }
function StopApp { Get-Process ZeroPlus -ErrorAction SilentlyContinue | Stop-Process -Force; Start-Sleep 3 }
function Shot($name) {
  Add-Type -AssemblyName System.Windows.Forms, System.Drawing
  $b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
  $bmp = New-Object System.Drawing.Bitmap $b.Width, $b.Height
  $g = [System.Drawing.Graphics]::FromImage($bmp); $g.CopyFromScreen($b.Location, [System.Drawing.Point]::Empty, $b.Size)
  $bmp.Save((Join-Path $out "$name.png")); $g.Dispose(); $bmp.Dispose()
}

# Newer Windows Sandbox images start with Smart App Control on, which blocks any unsigned program,
# Zero+'s installer included ("An Application Control policy has blocked this file"). Most PCs have it
# off (it can only be on for clean installs), so the test turns it off in this throwaway Windows only.
$ci = 'HKLM:\SYSTEM\CurrentControlSet\Control\CI\Policy'
$sac = (Get-ItemProperty $ci -ErrorAction SilentlyContinue).VerifiedAndReputablePolicyState
if ($sac) { Set-ItemProperty $ci -Name VerifiedAndReputablePolicyState -Value 0 -Type DWord; & CiTool.exe --refresh --json | Out-Null; Start-Sleep 3 }
Say "Sandbox: Windows $([Environment]::OSVersion.Version), testing new $($cfg.new) and previous $($cfg.previous) (Smart App Control was $(if ($sac -eq 1) { 'on, turned off' } elseif ($sac -eq 2) { 'evaluating, turned off' } else { 'off' }))"
Check 'Clean machine: no Zero+ yet' (-not (Test-Path $exe) -and -not (Test-Path $data)) ''

# 1. Fresh install of the new version.
$code = Install $cfg.newFile
$v = if (Test-Path $exe) { (Get-Item $exe).VersionInfo.ProductVersion } else { 'missing' }
Check 'Fresh install: installer finishes silently' ($code -eq 0) "exit code $code"
Check 'Fresh install: the right version is installed' ($v -like "$($cfg.new)*") "installed $v"
Check 'Fresh install: Start menu shortcut points at Zero+' ((Test-Path $lnk) -and ((New-Object -ComObject WScript.Shell).CreateShortcut($lnk).TargetPath -eq $exe)) ''
Check 'Fresh install: listed in Installed apps' ((& $uninstallKey).DisplayVersion -eq $cfg.new) "$((& $uninstallKey).DisplayVersion)"
$w = StartApp
Start-Sleep 5; Shot 'fresh-first-start'
Check 'First start: the window opens' ($null -ne $w) "$($w.MainWindowTitle)"
Check 'First start: data folder created' (Test-Path $data) ''
$errs = if (Test-Path "$data\errors.log") { @(Get-Content "$data\errors.log").Count } else { 0 }
Check 'First start: no errors logged' ($errs -eq 0) "$errs entries"
if ($errs) { Copy-Item "$data\errors.log" (Join-Path $out 'errors-first-start.log') }
StopApp

# The installed app must refuse remote debugging (another program could drive it and its eero sign-in).
$p = Start-Process $exe -ArgumentList '--remote-debugging-port=9555' -PassThru
$exited = $p.WaitForExit(15000)
$open = $false; try { $open = [bool](Invoke-WebRequest 'http://127.0.0.1:9555/json/version' -UseBasicParsing -TimeoutSec 3) } catch { }
Check 'Security: refuses to start with remote debugging' ($exited -and -not $open) "exited $exited, debug port open $open"
StopApp

# 2. Clean uninstall (settings are kept on purpose, like most Windows apps).
$un = Get-ChildItem "$env:LOCALAPPDATA\Programs\ZeroPlus" -Filter 'Uninstall*.exe' -ErrorAction SilentlyContinue | Select-Object -First 1
if ($un) { $p = Start-Process $un.FullName -ArgumentList '/S' -PassThru; $p.WaitForExit(120000) | Out-Null }
$t = Get-Date; while ((Test-Path $exe) -and ((Get-Date) - $t).TotalSeconds -lt 60) { Start-Sleep 2 }
Check 'Uninstall: program removed' (-not (Test-Path $exe)) ''
Check 'Uninstall: Start menu shortcut removed' (-not (Test-Path $lnk)) ''
Check 'Uninstall: removed from Installed apps' ($null -eq (& $uninstallKey)) ''
Check 'Uninstall: settings folder kept for a reinstall' (Test-Path $data) ''
Remove-Item -Recurse -Force $data -ErrorAction SilentlyContinue

# 3. Upgrade: previous release first, with some settings, then the new version over it
#    (this is exactly what the in-app updater runs: the new installer, silently).
$code = Install $cfg.previousFile
$w = StartApp; Start-Sleep 4; StopApp
$prefsFile = "$data\prefs.json"
if (Test-Path $prefsFile) { $pr = Get-Content $prefsFile -Raw | ConvertFrom-Json; $pr | Add-Member -NotePropertyName theme -NotePropertyValue 'light' -Force; $pr | Add-Member -NotePropertyName planDown -NotePropertyValue 777 -Force; $pr | ConvertTo-Json -Depth 5 | Set-Content $prefsFile -Encoding utf8 }
Check "Upgrade: previous version $($cfg.previous) installed first" ((Get-Item $exe -ErrorAction SilentlyContinue).VersionInfo.ProductVersion -like "$($cfg.previous)*") ''
$code = Install $cfg.newFile
$v = (Get-Item $exe -ErrorAction SilentlyContinue).VersionInfo.ProductVersion
Check 'Upgrade: installs over the old version' ($code -eq 0 -and $v -like "$($cfg.new)*") "exit $code, now $v"
$pr = Get-Content $prefsFile -Raw -ErrorAction SilentlyContinue | ConvertFrom-Json
Check 'Upgrade: your settings are kept' ($pr.theme -eq 'light' -and $pr.planDown -eq 777) "theme $($pr.theme), plan $($pr.planDown)"
Check 'Upgrade: only one Zero+ in Installed apps' (@(& $uninstallKey).Count -eq 1) "$(@(& $uninstallKey).Count)"
# The test force-closes the old version, which it may log as a stopped helper: only count lines
# the new version writes, and keep the whole log with the results.
$before = if (Test-Path "$data\errors.log") { @(Get-Content "$data\errors.log").Count } else { 0 }
$w = StartApp; Start-Sleep 5; Shot 'after-upgrade'
Check 'Upgrade: the new version starts' ($null -ne $w) ''
$all = if (Test-Path "$data\errors.log") { @(Get-Content "$data\errors.log") } else { @() }
$errs = $all.Count - $before
Check 'Upgrade: no errors logged by the new version' ($errs -eq 0) "$errs new entries ($before from the old version)"
if ($all.Count) { Copy-Item "$data\errors.log" (Join-Path $out 'errors-after-upgrade.log') }
StopApp

$results | ConvertTo-Json -Depth 4 | Set-Content (Join-Path $out 'results.json') -Encoding utf8
Say 'DONE'
