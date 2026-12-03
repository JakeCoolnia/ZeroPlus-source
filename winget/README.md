# Listing Zero+ on winget

[winget](https://learn.microsoft.com/windows/package-manager/) is Windows' built-in app installer. Once Zero+ is listed, anyone can install it with:

```powershell
winget install zeroplus
```

Installs from winget don't show the "Windows protected your PC" (SmartScreen) warning, because winget checks the file itself.

## 1. Make the manifests (after each release)

The manifests describe one released version: where to download the installer and its SHA-256 fingerprint. Generate them from the installer you just published:

```powershell
node build/winget.mjs
```

This writes `winget/manifests/j/JakeCoolnia/ZeroPlus/<version>/` (three small YAML files). Check them with:

```powershell
winget validate --manifest winget/manifests/j/JakeCoolnia/ZeroPlus/<version>
```

## 2. Submit them to Microsoft (you do this)

Listings live in Microsoft's public [winget-pkgs](https://github.com/microsoft/winget-pkgs) repository and are published under your GitHub name, so the submission is yours to make.

The easiest way is Microsoft's own tool, **wingetcreate**:

```powershell
winget install Microsoft.WingetCreate
```

```powershell
wingetcreate submit winget/manifests/j/JakeCoolnia/ZeroPlus/<version>
```

It asks you to sign in to GitHub in your browser, makes a copy (fork) of winget-pkgs under your account, and opens a pull request with the manifests. Microsoft's checks run automatically (they download and scan the installer), and a moderator usually merges it within a few days. After that, `winget install zeroplus` works for everyone.

## 3. Later versions

Each new release needs its own manifests submitted the same way (`node build/winget.mjs`, then `wingetcreate submit …`). Zero+ still updates itself, so people who installed through winget get new versions either way; the listing just decides which version a fresh `winget install` gets.

## Notes

- **Package ID:** `JakeCoolnia.ZeroPlus` · **search name:** `zeroplus`
- **Installer type:** NSIS (`nullsoft`), installed per user (no admin rights), silent install with `/S`.
- The first submission can take longer: moderators check new publishers by hand.
