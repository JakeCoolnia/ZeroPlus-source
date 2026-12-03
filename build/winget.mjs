// Writes the winget manifests for a released version of Zero+, ready to submit to
// microsoft/winget-pkgs (see winget/README.md).
// Usage: node build/winget.mjs [version] [installer.exe]
//   version   defaults to package.json's
//   installer defaults to release/ZeroPlus-Setup-<version>.exe (its SHA-256 goes in the manifest)
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'));
const version = process.argv[2] || pkg.version;
const exe = process.argv[3] || path.join(root, 'release', `ZeroPlus-Setup-${version}.exe`);
const sha = createHash('sha256').update(readFileSync(exe)).digest('hex').toUpperCase();

const ID = 'JakeCoolnia.ZeroPlus';
const SCHEMA = '1.9.0';
const header = (type) => `# yaml-language-server: $schema=https://aka.ms/winget-manifest.${type}.${SCHEMA}.schema.json\n`;
const repo = 'https://github.com/JakeCoolnia/ZeroPlus';

const files = {
  [`${ID}.yaml`]: `${header('version')}
PackageIdentifier: ${ID}
PackageVersion: ${version}
DefaultLocale: en-US
ManifestType: version
ManifestVersion: ${SCHEMA}
`,
  [`${ID}.installer.yaml`]: `${header('installer')}
PackageIdentifier: ${ID}
PackageVersion: ${version}
InstallerLocale: en-US
MinimumOSVersion: 10.0.17763.0
InstallerType: nullsoft
Scope: user
InstallModes:
  - interactive
  - silent
UpgradeBehavior: install
ReleaseDate: ${new Date().toISOString().slice(0, 10)}
Installers:
  - Architecture: x64
    InstallerUrl: ${repo}/releases/download/v${version}/ZeroPlus-Setup-${version}.exe
    InstallerSha256: ${sha}
ManifestType: installer
ManifestVersion: ${SCHEMA}
`,
  [`${ID}.locale.en-US.yaml`]: `${header('defaultLocale')}
PackageIdentifier: ${ID}
PackageVersion: ${version}
PackageLocale: en-US
Publisher: JakeCoolnia
PublisherUrl: https://github.com/JakeCoolnia
PublisherSupportUrl: ${repo}/issues
PackageName: Zero+
PackageUrl: ${repo}
License: GPL-3.0-or-later
LicenseUrl: ${repo}/blob/main/LICENSE
Copyright: Copyright (C) JakeCoolnia
ShortDescription: An unofficial desktop app for managing your eero mesh Wi-Fi network.
Description: |-
  Zero+ puts your whole eero network on your Windows desktop: every eero, device and profile at a glance,
  a live network map, plain-English explanations for every setting, troubleshooting guides and desktop
  alerts from the system tray. It is an unofficial app and isn't made, endorsed or supported by eero or Amazon.
Moniker: zeroplus
Tags:
  - eero
  - mesh
  - network
  - router
  - wifi
ReleaseNotesUrl: ${repo}/releases/tag/v${version}
ManifestType: defaultLocale
ManifestVersion: ${SCHEMA}
`,
};

const out = path.join(root, 'winget', 'manifests', 'j', 'JakeCoolnia', 'ZeroPlus', version);
mkdirSync(out, { recursive: true });
for (const [name, text] of Object.entries(files)) writeFileSync(path.join(out, name), text.replace(/^\n/m, ''));
console.log(`Wrote ${Object.keys(files).length} manifests for ${version} to ${path.relative(root, out)} (installer SHA-256 ${sha}).`);
