# Install tests in Windows Sandbox

Windows Sandbox is a throwaway copy of Windows built into Windows 11 Pro. Everything in it is wiped when it closes, so it's a true "PC that has never seen Zero+".

`run-sandbox.ps1` starts it with no network, shares the installers with it, and runs `inside.ps1`, which checks:

- **Fresh install:** the installer finishes silently, the right version is installed, the Start menu shortcut and the Installed apps entry are right.
- **First start:** the window opens, the data folder is created, nothing is written to errors.log.
- **Uninstall:** the program, shortcut and Installed apps entry are removed (settings are kept on purpose, in case you reinstall).
- **Upgrade:** the previous release is installed and given some settings, then the new version is installed over it, exactly as the in-app updater does. The version changes, settings are kept, there's only one Zero+ in Installed apps, and the new version starts with no errors.

Screenshots of the first start and the upgraded app are saved with the results.

## Switch Windows Sandbox on (once)

Run this in PowerShell **as administrator**, then restart the PC:

```powershell
Enable-WindowsOptionalFeature -Online -FeatureName Containers-DisposableClientVM -All
```

(Or: Start → "Turn Windows features on or off" → tick **Windows Sandbox** → OK → restart.)

## Run it

In the `meshdeck` folder, after building the installer:

```powershell
.\test\sandbox\run-sandbox.ps1
```

It tests `release\ZeroPlus-Setup-<version>.exe` against the newest earlier release in `deploy\`. Use `-New` and `-Previous` to pick versions. A Sandbox window appears for a minute or two while it runs; it closes by itself.

The SmartScreen "Windows protected your PC" warning isn't checked here: it only appears for files downloaded through a browser, and the Sandbox has no network during the test.
