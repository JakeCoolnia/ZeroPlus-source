# Zero+

> **Just want the app?** Download it from **[github.com/JakeCoolnia/ZeroPlus](https://github.com/JakeCoolnia/ZeroPlus/releases/latest)**. This repository is the source code, under the [GPL-3.0 licence](LICENSE).

A dark-themed Windows desktop app for managing an eero mesh network: overview, internet, eeros, devices, profiles, signal and activity, plus Wi‑Fi, guest, advanced, reservations & ports, updates & admins, troubleshooting and app settings.

Built with Electron, React and Vite.

## Run it

```powershell
npm install
npm run dev        # desktop app with hot reload
npm run dev:web    # browser-only preview at http://127.0.0.1:5173 (demo mode only)
```

## Sign in

eero accounts don’t have passwords. You sign in the way the eero mobile app does:

1. Enter the phone number or email on your eero account.
2. eero texts or emails you a 6‑digit code.
3. Enter the code. With **Keep me signed in** checked, Zero+ saves the session encrypted with Windows DPAPI (`safeStorage`) in the app data folder, so you only do this once.

**Explore with a demo network** loads a realistic sample network. You can try every screen and save there without an eero account.

## How it talks to eero

eero has no official public API. Zero+ uses the same cloud API as the eero app (`https://api-user.e2ro.com/2.2/…`), as documented by community projects such as 343max/eero-client and schmittx/home-assistant-eero.

- Every call runs in the Electron main process (`electron/eero-client.cjs`). The page never sees your session token.
- Every endpoint is defined in one place: `src/lib/api.ts`.
- Settings marked **Beta** use endpoints that haven’t been tested on a live network. If a change fails, **Settings → Troubleshooting → eero API log** shows the exact path and status code, so you can fix the path in `api.ts`.
- Content filters, ad blocking and usage history need an eero Plus subscription.

## Build the installer

```powershell
npm run dist
```

This type-checks, builds the page into `dist/`, and packages everything with electron-builder into `release/ZeroPlus-Setup-<version>.exe` (the unpacked app is in `release/win-unpacked/`). The first run downloads electron-builder’s NSIS and signing tools from GitHub.

- The installer lets you pick the folder, and adds Start menu and desktop shortcuts named **Zero+** (the program file is `ZeroPlus.exe`).
- Your sign-in and settings live in `%APPDATA%\Zero+` and survive reinstalls and uninstalls.
- The installer isn’t code-signed, so Windows SmartScreen shows “Windows protected your PC” the first time. Choose **More info → Run anyway**, or sign it with a code-signing certificate (`CSC_LINK` / `CSC_KEY_PASSWORD`). Smart App Control (Windows 11) blocks unsigned apps outright, with no Run anyway option; only code signing gets past it.
- To ship a new version, raise `version` in `package.json` and build again. Running the new installer updates the installed app in place.

## Release an update

Installed copies update themselves from the public GitHub repo [JakeCoolnia/ZeroPlus](https://github.com/JakeCoolnia/ZeroPlus/releases) (set in `build.publish` in `package.json`). They check at launch and every 4 hours, download in the background, and install on the next restart.

1. Raise `version` in `package.json` (for example `1.0.1`).
2. Run:

```powershell
npm run release
```

This builds the installer and publishes it as a GitHub release with `latest.yml` and the `.blockmap`. It needs a GitHub token with **Contents: read and write** on the repo, saved for your Windows user as `GH_TOKEN`:

```powershell
[Environment]::SetEnvironmentVariable('GH_TOKEN', '<token>', 'User')
```

Don’t reuse a version number: installed copies only update when the version on GitHub is higher.

## Project layout

```
electron/main.cjs         window, tray, IPC, updater, connection checks
electron/monitor.cjs      background alerts (internet, eeros, new devices, presence, data cap)
electron/icon.cjs         draws the app icon (PNG / ICO) in code
electron/eero-client.cjs  eero HTTP client: login/verify/refresh, request log
electron/store.cjs        encrypted session + preferences
electron/preload.cjs      safe bridge exposed as window.meshdeck
build/icon.ico            installer and program icon
src/lib/api.ts            every eero endpoint
src/lib/demo.ts           demo network that answers the same paths
src/state.tsx             app state, data hooks, actions
src/pages/                one file per sidebar page
```

Zero+ is an independent project and isn’t affiliated with eero or Amazon.

## Licence

Copyright © 2026 JakeCoolnia.

Zero+ is free software: you can redistribute it and/or modify it under the terms of the GNU General Public License as published by the Free Software Foundation, either version 3 of the License, or (at your option) any later version. It is distributed in the hope that it will be useful, but **without any warranty**; without even the implied warranty of merchantability or fitness for a particular purpose. See [LICENSE](LICENSE) for the full text.
