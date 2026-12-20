# Changelog

All notable changes to Zero+ are listed here. Versions follow [semantic versioning](https://semver.org/). Download any version from the [Releases page](https://github.com/JakeCoolnia/ZeroPlus/releases); installed copies update themselves.

## [1.4.7] - 2026-12-20

### Changed
- ⚡ **Big networks**: the device list draws only the rows near the visible part of the page (over 120 devices) and fills in the rest as you scroll, with spacer rows keeping the scroll bar true to the full list. Screen readers get the full row count (`aria-rowcount`/`aria-rowindex`). Smaller lists are drawn in full as before.
- The Devices and Account pages load on demand like the other pages, so less code is read at startup. Measured: no change to how fast the signed-in Overview appears (about 400 ms either way). The sign-in page stays built in, since loading it on demand made it about 300 ms slower to appear.

### Fixed
- Light theme: primary buttons darken on hover instead of lightening, which dropped their white text below 4.5:1 contrast (found by the accessibility check).

### Internal
- `npm run coverage`: one coverage report (unit, end-to-end and fake eero tests) of `src/` and `electron/`, through `NODE_V8_COVERAGE` for the background process and DevTools for each window.
- The background process (`electron/*.cjs`) is type-checked from JSDoc (`tsconfig.electron.json`), as part of `npm run build`, `npm run typecheck` and CI.
- The soak test takes heap snapshots of the background process halfway and at the end, lists what grew (`test/soak/heap-diff.mjs`), and tracks its JavaScript memory minute by minute.

## [1.4.6] - 2026-12-18

### Added
- 🔔 **Buttons on "New device joined" alerts**: **Pause it** pauses the device through eero straight away (the confirming alert has **Unpause**), and **Show device** opens Zero+ on that device's panel. Both go into the bell's alert history.
- 🔁 **Scheduled restart** on the eeros page: restart the whole network every day or on one weekday, at a time you pick (off by default). A heads-up alert 5 minutes before has **Skip this time**, and the card has **Skip next restart**. Zero+ follows the eeros until all are back and says how long it took, or names an eero still offline after 15 minutes. It's skipped while an eeroOS update installs, if it would be more than 30 minutes late (PC asleep, Zero+ closed), and never runs twice in a day. "eero offline", "internet down" and arrive/leave alerts wait while it runs. The last 10 restarts are kept.

### Changed
- 📝 Devices with a note show a note icon in the device list (the note shows on hover and is read out by screen readers). The demo network starts with one note.
- The thank-you card now opens every update's pop-up, with the download count brought up to date each release (200 installer downloads).
- Electron 45.8.2 (Chromium security fixes), lucide-react 1.94, TypeScript 7.1, Vite 8.4.4 and oxlint 1.98. `semver` is pinned to 7.8.6 (fixes a ReDoS advisory in `electron-updater`'s copy).

## [1.4.5] - 2026-12-09

### Changed
- ♿ **Accessibility**: icon-only buttons are named by their tooltip, drop-downs by their setting's title, charts get a spoken summary (range and latest value) and signal meters say "Signal: 3 of 4 bars". Small grey text meets WCAG AA contrast (4.5:1) in the dark, OLED and light themes. An axe-core check of every page, overlay and the quick view now runs with the end-to-end tests.
- The tray quick view is taller (670 px, still capped to the screen), so it rarely scrolls.
- "Who's home" on the Overview is a one-line tip until a phone is watched, instead of an empty card.
- Demo mode says its eeroOS update is sped up, so the estimate matches the demo history.
- Electron 45.6.1 (Chromium security fixes), Vite 8.4.1 and other build tools updated.

### Security
- The installed app exits if it's started with `--remote-debugging-port`, `--remote-debugging-pipe` or `--remote-debugging-address`, which would let another program on the PC drive it. Test copies (their own `ZEROPLUS_DATA_DIR`) and development builds still allow them.

### Fixed
- Panels opened with the mouse (such as a device's panel) no longer show the keyboard focus outline on their first control.

### Internal
- `electron/main.cjs` split into `quick-view.cjs`, `updater.cjs` and `netcheck.cjs`; the troubleshooting guides moved to `troubleshooting-guides.tsx`. No lint warnings.

## [1.4.4] - 2026-12-05

### Added
- 📈 **eeroOS update progress**: after **Install now**, or when eero starts an automatic overnight update (spotted from `last_update_started`), Zero+'s background process follows each eero (downloading and installing, restarting, back on the new version), checking every 10 seconds. An overall bar and time left use the median of this network's past update durations from eero's update history. Shown on the Updates page, as an Overview banner and in the tray quick view. It keeps going with the window closed and after sleep or a restart (`update-run.json`).
- ✅ **Finished / didn't finish** notification (in the alert history too): "All 3 eeros are on 7.7.0. It took 9 min", or which eero didn't update, when eero lists it as incomplete or the update runs far past its usual time.
- 📝 **What's in an update**: eero's release notes with the download size pulled out, **Earlier versions** with their notes, and an **Update history** card (date, from → to, automatic or by hand, time taken, eeros that didn't update) with how long updates usually take.

### Changed
- "eero offline", "internet down" and arrive/leave alerts are held while an update runs and for 5 minutes after.
- The "eeroOS update ready" alert includes the first real change from eero's notes.
- The Install now confirmation gives this network's usual update time.
- Demo mode and the fake eero test server act out updates, including an eero that doesn't come back on the new version.

## [1.4.3] - 2026-12-04

### Added
- 📶 **Guest Wi‑Fi timer**: turn the guest network on for 1, 2, 4 or 8 hours or until 10 am (or set it to turn off later) from the Overview tile, Guest network settings and the tray quick view. Zero+'s background process turns it off on time, with the window closed and after sleep or a restart. Switching guest Wi‑Fi by hand (in Zero+ or the eero app), Undo or "Keep it on" ends the timer.
- 🔔 **Alert history**: a "From Zero+" tab in the bell lists every alert Zero+ raised (newest first, up to 300 or 30 days), with a count of new ones; alerts held back by quiet hours are listed and marked. Click one to open its page; "Clear history" empties it. Stored in `alerts.json`, removed by "Clear local data".
- 🌙 **Bedtime presets**: one click adds a school-night bedtime (Sun–Thu, 9 pm – 7 am) to a profile without schedules; the Schedules window also offers weekend (Fri–Sat, 11 pm – 8 am) and every-night (10 pm – 6 am) presets. Undo removes it.
- 📊 **Daily data alert** (eero Plus): pick a limit from 1 to 250 GB in a device's panel and get one alert a day when it passes it (checked every 30 minutes, counted from local midnight). Switch them all off in Settings → Application.

### Changed
- Open pages refresh as soon as a timed pause or guest timer ends in the background.
- The bell's tabs are now "From eero", "From Zero+" and "Alert settings".

## [1.4.2] - 2026-12-03

### Added
- ⏱️ **Timed pause**: pause a device or profile for 30 minutes, 1 hour, 2 hours or until 7 am from the device panel, the right-click menu, Profiles, Quick search (Ctrl+K, "1 h") and the tray quick view. A countdown shows the time left. Zero+'s background process resumes it on time, with the window closed and after sleep or a restart; resuming early (in Zero+ or the eero app) or Undo ends the timer.
- 📅 **Last 7 days** card on the Overview: internet drops and downtime, average speed against your plan, new devices, eero offline time and the top data user (eero Plus). Built from Zero+'s own records on your PC (eero offline times are now recorded too). Optional **weekly summary** notification on Monday mornings.
- 🐢 **Slow internet alert** when a speed test comes in under 25%, 50% (default) or 70% of your plan's download speed.
- ⬆️ **eeroOS update alert**, once per new version (checked every few hours).
- 📦 **winget** manifests and a submission guide (`build/winget.mjs`, `winget/README.md`).

### Changed
- The 7-day usage figure is fetched once, not on every refresh.

## [1.4.1] - 2026-12-02

### Changed
- 🖥️ **Graphics crash fallback**: if Zero+'s graphics (GPU) process crashes, which usually points to a graphics driver problem, graphics acceleration is switched off from the next start, with a desktop notification and an explanation in Settings → Application. Turning it back on clears the notice.
- 🔁 A crashed page reloads by itself (up to three times a minute, so it can't loop).
- 🧾 Native crashes of the graphics, page and helper processes are written to the error log (shown in Troubleshooting and the diagnostic report) with the reason and exit code.
- 💾 Crash dumps are kept in `%APPDATA%\Zero+\Crashpad`, never uploaded; ones older than 30 days, or beyond the newest 10, are deleted.

## [1.4.0] - 2026-12-01

### Added
- 🪟 **Tray quick view**: clicking the tray icon opens a small pop-up with internet status, eeros and devices online, devices new today, profile pause switches, the last speed test with **Run test**, and **Open Zero+**. It hides when you click away and is freed a minute later. Settings → Application → *Clicking the tray icon* switches back to opening the full window; the right-click menu also has *Quick view*.
- 🐞 **Report this problem** on sign-in errors: opens a bug report and copies the sign-in details (no email, number or codes).

### Changed
- 🔒 The diagnostic report and sign-in details hide email addresses and phone numbers automatically (dates, IPs, versions and error codes are kept). **Report a problem** first explains that GitHub issues are public. The bug form warns prominently not to post personal details.
- 🏷️ Every eero request now identifies as `ZeroPlus/<version> (Windows; unofficial)` instead of the eero iPhone app.
- ⌨️ Panels and dialogs keep Tab focus inside, return focus when closed, and only the top one answers Esc. Notifications remembers its last tab.

### Fixed
- 🖼️ Taskbar button and pins could show the Electron icon and open Electron on PCs that had run a development copy (a leftover shortcut shared Zero+'s Windows app id). Development and test copies now use their own id.

## [1.3.2] - 2026-12-01

### Fixed
- 🔑 **Email and mobile sign-in**: sign-in requests now match a community desktop client whose code sign-in is known to work (form body, an honest app name, the pending token only as eero's `s` cookie, no extra headers). Signed-in requests are unchanged.
- 🚪 **Getting stuck in the notifications panel**: side panels (notifications, device details and others) were drawn under Windows' window buttons, hiding their close button, and the strip above them was a window-drag area. They now open below the title bar, with a **Back** button, a **Close** button, click-outside-to-close everywhere, and Esc.

### Added
- 🌍 Country picker for mobile numbers, with a preview of the exact number eero will text.
- 📋 Sign-in errors show a short reference (eero's error code and HTTP status) and a **Copy sign-in details** link (no codes, tokens or full addresses).

### Changed
- 🔢 One code box that accepts any 4–10 digit code; pasting a code signs in straight away.
- 💬 Plain-English messages for wrong or expired codes, too many attempts, eero outages and addresses eero doesn't recognise (with a pointer to Sign in with Amazon).

## [1.3.1] - 2026-11-30

### Changed
- 🧱 Newer building blocks: React 19, Vite 8 (with the React plugin 6), TypeScript 7 and lucide icons 1.x, plus updated developer tools. Nothing changes in how Zero+ looks or works.

## [1.3.0] - 2026-11-30

### Added
- 🔑 **Sign in with Amazon** for eero accounts linked to Amazon, including Amazon two-step verification. Amazon's own page opens in a private, in-memory window; Zero+ never sees the password or codes. Also **sign in on eero's website** (account.eero.com).
- ☁️ **Offline banner** when eero's servers can't be reached, explaining whether it's the internet, the eero, this PC or eero's servers, while the last data stays on screen. The sidebar shows "Can't reach eero" and the top bar shows when data last arrived.
- 💾 Backups include device notes, the outage log and speed test history (merged on restore).
- 🗂️ "Keep history for" setting (30, 90 or 365 days) and "Clear data recorded on this PC".
- 🐞 **Report a problem** opens a prefilled GitHub bug report; the diagnostic report goes on the clipboard to check before pasting.
- 🖥️ Graphics acceleration switch.

### Changed
- 🔒 Electron 33 → 45, with fuses (no run-as-node, no NODE_OPTIONS or inspect flags, app files checked for tampering). Only English language files are installed, but Electron 45 itself is larger, so the install is about 40 MB bigger.
- 🧠 The window is let go after a minute in the tray (about 30% less memory); the background monitor keeps running. Starting hidden builds no window at all.
- ⚡ Last-known data appears at startup; pages load on demand (main bundle 566 KB → 329 KB); long charts are smoothed.
- 🌐 The window and the background monitor share recent eero answers (never older than your refresh setting), identical reads are merged, and busy or dropped requests are retried politely.
- 🔋 Checks pause during sleep and resume soon after waking; every 5 minutes on battery.
- 🔔 Bursts of three or more alerts are combined into one notification.

### Fixed
- 🔄 A read that started before a change could be reused after it, briefly showing the old state.

## [1.2.0] - 2026-11-29

### Added
- 🔍 **Quick search (Ctrl+K)** for devices, eeros, profiles, pages, settings and actions. Ctrl+R / F5 refreshes, Ctrl+, opens settings.
- ⏱️ **Automatic speed tests** every 6, 12 or 24 hours. Results are kept on this PC, with 30-day stats against your plan and a CSV report for your provider (speed tests and outages).
- 🕒 **Device timeline**: 7 days of online history per device, first and last seen.
- 📝 **Device notes**, searchable from the device list and quick search.
- 🖱️ **Right-click menus** on devices in the list and on the network map.
- ↩️ **Undo** on pause, resume, block, unblock and profile changes.
- 🌙 **Quiet hours** for desktop alerts, optionally still allowing "Internet is down".

### Changed
- 🔇 "Restart to update" installs silently and reopens Zero+, with no setup wizard.
- 🔴 The tray icon and taskbar button show a red dot while the internet is down or an eero is offline.
- 🪟 The window's size, position and maximised state are remembered.
- 🛡️ A crash on a page shows a Reload card, and an app-wide safety net catches anything else. Errors are saved to `errors.log` and included in the diagnostic report.
- ⚡ The notifications panel only builds its list while open.

### Fixed
- 🔔 Data-allowance and presence alerts ignored the master **Desktop alerts** switch.

## [1.1.0] - 2026-11-29

### Added
- 🎨 **Themes**: Dark, Light, OLED black or Match Windows, in Settings → Application → Appearance. The title bar follows the theme.
- 🌈 **Custom accent colour** with a colour picker. Zero+ adjusts it so text stays readable in every theme.
- ⏰ **Wake-on-LAN** for offline devices, from the device panel and the network map.
- 📉 **Internet outage log** on the Internet page: every drop, how long it lasted, monthly totals and a CSV export for your provider.
- 🗒️ **What's new window** after each update, grouped into New, Improved, Changed and Fixed. Reopen it from Settings → Application.

### Changed
- 🌐 "Internet is down" alerts now work even when eero's servers can't be reached. Zero+ checks public sites and pings your gateway eero instead.
- 🛡️ Robustness:
  - Settings, sign-in and logs are written atomically.
  - The background monitor recovers from disk errors.
  - Desktop alerts stay clickable.
  - Long-running checks stop when you leave the page.

## [1.0.3] - 2026-11-29

### Changed
- 📜 Zero+ is now free software under the GNU GPL v3.0 or later, with its full source code at [JakeCoolnia/ZeroPlus-source](https://github.com/JakeCoolnia/ZeroPlus-source).
- 🖥️ Settings → Application shows the licence and a project link, and the installed app includes `LICENSE.txt`.

## [1.0.2] - 2026-11-29

### Changed
- 🎨 Buttons, highlights and charts use the electric blue from the Zero+ bolt.
- 💿 The setup and uninstall wizards show the Zero+ logo and icon.
- 🏷️ The program and installer list JakeCoolnia as the publisher, with a copyright notice and a link to the GitHub page.

### Fixed
- 🧭 The developer copy of Zero+ no longer interferes with the installed app's Start menu shortcut.

## [1.0.1] - 2026-11-29

### Fixed
- 🩺 The "Internet is slow" troubleshooting guide shows your biggest data user by name instead of its MAC address.
- 📱 Cramped spacing above "Device type" and "Profile" in the device panel.

## [1.0.0] - 2026-11-29

First public release. 🎉

### Added
- 🏠 **Overview** with network health, speeds against your plan, top devices, who's home and one-click profile pausing.
- 📱 **Devices** with search, filters, sorting, grouping by eero, live speeds, pause and block, renaming, device types, profiles, IP reservations and "watch this device" presence alerts.
- 🗺️ **Network map** of every eero and device, colour-coded by signal, with filters, zoom and details.
- 👨‍👩‍👧 **Profiles** with pausing, schedules, content filters, and block and allow lists with bulk import.
- 📡 **eeros**: status, light and brightness, find my eero, rename, restart, placement test, ports and firmware history.
- 📶 **Signal** (coverage by room, weak devices, mesh backhaul, signal history) and 📊 **Activity** (usage by device, eero or profile, and an event log).
- 🌐 **Internet**: speed history, plan tracking and a monthly data allowance with alerts.
- ⚙️ **Settings** for Wi‑Fi (per-band security, QR codes), guest network, advanced network (every setting explained), reservations and port forwarding, updates and admins, backup and restore, account and app preferences.
- 🩺 **Troubleshooting**: health check, guided fixes for 8 common problems, eero diagnostics, light and reset guides.
- 🔔 **Desktop alerts** from the system tray for outages, offline eeros, new devices, arrivals and departures, and data allowance.
- 🔄 **Automatic updates** from GitHub Releases.
- 🧪 **Demo mode** to try everything without an eero account.

[1.0.3]: https://github.com/JakeCoolnia/ZeroPlus/releases/tag/v1.0.3
[1.0.2]: https://github.com/JakeCoolnia/ZeroPlus/releases/tag/v1.0.2
[1.0.1]: https://github.com/JakeCoolnia/ZeroPlus/releases/tag/v1.0.1
[1.0.0]: https://github.com/JakeCoolnia/ZeroPlus/releases/tag/v1.0.0
