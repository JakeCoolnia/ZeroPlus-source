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
