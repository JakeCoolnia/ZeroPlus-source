<p align="center">
  <img src="docs/banner.svg" alt="Zero+ for eero: your eero network, on your desktop" width="100%">
</p>

<p align="center">
  <a href="https://github.com/JakeCoolnia/ZeroPlus/releases/latest"><img alt="Latest release" src="https://img.shields.io/github/v/release/JakeCoolnia/ZeroPlus?style=for-the-badge&color=288cff&label=Latest"></a>
  <a href="https://github.com/JakeCoolnia/ZeroPlus/releases"><img alt="Downloads" src="https://img.shields.io/github/downloads/JakeCoolnia/ZeroPlus/total?style=for-the-badge&color=ffd23f&labelColor=1d2333&label=Downloads"></a>
  <img alt="Windows 10 and 11" src="https://img.shields.io/badge/Windows-10%20%7C%2011-0078D4?style=for-the-badge&logo=windows11&logoColor=white">
  <a href="LICENSE"><img alt="Licence: GPL-3.0" src="https://img.shields.io/badge/Licence-GPL--3.0-4caf50?style=for-the-badge"></a>
  <a href="https://github.com/JakeCoolnia/ZeroPlus-source"><img alt="Source code" src="https://img.shields.io/badge/Source-Open-1d2333?style=for-the-badge&logo=github"></a>
</p>

<p align="center">
  <b>Zero+</b> is a free Windows app that puts your whole eero mesh network on your desktop.<br>
  See every eero, device and profile at a glance, change settings in seconds, and get alerts when something goes wrong.
</p>

<p align="center">
  <a href="https://github.com/JakeCoolnia/ZeroPlus/releases/latest"><img alt="Download Zero+ for Windows" src="https://img.shields.io/badge/%E2%AC%87%EF%B8%8F%20%20Download%20for%20Windows-288cff?style=for-the-badge"></a>
</p>

<p align="center">
  <img src="docs/showcase.gif" alt="A short tour of Zero+: the Overview, Devices, network map and troubleshooting pages" width="92%">
</p>

> [!NOTE]
> All screenshots use Zero+'s built-in **demo network**. Names, addresses and numbers are made up.

---

## 📑 Contents

- **[Highlights](#-highlights)**
- **[Get started](#-get-started)**
- **[A tour of Zero+](#-a-tour-of-zero)**: [Your network](#-your-network) · [Insights](#-insights) · [Settings](#️-settings) · [Help, alerts and shortcuts](#-help-alerts-and-shortcuts)
- **[Privacy and security](#️-privacy-and-security)**
- **[FAQ](#-faq)**
- **[Licence and source code](#-licence-and-source-code)** · **[Unofficial app](#️-unofficial-app)**

---

## ✨ Highlights

<table>
  <tr>
    <td align="center" width="50%">🗺️ <b>Live network map</b><br><sub>See exactly how every device connects, and how well</sub></td>
    <td align="center" width="50%">📈 <b>eeroOS update progress</b><br><sub>Each eero's progress and the time left, even overnight</sub></td>
  </tr>
  <tr>
    <td align="center" width="50%">⏱️ <b>Timed pauses</b><br><sub>Pause a device or profile for an hour, or until 7 am</sub></td>
    <td align="center" width="50%">⚙️ <b>Every setting explained</b><br><sub>Plain-English help and a recommendation for each</sub></td>
  </tr>
  <tr>
    <td align="center" width="50%">🩺 <b>Guided troubleshooting</b><br><sub>A health check and step-by-step fixes</sub></td>
    <td align="center" width="50%">🔔 <b>Desktop alerts</b><br><sub>Outages, new devices, arrivals, slow internet and more</sub></td>
  </tr>
  <tr>
    <td align="center" width="50%">🪟 <b>Tray quick view</b><br><sub>Your network at a glance without opening the window</sub></td>
    <td align="center" width="50%">🔐 <b>Private by design</b><br><sub>Encrypted sign-in, no Zero+ server, no tracking</sub></td>
  </tr>
  <tr>
    <td align="center" width="50%">🔁 <b>Scheduled restart</b><br><sub>Restart every eero daily or weekly, with an alert first so you can skip it</sub></td>
    <td align="center" width="50%">🧪 <b>Demo mode</b><br><sub>Try every screen with a sample network first</sub></td>
  </tr>
</table>

Plus device timelines and notes, a guest Wi‑Fi timer, data usage charts, an internet outage log, automatic speed tests, Wake-on-LAN, backup and restore, quick search (Ctrl+K), and dark, light and OLED themes. Zero+ updates itself.

<p align="right"><sub><a href="#-contents">↑ Back to contents</a></sub></p>

---

## 💻 Get started

1. Download **`ZeroPlus-Setup-x.y.z.exe`** from the [latest release](https://github.com/JakeCoolnia/ZeroPlus/releases/latest).
2. Run it. If Windows says **"Windows protected your PC"**, click **More info → Run anyway**. If it says **"Smart App Control blocked an app"**, see [the FAQ](#smart-app-control).
3. Choose where to install. No admin rights are needed, and Zero+ adds Start menu and desktop shortcuts.
4. Sign in with the email or mobile number on your eero account, or with **Sign in with Amazon** if your eero account is linked to Amazon.

<p align="center"><img src="docs/screenshots/signin.png" alt="Zero+ sign-in screen" width="70%"></p>

**Want a look first?** Click **Explore with a demo network** on the sign-in screen to try every page with a sample network, no account needed.

**Requirements:** Windows 10 or 11 (64-bit) and an eero network. Some features (usage history, content filters, ad and threat blocking, daily data alerts) need an **eero Plus** subscription.

See what's changed in each version in the [changelog](CHANGELOG.md). Found a bug or have an idea? [Open an issue](https://github.com/JakeCoolnia/ZeroPlus/issues/new/choose).

<p align="right"><sub><a href="#-contents">↑ Back to contents</a></sub></p>

---

## 🧭 A tour of Zero+

<p align="center"><img src="docs/screenshots/tour.png" alt="A short tour: Overview, Devices, a device's panel, the network map, Profiles, Signal, eeroOS updates, troubleshooting and quick search" width="100%"></p>

Click a page below to see what it does.

### 🏡 Your network

<details>
<summary><b>🏠 Overview</b>: your whole network on one screen</summary>

<br>

- **Network status** with your public IP, gateway, Wi‑Fi name, internet provider and eero Plus status
- **Download and upload speeds** from eero's latest test, compared with your internet plan
- **Live tiles** for devices online, eeros online, data used today and your guest network, which you can switch on, or on for a while, right from its tile
- **Mesh view** showing how your eeros connect, and the **top devices** by data used
- **Who's home**, for the phones you choose to watch, and a **pause switch** for each profile
- **Last 7 days**: internet drops, average speed against your plan, new devices, any eero that went offline and who used the most data. Optionally, a short summary arrives every Monday morning

<img src="docs/screenshots/weekly.png" alt="The Last 7 days card on the Overview" width="100%">
</details>

<details>
<summary><b>📱 Devices</b>: search, pause, block, rename and see live speeds</summary>

<br>

<img src="docs/screenshots/devices.png" alt="Devices page" width="100%">

- **Summary tiles** for online, Wi‑Fi (with a 2.4 / 5 / 6 GHz breakdown), wired and paused devices. Click one to filter the list
- **Search** by name, IP, MAC address, maker, eero, profile or your note, and filter by online, offline, guest or blocked. Devices with a note show a small note icon: point at it to read the note
- **Sort** by name, data used, signal or IP address, and **group by eero**
- **Connection at a glance**: which eero each device uses, its signal, band and dBm, or wired
- **Pause** any device's internet in one click, or **for 30 minutes, 1 hour, 2 hours or until 7 am** with a countdown. Zero+ turns it back on by itself, even with its window closed
- **Live speeds**: real-time download and upload rates per device
- **Smooth with big networks**: the list only draws the devices on screen, so hundreds of devices open and scroll quickly
- **Right-click** any device to pause it, find it on the map, copy its IP or MAC, or block it. Every change has an **Undo** button

<img src="docs/screenshots/timed-pause.png" alt="Right-click menu with timed pauses" width="100%">

Click a device to open its panel:

<img src="docs/screenshots/device-panel.png" alt="Device details panel" width="100%">

- **Rename** it and set its **device type** (the icon updates here and in the eero app)
- **Move it into a profile**, **block** it, or **reserve its IP address**
- **Watch this device** for an alert when it arrives home or leaves
- **Daily data alert** (eero Plus): hear about it when the device uses more than you set in a day
- **Wake it up** with Wake-on-LAN (best over Ethernet)
- **Last 7 days**: when it was online each day, and when Zero+ first saw it
- **Your note**, such as "Mum's work laptop", saved on your PC and searchable

<img src="docs/screenshots/device-timeline.png" alt="Device panel with its 7-day timeline" width="100%">
</details>

<details>
<summary><b>🗺️ Network map</b>: every eero and device, colour-coded by signal</summary>

<br>

<img src="docs/screenshots/network-map.png" alt="Network map" width="100%">

- An **interactive map** of your internet connection, every eero and every device, laid out to fill your window
- **Colour-coded links** for signal strength, dashed for Wi‑Fi and solid for wired
- **Filter** by band, **search** for a device, and show or hide offline devices
- **Zoom, pan and full screen**. Click anything for its details, or to pause or wake a device
</details>

<details>
<summary><b>👨‍👩‍👧 Profiles</b>: pauses, schedules, filters and block lists</summary>

<br>

<img src="docs/screenshots/profiles.png" alt="Profiles" width="100%">

- **Create profiles** for people or groups of devices, and **pause** them now or for a while
- **Schedules** such as bedtime or homework time, with one-click presets: school nights (Sun–Thu, 9 pm – 7 am), weekends and every night
- **Content filters** (eero Plus): adult content, violence, social media, gaming, SafeSearch and YouTube restrictions
- **Block and allow lists** with **bulk import**: paste a list, a hosts file or an ad-block list and Zero+ adds every domain
- **Export** a list, remove many domains at once, or pause every device without a profile
</details>

<details>
<summary><b>📡 eeros</b>: each eero's status, light, placement, firmware and a restart schedule</summary>

<br>

<img src="docs/screenshots/eeros.png" alt="eeros page" width="100%">

- Each eero's **model, firmware, status, connected devices** and how strongly it links to the mesh
- **Status light** on or off, with **brightness**, and **Find my eero** to make it blink
- **Rename**, **restart** or **remove** an eero, and run a **placement test**
- **Scheduled restart**: restart every eero each day or once a week at a time you pick. Five minutes before, an alert lets you skip it, and Zero+ tells you how long they took to come back (or which one didn't). It never restarts during an eeroOS update
- **Ethernet port** details and **firmware history**
</details>

### 📈 Insights

<details>
<summary><b>📶 Signal</b>: coverage by room and the devices that struggle</summary>

<br>

<img src="docs/screenshots/signal.png" alt="Signal page" width="100%">

- **Signal quality** across every wireless device, and the **bands in use**
- **Tips** for devices with a weak signal
- **Coverage by room** and **mesh backhaul**: how well each eero is doing
- **Signal history** for each device, recorded on your PC
</details>

<details>
<summary><b>📊 Activity</b>: data usage charts and an event log</summary>

<br>

<img src="docs/screenshots/activity.png" alt="Activity page" width="100%">

- **Data usage charts** for the last 24 hours or 7 days, download and upload (eero Plus)
- Narrow it to the **whole network, one eero, one profile or one device**, and see **who used the most**
- **Event log** of devices connecting and disconnecting, speed tests and network changes
</details>

<details>
<summary><b>🌐 Internet</b>: speed tests, an outage log and a report for your provider</summary>

<br>

<img src="docs/screenshots/speed-tests.png" alt="Automatic speed tests" width="100%">

- **Automatic speed tests** every 6, 12 or 24 hours, with your 30-day average, how often you got less than 80% of your plan, and your slowest result
- **Your internet plan**: enter your plan speeds and Zero+ rates every test against them
- **Internet outage log**: every time your internet dropped, when and for how long
- **Report for your provider**: one spreadsheet with your speed tests and outages for the last 30 days
- **Monthly data allowance** with a projection, and alerts at 80% and 100%

<img src="docs/screenshots/outage-log.png" alt="Internet outage log" width="100%">
</details>

### ⚙️ Settings

<details>
<summary><b>📶 Wi‑Fi and guest network</b>: names, passwords, QR codes and a guest timer</summary>

<br>

<img src="docs/screenshots/wifi.png" alt="Wi-Fi settings" width="100%">

- Change the **network name and password**, with a password generator and strength meter
- **Security per band** (WPA2, WPA2 + WPA3, WPA3) and band details
- A **QR code** so phones can join by pointing their camera
- **Guest network**: on or off, name, password and QR code, and a **guest Wi‑Fi timer**. Turn it on for 1, 2, 4 or 8 hours or until 10 am, and Zero+ switches it off by itself

<img src="docs/screenshots/guest-timer.png" alt="Guest network with the guest Wi-Fi timer" width="100%">
</details>

<details>
<summary><b>🛠️ Advanced network</b>: every setting with a "What does this do?"</summary>

<br>

<img src="docs/screenshots/advanced.png" alt="Advanced network settings with explanations" width="100%">

Every setting explains when to change it, what to watch out for, and what Zero+ recommends.

- **Internet**: IPv6, and provider (WAN) settings for DHCP, static IP, PPPoE and VLAN
- **Network services**: router or bridge mode, DHCP range, custom **DNS** with Cloudflare, Google and Quad9 presets, **UPnP**, **SQM** (smoother gaming and calls) and Dynamic DNS
- **Wireless**: client steering, fast roaming, Wi‑Fi 7 multi-link, legacy mode and power saving
- **Security filters** (eero Plus): block threats and ads
- **Smart home**: Thread, eero Built-in, Zigbee and HomeKit
- **Reservations and ports**: IP reservations, port forwarding (including ranges) and IPv6 firewall rules
</details>

<details>
<summary><b>⬆️ Updates and admins</b>: eeroOS update progress, notes and history</summary>

<br>

<img src="docs/screenshots/update-progress.png" alt="An eeroOS update in progress" width="100%">

- **Update progress**: watch each eero download, restart and come back on the new version, with an overall bar and the time left based on your past updates. It's also on the Overview and the tray quick view, and it follows the updates eero installs overnight
- **Finished, or not**: Zero+ tells you when every eero has updated, or which one didn't, even with its window closed
- **What's in an update**: eero's notes with the download size, and earlier versions
- **Update history**: when each update installed, whether it was automatic, and how long it took
- **Install now**, with how long updates usually take on your network, and the **update window**
- **Admins**: invite people with a one-time link, remove admins, and **transfer or delete** the network (owner only)
</details>

<details>
<summary><b>💾 Backup, account and app settings</b></summary>

<br>

- **Backup and restore** your profiles, schedules, block and allow lists, reservations and port forwards. Restore shows exactly what it would add, and only sends what you tick. Backups also keep your device notes, outage log and speed tests from this PC
- **Account**: your name, email and mobile, eero's own alerts, your networks and eero Plus
- **Quiet hours**: no alerts overnight, with the option to still hear about outages
- **Appearance**: dark, light, OLED black or match Windows, with any accent colour
- **Start with Windows**, **keep running in the tray**, refresh speed, update channel, and how long to keep history

<img src="docs/screenshots/theme-light.png" alt="Zero+ in the light theme" width="100%">
</details>

### 🧰 Help, alerts and shortcuts

<details>
<summary><b>🩺 Troubleshooting</b>: a health check and step-by-step fixes</summary>

<br>

<img src="docs/screenshots/troubleshooting-guide.png" alt="Troubleshooting guide" width="100%">

- **Automatic health check** of your internet, eeros, mesh links, firmware, speed, device signal and this PC's connection
- **"What's going wrong?"** guides for 8 common problems, from internet down and slow speeds to a red eero light. Each shows **what Zero+ sees** on your network, **one-click fixes** and **steps to try yourself**
- **Quick fixes**, **eero diagnostics**, and guides to the **eero light** and **reset button**
- A **diagnostic report** to paste into a support chat, and **Report a problem**, which fills in a GitHub bug report for you
</details>

<details>
<summary><b>🔔 Alerts, tray and quick view</b>: Zero+ keeps watch with its window closed</summary>

<br>

| Alert | When |
|---|---|
| 🌐 Internet down / back | Your internet drops or comes back (works even when eero's servers can't be reached) |
| 📡 eero offline / back | An eero stops responding or comes back |
| 🆕 New device | A device joins your network for the first time, with **Pause it** and **Show device** buttons (and **Unpause** if it was yours) |
| 🏡 Arrived / left | A device you're watching comes home or leaves |
| 🐢 Slow internet | A speed test comes in well below your plan |
| ⬆️ eeroOS update | An update is ready, has finished, or didn't finish on an eero |
| 📊 Daily data | A device you chose uses more than its daily limit (eero Plus) |
| 📆 Data allowance | You pass 80% and 100% of your monthly allowance |
| ⚡ Zero+ update | A new version of Zero+ is ready |

- Click an alert to jump to the right page. While your eeros restart for an update, "eero offline", "internet down" and arrive/leave alerts wait, so you don't get false alarms
- The **bell** keeps every alert Zero+ has sent for 30 days, including the ones held back during quiet hours

<img src="docs/screenshots/alert-history.png" alt="The bell's list of alerts from Zero+" width="100%">

- When something's wrong, the **tray icon and taskbar button show a red dot**
- **Tray quick view**: click the tray icon for your internet status, eeros and devices online, new devices, the guest network and profile pauses (with timers), any eeroOS update in progress, and a speed test

<p align="center"><img src="docs/screenshots/quick-view.png" alt="Zero+ tray quick view" width="360"></p>
</details>

<details>
<summary><b>🔍 Quick search</b>: Ctrl+K to find or do anything</summary>

<br>

<img src="docs/screenshots/quick-search.png" alt="Quick search" width="100%">

- Find any **device** (by name, IP, MAC, maker or your note), **eero**, **profile**, **page** or **setting**. Type "dns" and it takes you to the DNS setting
- **Pause** a device or profile, for an hour or until you resume it, right from the results, or run a **speed test**, **switch theme** or **restart the network**
- Shortcuts: **Ctrl+R** to refresh and **Ctrl+,** for settings
</details>

<p align="right"><sub><a href="#-contents">↑ Back to contents</a></sub></p>

---

## 🛡️ Privacy and security

**The short version:** Zero+ never sees or stores a password. It keeps one thing, your eero session, encrypted on your PC, and sends it only to eero.

### 🔌 The big picture

Zero+ runs entirely on your PC and talks straight to eero's cloud, which talks to your eeros. There's no Zero+ server in between.

```mermaid
flowchart LR
  subgraph PC["💻 Your PC"]
    UI["🖥️ Zero+ window"] <--> Core["⚙️ Zero+ background<br/>(tray, alerts)"]
    Core --- Vault[("🔐 Encrypted sign-in<br/>Windows data protection")]
  end
  Core <-->|"HTTPS"| Cloud["☁️ eero cloud"]
  Cloud <--> Net["📡 Your eeros<br/>and devices"]
  Core -.->|"checks for updates"| GH["🐙 GitHub Releases"]
```

### 🔑 How each sign-in works

| Sign in with | What you type | Where you type it | What Zero+ keeps |
|---|---|---|---|
| **Email or mobile** | A one-time code from eero | In Zero+ | The eero session |
| **Amazon** | Your Amazon password and any two-step code | Amazon's own page, in a private window | The eero session (no Amazon token is kept) |
| **eero website** | Your eero sign-in | eero's own page, in a private window | The eero session |

- **One-time codes** go to eero once and are never saved or logged.
- **The private sign-in window** keeps its storage in memory only, and it's wiped when the window closes. It can only load Amazon and eero pages, and Zero+ can't read what you type in it.
- **Amazon sign-in uses PKCE**, so a sign-in code intercepted on the way back is useless without a secret only Zero+ holds. Zero+ trades the Amazon token for an eero session once, then discards it.
- **Before saving anything**, Zero+ checks the new session by loading your eero account. A sign-in that doesn't work is never saved.

### 🔐 How your sign-in is protected

- **Encrypted with Windows data protection.** With *Keep me signed in* on, the session is saved encrypted in `%APPDATA%\Zero+\session.bin`. Only your Windows account on this PC can decrypt it; copied to another PC or user, the file is useless.
- **Or not saved at all.** With *Keep me signed in* off, it lives only in memory and is gone when Zero+ quits.
- **Kept away from the app's screens.** The session stays in Zero+'s background process. The windows you see run sandboxed and only ever learn whether you're signed in.
- **Sent only to eero.** Every request goes to eero's API, and Zero+ refuses requests to any other address.
- **Signing out** deletes the saved session and tells eero to end it.
- **Kept up to date.** Built on a current Electron with Chrome's security fixes, with its program files checked for tampering.

### 🌐 What Zero+ connects to

| Service | Why | When |
|---|---|---|
| eero | Your network data and the changes you make | While Zero+ is running |
| Amazon | Sign in with Amazon | Only when you use it |
| GitHub | Checking for and downloading updates | At launch and every 4 hours |
| Google and Cloudflare | Checking whether your internet is working | Connection checks |

There's **no Zero+ server**, no analytics and no tracking.

### 💾 What stays on your PC

Everything lives in `%APPDATA%\Zero+`, on your PC only, and survives updates and reinstalls: your encrypted session, your settings and device notes, the history Zero+ records itself (device online times, speed tests and outages, kept for 30, 90 or 365 days, your choice, and alerts, kept for 30 days), and the last data shown so Zero+ opens instantly. **Settings → Application → Clear data** wipes the history at any time.

**Bug reports** never include passwords, codes or your session: the diagnostic report hides email addresses and phone numbers automatically, and **Report a problem** reminds you that GitHub issues are public before anything is posted.

### 🔄 Automatic updates

Zero+ checks GitHub for a new version at launch and every 4 hours, downloads it quietly, and installs it silently the next time Zero+ restarts, keeping your sign-in and settings. Afterwards it shows a short **What's new** list.

<img src="docs/screenshots/whats-new.png" alt="What's new window after an update" width="100%">

### 🔍 Check it yourself

- The full source is public at **[ZeroPlus-source](https://github.com/JakeCoolnia/ZeroPlus-source)**.
- Download Zero+ only from the [releases page](https://github.com/JakeCoolnia/ZeroPlus/releases/latest). Each file there shows its **sha256** fingerprint (it's also in the release notes). To check your download hasn't been changed, run this in PowerShell in the folder you downloaded to and check that the two match:

  ```powershell
  Get-FileHash ZeroPlus*.exe
  ```

  Upper or lower case doesn't matter. If they don't match, don't run the file.
- **The honest limit:** anything running **as your Windows user**, including malware, could use your saved session the same way Zero+ does. That's true of any app that remembers a sign-in.

<p align="right"><sub><a href="#-contents">↑ Back to contents</a></sub></p>

---

## ❓ FAQ

<details>
<summary><b>Is Zero+ made by eero?</b></summary>

No. Zero+ is an independent app. See the [notice below](#️-unofficial-app).
</details>

<details id="smart-app-control">
<summary><b>Why does Windows warn me, or block the installer?</b></summary>

Zero+ isn't code-signed yet, so Windows treats it as an app from an unknown publisher.

- **"Windows protected your PC"** (SmartScreen): click **More info → Run anyway**. This warning fades as more people install Zero+.
- **"Smart App Control blocked an app"**: Smart App Control is a Windows 11 setting that blocks every app that isn't code-signed, and it has no **Run anyway** button. While it's on, Windows won't run the installer or Zero+ itself. It's only ever on for PCs that started with a fresh install of Windows 11, and most turn it off by themselves after a trial period. To check, open **Windows Security → App & browser control → Smart App Control settings**. The only way to install Zero+ on that PC is to turn it **Off**. Think about it first: it's a security feature, and on some versions of Windows you can't turn it back on without reinstalling Windows.

If Zero+ is already installed and working, neither affects you, and updates keep working as normal.
</details>

<details>
<summary><b>Can Zero+ see my eero password?</b></summary>

No. With email or mobile sign-in there's no password, just a one-time code. With **Sign in with Amazon**, you type your Amazon password on Amazon's own page in a private window, and Zero+ only receives the resulting eero session. See [Privacy and security](#️-privacy-and-security).
</details>

<details>
<summary><b>My text message code never arrives</b></summary>

Use email sign-in instead. If your eero account was created with "Login with Amazon", use **Sign in with Amazon**.
</details>

<details>
<summary><b>"That Amazon account isn't linked to an eero account"</b></summary>

eero only accepts Amazon sign-in for accounts linked to Amazon. Sign in with your eero email or mobile number instead, or link your Amazon account in the eero app first.
</details>

<details>
<summary><b>Does it work with more than one eero network?</b></summary>

Yes. If your account manages several networks, switch between them from the network picker at the top of the sidebar.
</details>

<details>
<summary><b>How do I remove everything?</b></summary>

Sign out in Zero+ (this also ends the session with eero), then uninstall it from **Settings → Apps → Installed apps → Zero+**. Uninstalling keeps your settings in case you reinstall; to remove those too, delete the `%APPDATA%\Zero+` folder.
</details>

<p align="right"><sub><a href="#-contents">↑ Back to contents</a></sub></p>

---

## 📜 Licence and source code

Zero+ is free software, licensed under the [GNU General Public License v3.0 or later](LICENSE). You're free to use, study, share and change it, as long as any version you share stays under the same licence with its source code available. It comes with no warranty.

The full source is at **[JakeCoolnia/ZeroPlus-source](https://github.com/JakeCoolnia/ZeroPlus-source)**. Anyone can check exactly what Zero+ does with their eero sign-in, build it themselves, or suggest improvements.

---

## ⚠️ Unofficial app

Zero+ uses eero's unofficial cloud API, the same one the eero mobile app talks to. It isn't made, endorsed or supported by eero or Amazon, and features may stop working if eero changes its service. eero is a trademark of eero LLC.

<p align="right"><sub><a href="#-contents">↑ Back to contents</a></sub></p>

<p align="center"><sub>Made with ⚡ for eero owners who live on their PC.</sub></p>
