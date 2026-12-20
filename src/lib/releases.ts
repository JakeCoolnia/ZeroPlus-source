/**
 * The in-app update catalog: what changed in each version, by category. Shown once after
 * Zero+ updates (for every version since the one you last saw) and any time from
 * Settings → Application → What's new. Keep it in step with CHANGELOG.md.
 */
export type ChangeKind = 'new' | 'improved' | 'fixed' | 'changed';
export interface Change { kind: ChangeKind; title: string; detail?: string }
export interface Release { version: string; date: string; headline: string; changes: Change[] }

export const KINDS: Record<ChangeKind, { label: string; emoji: string }> = {
  new: { label: 'New', emoji: '✨' },
  improved: { label: 'Improved', emoji: '🚀' },
  changed: { label: 'Changed', emoji: '🔄' },
  fixed: { label: 'Fixed', emoji: '🛠️' },
};
export const KIND_ORDER: ChangeKind[] = ['new', 'improved', 'changed', 'fixed'];

export const RELEASES: Release[] = [
  {
    version: '1.4.7',
    date: '2026-12-20',
    headline: 'Faster with big networks',
    changes: [
      { kind: 'improved', title: 'Faster with big networks', detail: 'The device list only draws the devices on screen and fills in the rest as you scroll, so networks with hundreds of devices open and scroll smoothly and use less memory.' },
      { kind: 'fixed', title: 'Easier to read buttons in the light theme', detail: 'Blue buttons no longer get lighter when you point at them in the light theme, which made their white text hard to read.' },
      { kind: 'improved', title: 'Better testing behind the scenes', detail: 'Every build now gets a report of which parts of Zero+ the tests reach, type checks for the background part of the app, and memory snapshots during the overnight test, so problems get caught sooner.' },
    ],
  },
  {
    version: '1.4.6',
    date: '2026-12-18',
    headline: 'Buttons on new-device alerts and a scheduled eero restart',
    changes: [
      { kind: 'new', title: 'Buttons on new-device alerts', detail: 'When a new device joins, its alert has Pause it and Show device buttons. Pause it turns its internet off straight away, and the alert that confirms it has an Unpause button in case it was yours.' },
      { kind: 'new', title: 'Scheduled restart', detail: 'Restart every eero each day or once a week at a time you pick, on the eeros page. Five minutes before, an alert lets you skip it. Zero+ follows the eeros until they’re all back and tells you how long it took, or which eero didn’t come back. It leaves your eeros alone while an eeroOS update installs.' },
      { kind: 'improved', title: 'Notes in the device list', detail: 'Devices you’ve written a note about show a small note icon in the device list. Point at it to read the note.' },
      { kind: 'improved', title: 'Security updates', detail: 'Built on Electron 45.8.2 with the latest Chromium security fixes, plus updated libraries.' },
    ],
  },
  {
    version: '1.4.5',
    date: '2026-12-09',
    headline: 'Easier to read, easier to use with a screen reader, and safer',
    changes: [
      { kind: 'improved', title: 'Works better with screen readers', detail: 'Every button, drop-down, chart and signal meter now has a name that screen readers read out, and small grey text is easier to read in the light and dark themes.' },
      { kind: 'improved', title: 'Taller quick view', detail: 'The tray quick view fits everything without scrolling on most screens.' },
      { kind: 'improved', title: 'Tidier Overview', detail: 'Until you watch a phone, “Who’s home” is a one-line tip instead of an empty card.' },
      { kind: 'improved', title: 'Security updates', detail: 'Built on the latest Electron 45 with Chromium security fixes. The installed app also refuses to start with remote debugging switches, so no other program on your PC can take control of it.' },
      { kind: 'fixed', title: 'No stray outline', detail: 'Opening a panel with the mouse no longer draws the keyboard focus outline inside it.' },
    ],
  },
  {
    version: '1.4.4',
    date: '2026-12-05',
    headline: 'eeroOS update progress and what’s in each update',
    changes: [
      { kind: 'new', title: 'Update progress', detail: 'When an eeroOS update installs, Zero+ shows each eero downloading, restarting and coming back on the new version, with an overall bar and the time left based on how long your past updates took. It’s on the Updates page, the Overview and the tray quick view, and works for updates eero installs by itself overnight too.' },
      { kind: 'new', title: 'Finished, or not', detail: 'Zero+ tells you when an update has finished on every eero, or which eero didn’t update, even with its window closed.' },
      { kind: 'new', title: 'What’s in an update', detail: 'The Updates page shows eero’s notes for the new version with its download size, earlier versions and their notes, and your network’s own update history: when each update installed, whether it was automatic, and how long it took.' },
      { kind: 'improved', title: 'Fewer false alarms during updates', detail: '“eero offline”, “internet down” and arrive/leave alerts wait while eeros restart for an update.' },
      { kind: 'improved', title: 'Better update alert and install estimate', detail: 'The “eeroOS update ready” alert now says what’s new, and Install now tells you how long updates usually take on your network.' },
    ],
  },
  {
    version: '1.4.3',
    date: '2026-12-04',
    headline: 'Guest Wi‑Fi timer, alert history and one-click bedtimes',
    changes: [
      { kind: 'new', title: 'Guest Wi‑Fi timer', detail: 'Turn the guest network on for 1, 2, 4 or 8 hours or until 10 am, from the Overview, Guest network settings or the tray quick view. Zero+ turns it off again by itself, even with its window closed or after a restart.' },
      { kind: 'new', title: 'Alert history', detail: 'The bell now has a “From Zero+” tab listing every alert Zero+ has sent you, with the time, including ones held back during quiet hours. Click one to open its page.' },
      { kind: 'new', title: 'One-click bedtime', detail: 'Add a school-night bedtime (Sun–Thu, 9 pm – 7 am) to a profile in one click, or pick weekend or every-night bedtimes in its Schedules.' },
      { kind: 'new', title: 'Daily data alert', detail: 'Choose a device and get an alert when it uses more than a set amount of data in a day (eero Plus). Set it in the device’s panel.' },
      { kind: 'improved', title: 'Pages update when a timer ends', detail: 'When a timed pause or guest timer ends in the background, open pages show the change straight away instead of at the next refresh.' },
    ],
  },
  {
    version: '1.4.2',
    date: '2026-12-03',
    headline: 'Timed pause, smarter alerts and your week at a glance',
    changes: [
      { kind: 'new', title: 'Pause for a while', detail: 'Pause a device or profile for 30 minutes, 1 hour, 2 hours or until 7 am, from its panel, the right-click menu, Profiles, Quick search (Ctrl+K) or the tray quick view. A countdown shows how long is left, and Zero+ turns the internet back on by itself, even with its window closed.' },
      { kind: 'new', title: 'Last 7 days', detail: 'A new card on the Overview sums up your week: internet drops, average speed against your plan, new devices, any eero that went offline and who used the most data. Optionally, a short summary arrives every Monday morning.' },
      { kind: 'new', title: 'Slow internet alert', detail: 'Get a desktop alert when a speed test comes in well below your plan (you choose how far below). Set your plan speeds on the Internet page to use it.' },
      { kind: 'new', title: 'eeroOS update alert', detail: 'Zero+ tells you once when a new eeroOS update is ready to install.' },
      { kind: 'improved', title: 'Install with winget', detail: 'Zero+ can now be listed in Windows’ own app installer, winget, which skips the “Windows protected your PC” warning.' },
    ],
  },
  {
    version: '1.4.1',
    date: '2026-12-02',
    headline: 'Steadier on PCs with graphics driver trouble',
    changes: [
      { kind: 'improved', title: 'Recovers from graphics crashes', detail: 'If Zero+’s graphics crash (usually a graphics driver problem), it now switches graphics acceleration off for the next start and tells you, instead of risking it again. Settings → Application explains what happened, and you can turn it back on once your driver is updated.' },
      { kind: 'improved', title: 'Pages recover by themselves', detail: 'If a page in Zero+ crashes, it reloads on its own.' },
      { kind: 'improved', title: 'Better crash reports', detail: 'Native crashes are now recorded in Troubleshooting and the diagnostic report, and crash files are kept on your PC (never uploaded) in case a problem needs a closer look.' },
    ],
  },
  {
    version: '1.4.0',
    date: '2026-12-01',
    headline: 'Quick view from the tray, and safer bug reports',
    changes: [
      { kind: 'new', title: 'Tray quick view', detail: 'Click the Zero+ icon in the system tray for a small pop-up: internet status, eeros and devices online, devices new today, pause or resume profiles, and run a speed test, without opening the full window. Prefer the old way? Settings → Application → Clicking the tray icon.' },
      { kind: 'improved', title: 'Safer bug reports', detail: 'The diagnostic report and sign-in details now hide email addresses and phone numbers automatically, and Report a problem reminds you that GitHub issues are public before anything is posted.' },
      { kind: 'new', title: 'Report a sign-in problem', detail: 'Sign-in errors now have a “Report this problem” link that opens a bug report with your sign-in details copied, without your email, number or codes.' },
      { kind: 'improved', title: 'Keyboard-friendly panels', detail: 'Tab stays inside an open panel or dialog, focus goes back where it was when you close it, and Notifications remembers which tab you used last.' },
      { kind: 'changed', title: 'Zero+ introduces itself honestly', detail: 'Zero+ now tells eero it’s “Zero+ for Windows” on every request, instead of using the eero iPhone app’s name.' },
      { kind: 'fixed', title: 'Taskbar and Start menu icon', detail: 'Zero+ could show an Electron icon on the taskbar, and pinning it opened Electron, on PCs that had also run a development copy. It now always uses its own icon and opens Zero+.' },
    ],
  },
  {
    version: '1.3.2',
    date: '2026-12-01',
    headline: 'Smoother email and mobile sign-in, and no more getting stuck in panels',
    changes: [
      { kind: 'fixed', title: 'Email and mobile sign-in', detail: 'Zero+ now asks eero for sign-in codes the same way other working desktop apps do, which fixes codes being refused or not arriving for some accounts.' },
      { kind: 'fixed', title: 'Notifications and other side panels', detail: 'Their close button was hidden under Windows’ own window buttons. Panels now open below the title bar, with a Back button at the top, a Close button at the bottom, and a click anywhere outside (or Esc) to close.' },
      { kind: 'improved', title: 'One box for your code', detail: 'Type or paste the code eero sends. Pasting signs you in straight away, and codes of any length eero uses are accepted.' },
      { kind: 'new', title: 'Country picker for mobile numbers', detail: 'Pick your country and type your number the way you normally would. Zero+ shows the exact number eero will text before it sends.' },
      { kind: 'improved', title: 'Clearer sign-in problems', detail: 'Wrong or expired codes, too many attempts, eero being down, or an address eero doesn’t know each get a plain explanation, with a short reference and “Copy sign-in details” for bug reports.' },
    ],
  },
  {
    version: '1.3.1',
    date: '2026-11-30',
    headline: 'Up-to-date building blocks',
    changes: [
      { kind: 'improved', title: 'Newer building blocks', detail: 'Zero+ now uses React 19, Vite 8 and TypeScript 7 under the hood. Nothing changes in how it looks or works, but it keeps Zero+ current, secure and easy to keep improving.' },
    ],
  },
  {
    version: '1.3.0',
    date: '2026-11-30',
    headline: 'Sign in with Amazon, and a lighter, faster, more secure Zero+',
    changes: [
      { kind: 'new', title: 'Sign in with Amazon', detail: 'For eero accounts linked to Amazon, including ones protected by two-step verification (codes from an authenticator app). Amazon’s own page opens in a private window, so Zero+ never sees your password or codes. You can also sign in on eero’s website.' },
      { kind: 'improved', title: 'Up-to-date security', detail: 'Zero+ now runs on the latest Electron (45), with current Chrome security fixes, and its program files are locked against tampering.' },
      { kind: 'improved', title: 'Lighter in the background', detail: 'After a minute in the tray, Zero+ frees the memory its window was using. It keeps watching your network, and reopens in about a second.' },
      { kind: 'improved', title: 'Opens with your data already there', detail: 'Zero+ shows the last data it had straight away while fresh data loads, and starts faster.' },
      { kind: 'improved', title: 'Fewer requests to eero', detail: 'The window and the background checks now share what they get from eero, and Zero+ waits and retries politely when eero is busy.' },
      { kind: 'improved', title: 'Sleep and battery aware', detail: 'Checks pause while your PC sleeps and run as soon as it wakes. On battery, Zero+ checks every 5 minutes instead of 2.' },
      { kind: 'improved', title: 'Grouped alerts', detail: 'A burst of changes, like everything reconnecting after a power cut, arrives as one notification.' },
      { kind: 'new', title: 'When eero’s servers are down', detail: 'A banner tells you whether it’s your internet, your eero, this PC or eero’s servers, and Zero+ keeps showing the last data it had.' },
      { kind: 'new', title: 'Back up your notes and history', detail: 'Backups now include your device notes, outage log and speed test history, and restore merges them back in.' },
      { kind: 'new', title: 'History and data settings', detail: 'Choose how long to keep your outage and speed history, or clear everything Zero+ recorded on this PC.' },
      { kind: 'new', title: 'Report a problem', detail: 'One click in Troubleshooting opens a bug report with your Zero+ version, Windows version and eero models filled in.' },
      { kind: 'new', title: 'Graphics acceleration switch', detail: 'Turn it off in Settings → Application if Zero+ flickers or shows glitches on your PC.' },
    ],
  },
  {
    version: '1.2.0',
    date: '2026-11-29',
    headline: 'Quick search, automatic speed tests and device timelines',
    changes: [
      { kind: 'new', title: 'Quick search (Ctrl+K)', detail: 'Jump to any device, eero, page or setting, pause or wake devices, run a speed test or switch theme, all from the keyboard.' },
      { kind: 'new', title: 'Automatic speed tests', detail: 'Test every 6, 12 or 24 hours, see how your speeds compare with your plan over 30 days, and export a report for your provider with your outages.' },
      { kind: 'new', title: 'Device timeline', detail: 'See when each device was online over the last 7 days, when Zero+ first saw it, and when it was last online.' },
      { kind: 'new', title: 'Device notes', detail: 'Add your own note to any device. Notes are searchable from the device list and quick search.' },
      { kind: 'new', title: 'Right-click menus', detail: 'Right-click a device in the list or on the map to pause it, wake it, copy its address or block it.' },
      { kind: 'new', title: 'Undo', detail: 'Paused, blocked or moved something by mistake? Click Undo on the message that pops up.' },
      { kind: 'new', title: 'Quiet hours', detail: 'No alerts overnight (or whenever you choose), with the option to still hear about internet outages.' },
      { kind: 'improved', title: 'Silent updates', detail: 'Updates now install quietly in the background: Zero+ closes, updates and reopens by itself, with no setup wizard.' },
      { kind: 'improved', title: 'Status in the tray', detail: 'The tray icon and taskbar button show a red dot while the internet is down or an eero is offline.' },
      { kind: 'improved', title: 'Remembers your window', detail: 'Zero+ reopens at the size and position you left it, maximised if you left it maximised.' },
      { kind: 'improved', title: 'Crash protection', detail: 'If a page runs into a problem, only that page shows an error with a Reload button. The rest of Zero+ keeps working.' },
      { kind: 'fixed', title: 'Alerts master switch', detail: 'Data allowance and “arrived home / left” alerts now respect the Desktop alerts switch.' },
    ],
  },
  {
    version: '1.1.0',
    date: '2026-11-29',
    headline: 'Themes, Wake-on-LAN and an internet outage log',
    changes: [
      { kind: 'new', title: 'Themes', detail: 'Choose Dark, Light, OLED black or Match Windows in Settings → Application → Appearance.' },
      { kind: 'new', title: 'Custom accent colour', detail: 'Pick any colour with the colour picker. Zero+ adjusts it so text stays readable in every theme.' },
      { kind: 'new', title: 'Wake-on-LAN', detail: 'Wake up sleeping or switched-off PCs, consoles and NAS drives from the device panel or the network map.' },
      { kind: 'new', title: 'Internet outage log', detail: 'See every time your internet dropped, how long it lasted and monthly totals on the Internet page, and export it for your provider.' },
      { kind: 'new', title: 'What’s new window', detail: 'This window! It appears once after each update, and you can reopen it from Settings → Application.' },
      { kind: 'improved', title: '“Internet is down” alerts', detail: 'Zero+ now notices outages even when eero’s servers can’t be reached, so the alert works during a real outage.' },
      { kind: 'improved', title: 'Title bar matches your theme', detail: 'The window buttons and title bar follow the theme you pick.' },
    ],
  },
  {
    version: '1.0.3',
    date: '2026-11-29',
    headline: 'Zero+ is now open source',
    changes: [
      { kind: 'changed', title: 'Licensed under the GNU GPL v3.0 or later', detail: 'Zero+ is free software. The full source code is public on GitHub.' },
      { kind: 'new', title: 'Licence and project link', detail: 'Shown in Settings → Application, and the installed app includes LICENSE.txt.' },
    ],
  },
  {
    version: '1.0.2',
    date: '2026-11-29',
    headline: 'A fresh coat of paint',
    changes: [
      { kind: 'changed', title: 'Brand-blue look', detail: 'Buttons, highlights and charts use the electric blue from the Zero+ bolt.' },
      { kind: 'improved', title: 'Branded installer', detail: 'The setup and uninstall wizards show the Zero+ logo and icon.' },
      { kind: 'changed', title: 'Publisher details', detail: 'The program and installer list JakeCoolnia as the publisher.' },
      { kind: 'fixed', title: 'Start menu shortcut', detail: 'The developer copy of Zero+ no longer interferes with the installed app’s shortcut.' },
    ],
  },
  {
    version: '1.0.1',
    date: '2026-11-29',
    headline: 'Small fixes',
    changes: [
      { kind: 'fixed', title: 'Troubleshooting guide', detail: 'The “Internet is slow” guide shows your biggest data user by name instead of its MAC address.' },
      { kind: 'fixed', title: 'Device panel spacing', detail: 'Fixed cramped spacing above “Device type” and “Profile”.' },
    ],
  },
  {
    version: '1.0.0',
    date: '2026-11-29',
    headline: 'First public release',
    changes: [
      { kind: 'new', title: 'Overview, Devices, Network map, Profiles, eeros, Signal and Activity' },
      { kind: 'new', title: 'Every setting, explained', detail: 'Wi‑Fi, guest, advanced network, reservations and ports, updates and admins, backup and restore.' },
      { kind: 'new', title: 'Troubleshooting', detail: 'Health check, guided fixes, eero diagnostics, light and reset guides.' },
      { kind: 'new', title: 'Desktop alerts and automatic updates' },
    ],
  },
];

/** -1, 0 or 1, comparing "1.2.3"-style versions. */
export function compareVersions(a: string, b: string) {
  const pa = String(a).split('.').map((n) => parseInt(n, 10) || 0), pb = String(b).split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) if ((pa[i] ?? 0) !== (pb[i] ?? 0)) return (pa[i] ?? 0) > (pb[i] ?? 0) ? 1 : -1;
  return 0;
}

/** Releases newer than `seen`, up to and including `current`, newest first. */
export function releasesSince(seen: string | null | undefined, current: string) {
  return RELEASES.filter((r) => compareVersions(r.version, current) <= 0 && (!seen || compareVersions(r.version, seen) > 0));
}
