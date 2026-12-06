<p align="center">
  <img src="docs/banner.svg" alt="Zero+ for eero: your eero network, on your desktop" width="100%">
</p>

<p align="center">
  <a href="https://github.com/JakeCoolnia/ZeroPlus/releases/latest"><img alt="Latest release" src="https://img.shields.io/github/v/release/JakeCoolnia/ZeroPlus?style=for-the-badge&color=288cff&label=Latest"></a>
  <a href="https://github.com/JakeCoolnia/ZeroPlus/releases"><img alt="Downloads" src="https://img.shields.io/github/downloads/JakeCoolnia/ZeroPlus/total?style=for-the-badge&color=ffd23f&labelColor=1d2333&label=Downloads"></a>
  <img alt="Windows 10 and 11" src="https://img.shields.io/badge/Windows-10%20%7C%2011-0078D4?style=for-the-badge&logo=windows11&logoColor=white">
  <img alt="Built with Electron and React" src="https://img.shields.io/badge/Electron%20%2B%20React-1d2333?style=for-the-badge&logo=electron&logoColor=9FEAF9">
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
  <img src="docs/screenshots/overview.png" alt="Zero+ Overview page" width="92%">
</p>

> [!NOTE]
> All screenshots use Zero+'s built-in **demo network**. Names, addresses and numbers are made up.

---

## 📑 Contents

- ✨ **[Highlights](#-highlights)**
- 💻 **[Get started](#-get-started)**
- 🧭 **[A tour of Zero+](#-a-tour-of-zero)**
  - **Your network**: [Overview](#-overview), [Devices](#-devices), [Network map](#️-network-map), [Profiles](#‍‍-profiles), [eeros](#-eeros)
  - **Insights**: [Signal](#-signal), [Activity](#-activity), [Internet](#-internet)
  - **Control and help**: [Settings](#️-settings), [Troubleshooting](#-troubleshooting), [Alerts, tray and quick view](#-alerts-tray-and-quick-view), [Quick search](#-quick-search)
- 🛡️ **[Privacy and security](#️-privacy-and-security)**: [The big picture](#-the-big-picture) · [Sign-in methods](#-how-each-sign-in-works) · [How it's protected](#-how-your-sign-in-is-protected) · [What it connects to](#-what-zero-connects-to) · [What stays on your PC](#-what-stays-on-your-pc) · [Bug reports](#-bug-reports) · [Automatic updates](#-automatic-updates) · [Honest limits](#️-the-honest-limits) · [Check it yourself](#-check-it-yourself)
- ❓ **[FAQ](#-faq)**
- 📜 **[Licence and source code](#-licence-and-source-code)** · ⚠️ **[Unofficial app](#️-unofficial-app)**

---

## ✨ Highlights

| | | |
|:---:|:---:|:---:|
| 🏠 **Overview at a glance**<br><sub>Health, speeds vs your plan, top devices, who's home</sub> | 📱 **Every device**<br><sub>Pause, block, rename, sort, group and watch</sub> | 🗺️ **Live network map**<br><sub>See exactly how each device connects</sub> |
| 📶 **Signal insights**<br><sub>Coverage by room, weak devices, signal history</sub> | 📊 **Data usage**<br><sub>By device, eero or profile, 24 hours or 7 days</sub> | 👨‍👩‍👧 **Profiles & filters**<br><sub>Schedules, block and allow lists, bulk import</sub> |
| ⚙️ **Every setting, explained**<br><sub>Plain-English help and a recommendation for each</sub> | 🩺 **Troubleshooting**<br><sub>Health check and step-by-step fixes</sub> | 🔔 **Desktop alerts**<br><sub>Outages, new devices, arrivals, data caps</sub> |
| 💾 **Backup & restore**<br><sub>Keep your profiles, reservations and ports safe</sub> | 🔐 **Private by design**<br><sub>Encrypted sign-in that never leaves your PC</sub> | 🔄 **Updates itself**<br><sub>New versions download quietly in the background</sub> |
| 🎨 **Themes**<br><sub>Dark, light, OLED black or match Windows, any accent</sub> | ⏰ **Wake-on-LAN**<br><sub>Wake sleeping PCs, consoles and NAS drives</sub> | 📉 **Outage log**<br><sub>Every internet drop, timed and ready to export</sub> |
| 🔍 **Quick search**<br><sub>Ctrl+K to find any device, setting or action</sub> | ⏱️ **Automatic speed tests**<br><sub>Scheduled tests and a report for your provider</sub> | 🕒 **Device timelines**<br><sub>When each device was online, plus your own notes</sub> |
| 🔑 **Sign in with Amazon**<br><sub>Including Amazon two-step verification</sub> | ☁️ **Works through outages**<br><sub>Says what's down and keeps your last data</sub> | 🧠 **Light in the background**<br><sub>Frees its memory while it sits in the tray</sub> |
| 🪟 **Tray quick view** <sup>NEW</sup><br><sub>Internet, eeros, devices, pausing and speed tests from the tray</sub> | 🛡️ **Safer bug reports** <sup>NEW</sup><br><sub>Emails and phone numbers hidden automatically</sub> | 🧪 **Demo mode**<br><sub>Try every screen with a sample network first</sub> |

<p align="right"><sub><a href="#-contents">↑ Back to contents</a></sub></p>

---

## 💻 Get started

1. ⬇️ Download **`ZeroPlus-Setup-x.y.z.exe`** from the [latest release](https://github.com/JakeCoolnia/ZeroPlus/releases/latest).
2. ▶️ Run it. The installer isn't code-signed yet, so Windows SmartScreen may say **"Windows protected your PC"**. Click **More info → Run anyway**. If Windows says **"Smart App Control blocked an app"** instead, see [the FAQ](#smart-app-control).
3. 📁 Choose where to install (no admin rights needed). Zero+ adds Start menu and desktop shortcuts.
4. 🔑 Sign in with the email or mobile number on your eero account, or with **Sign in with Amazon** if your eero account is linked to Amazon.

<p align="center"><img src="docs/screenshots/signin.png" alt="Zero+ sign-in screen" width="80%"></p>

🧪 **Want a look first?** Click **Explore with a demo network** on the sign-in screen to try every page with a sample network, no account needed.

**Requirements:** Windows 10 or 11 (64-bit) and an eero network. Some features (usage history, content filters, ad and threat blocking) need an **eero Plus** subscription.

Your settings and sign-in are kept in `%APPDATA%\Zero+` and survive updates and reinstalls.

📝 See what's changed in each version in the [changelog](CHANGELOG.md). Found a bug or have an idea? [Open an issue](https://github.com/JakeCoolnia/ZeroPlus/issues/new/choose).

<p align="right"><sub><a href="#-contents">↑ Back to contents</a></sub></p>

---

## 🧭 A tour of Zero+

```mermaid
mindmap
  root((⚡ Zero+))
    🏠 Overview
      Network health
      Speeds vs plan
      Top devices
      Who's home
    📡 Network
      eeros
      Devices
      Network map
      Profiles
      Signal
      Activity
      Wake-on-LAN
      Device timelines
    ⚙️ Settings
      Wi‑Fi & guest
      Advanced network
      Reservations & ports
      Updates & admins
      Backup & restore
    🩺 Help
      Health check
      Guided fixes
      eero diagnostics
      Light & reset guide
    🔔 Alerts & tray
      Tray quick view
      Internet down
      eero offline
      New devices
      Arrivals & departures
      Data allowance
      Outage log
    🔍 Quick search
      Devices & settings
      Actions from the keyboard
    🎨 Personalise
      Dark, light & OLED
      Match Windows
      Any accent colour
```

### 🏡 Your network

<sub>Everything on your network, and the controls for it.</sub>

#### 🏠 Overview

Your network on one screen.

- 🟢 **Network status** with your public IP, gateway, Wi‑Fi name, internet provider and eero Plus status
- ⚡ **Download and upload speeds** from eero's latest test, with a bar showing how they compare with your internet plan
- 🧮 **Live tiles** for devices online (and how many are wired), eeros online, data used today and your guest network, which you can switch on or off right from its tile
- 🕸️ **Mesh view** showing how your eeros connect, with a device count on each
- 🏆 **Top devices** by data used in the last 24 hours
- 🏡 **Who's home**, for the phones you choose to watch
- ⏸️ **Profiles** with a pause switch for each, so you can cut the internet for the kids' devices in one click
- 🏎️ **Run a speed test** or **restart the network** from the header

#### 📱 Devices

<img src="docs/screenshots/devices.png" alt="Devices page" width="100%">

- 🔢 **Summary tiles** for online, Wi‑Fi (with a 2.4 / 5 / 6 GHz breakdown), wired and paused devices. Click a tile to filter the list
- 🔎 **Search** by name, IP, MAC address, maker, eero or profile, and filter by online, offline, guest or blocked
- ↕️ **Sort** by name, data used, signal strength or IP address, and **group by eero**
- 📡 **Connection at a glance**: which eero each device uses, signal bars, band and dBm, or wired
- 📈 **Data used in the last 24 hours** with a bar for each device
- ⏯️ **Pause or resume** any device's internet in one click
- ⚡ **Live speeds**: ask eero for real-time download and upload rates per device

<img src="docs/screenshots/device-panel.png" alt="Device details panel" width="100%">

- 🖱️ **Right-click** any device to pause it, wake it, copy its IP or MAC, find it on the map, or block it
- ↩️ **Undo**: every pause, block or profile change has an Undo button on its message

<img src="docs/screenshots/device-timeline.png" alt="Device panel with its 7-day timeline" width="100%">

Click any device to open its panel:

- ✏️ **Rename** it and set its **device type** (the icon updates here and in the eero app)
- 👥 **Move it into a profile**, or take it out of one
- 🚫 **Block** a device so it can't rejoin, or unblock it
- 📌 **Reserve its IP address**
- 👀 **Watch this device** to get a desktop alert when it arrives home or leaves
- ⏰ **Wake it up**: send a Wake-on-LAN signal to an offline PC, console or NAS (best over Ethernet)
- 🕒 **Last 7 days**: when it was online each day, how much of the week it was online, when Zero+ first saw it and when it was last online
- 📝 **Your note**: "Mum's work laptop", "smart plug in the garage". Saved on your PC and searchable
- 🧾 **Full details**: IP and MAC (with copy buttons), hostname, band, link rate, data used, guest or main network, first seen

#### 🗺️ Network map

<img src="docs/screenshots/network-map.png" alt="Network map" width="100%">

- 🕸️ An **interactive map** of your internet connection, every eero and every device, laid out to fill your window
- 🎨 **Colour-coded links** show signal strength (strong, fair, weak), dashed for Wi‑Fi and solid for wired
- 🔍 **Filter** by band (2.4, 5, 6 GHz or wired), **search** for a device, and show or hide offline devices
- 🖱️ **Zoom, pan and full screen**, with labels that appear as you zoom in
- 💬 **Click anything** for its details, pause a device, or wake an offline one right from the map

#### 👨‍👩‍👧 Profiles

<img src="docs/screenshots/profiles.png" alt="Profiles" width="100%">

- ➕ **Create profiles** for people or groups of devices and **pause** them instantly
- 🕘 **Schedules** such as bedtime or homework time
- 🛡️ **Content filters** (eero Plus): adult content, violence, social media, gaming, SafeSearch and YouTube restrictions
- 📋 **Block and allow lists** per profile, with **bulk import**: paste a list, a hosts file or an ad-block list and Zero+ adds every domain, pacing itself for eero
- 📤 **Export** a list, or remove many domains at once
- 😴 **Pause unassigned devices** in one go

#### 📡 eeros

<img src="docs/screenshots/eeros.png" alt="eeros page" width="100%">

- 📟 Each eero's **model, firmware, status, connected devices** and how strongly it links to the mesh
- 💡 **Status light** on or off, with **brightness** control
- 🔦 **Find my eero**: make its light blink so you can spot it
- ✏️ **Rename**, **restart** or **remove** an eero
- 📍 **Placement test** to check whether an eero is in a good spot
- 🔌 **Ethernet port** details and actions, plus **firmware history**

### 📈 Insights

<sub>How well it's working, and where the data goes.</sub>

#### 📶 Signal

<img src="docs/screenshots/signal.png" alt="Signal page" width="100%">

- 🚦 **Signal quality** across every wireless device: excellent, good, fair and weak
- 📻 **Bands in use**: how many devices are on 2.4, 5 and 6 GHz
- 💡 **Tips** for devices with a weak signal
- 🏠 **Coverage by room**: the average link quality of the devices on each eero
- 🔗 **Mesh backhaul**: how well each eero talks to the rest of the mesh
- 📉 **Signal history** sparklines for each device, recorded on your PC

#### 📊 Activity

<img src="docs/screenshots/activity.png" alt="Activity page" width="100%">

- 📈 **Data usage charts** for the last 24 hours or 7 days, download and upload
- 🎯 Narrow it to the **whole network, one eero, one profile or one device**
- 🏆 **Who used the most**, ranked by device, eero or profile
- 📜 **Event log** of devices connecting and disconnecting, speed tests and network changes

#### 🌐 Internet

<img src="docs/screenshots/speed-tests.png" alt="Automatic speed tests" width="100%">

- ⏱️ **Automatic speed tests** every 6, 12 or 24 hours, kept on your PC, with your 30-day average, how often you got less than 80% of your plan, and your slowest result
- 📄 **Report for your provider**: one spreadsheet with your speed tests and outages for the last 30 days
- 📉 **Internet outage log**: every time your internet dropped, when and for how long, with totals for the month and the longest drop. **Export it as a spreadsheet** to show your provider

<img src="docs/screenshots/outage-log.png" alt="Internet outage log" width="100%">

- 📈 **Speed test history** for download and upload
- 💰 **Your internet plan**: enter your plan speeds and Zero+ rates every test against them
- 📆 **Monthly data allowance**: track usage through your billing month, see a projection, and get alerts at 80% and 100%
- 🧾 **Connection details** and your provider's location

### 🧰 Control and help

<sub>Settings, fixes, alerts and shortcuts.</sub>

#### ⚙️ Settings

<img src="docs/screenshots/wifi.png" alt="Wi-Fi settings" width="100%">

**📶 Wi‑Fi network**
- Change the **network name and password**, with a password generator and strength meter
- **Per-band security** (WPA2, WPA2 + WPA3, WPA3) and band details: width, channels and device share
- 📱 **QR code** so phones can join by pointing their camera, plus copy Wi‑Fi details

**🧳 Guest network**
- Turn it **on or off**, change its **name and password**, and share a **QR code**

<img src="docs/screenshots/advanced.png" alt="Advanced network settings with explanations" width="100%">

**🛠️ Advanced network**: every setting has a **"What does this do?"** explanation with when to change it, what to watch out for and a **recommendation**
- 🌍 **Internet**: IPv6, provider (WAN) settings for DHCP, static IP, PPPoE and VLAN
- 🧭 **Network services**: router or bridge mode, DHCP address range, NAT port mode, custom **DNS** with Cloudflare, Google and Quad9 presets, DNS caching, **UPnP**, **SQM** (optimise for gaming and calls), Dynamic DNS, eero Simple Setup
- 📡 **Wireless**: client steering, fast roaming (802.11r), Wi‑Fi 7 multi-link, legacy mode, power saving and schedules
- 🛡️ **Security filters** (eero Plus): block threats and ad blocking
- 🏡 **Smart home**: Thread border router and credentials, eero Built-in, Amazon account, Zigbee hub, HomeKit

**🔀 Reservations & ports**
- **IP reservations**: add, edit and remove
- **Port forwarding**, including port ranges, with on/off switches
- **IPv6 firewall rules** (pinholes)

**⬆️ Updates & admins**
- **eeroOS** status, **install updates now**, choose the **update window** and read the **release notes**
- **Firmware for each eero**
- **Admins**: invite people with a one-time link, remove admins, see what each role can do
- **Transfer or delete** the network (owner only, with typed confirmation)

**💾 Backup & restore**
- **Export** your profiles, schedules, block and allow lists, reservations and port forwards to a file
- **Restore** compares the backup with your network, shows exactly what it would add, and only sends what you tick
- Backups also keep **your device notes, outage log and speed test history** from this PC

**👤 Account & 🖥️ Application**
- Edit your **name, email and mobile** (with verification), eero app and email alerts, and network alert switches
- Your **networks and eero Plus subscription**
- 🌙 **Quiet hours**: no alerts overnight (or whenever you choose), with the option to still hear about internet outages
- 🎨 **Appearance**: **Dark**, **Light**, **OLED black** or **Match Windows**, and any **accent colour** (Zero+ keeps text readable whatever you pick)
- **Auto-updates**, update channel (stable or beta), refresh speed, confirmation prompts, **start with Windows** and **keep running in the tray**
- 🗂️ **Your data**: how long to keep history (30 days, 90 days or a year), clear everything Zero+ recorded on this PC, and a graphics acceleration switch for PCs with display glitches
- 🗒️ **What's new**: see what changed in every version

<img src="docs/screenshots/theme-light.png" alt="Zero+ in the light theme" width="100%">

#### 🩺 Troubleshooting

<img src="docs/screenshots/troubleshooting-guide.png" alt="Troubleshooting guide" width="100%">

- ✅ **Automatic health check** of your internet, eeros, mesh links, firmware, speed, device signal, last restart and (optionally) this PC's connection
- 🧩 **"What's going wrong?"** guides for 8 common problems: internet down, slow internet, Wi‑Fi dropping, one device won't connect, weak signal in a room, lag in games or calls, smart home device won't join, and a red eero light. Each shows **what Zero+ sees** on your network, **one-click fixes**, and **numbered steps to try yourself**
- 🔄 **Quick fixes**: speed test, restart the network or a single eero, reload data
- 🧪 **eero diagnostics** for the problem you choose
- 💡 **eero light guide** and **reset button guide**
- 🌐 **PC connection check**, **API log** and a **diagnostic report** to paste into a support chat
- 🐞 **Report a problem**: opens a bug report on GitHub with your Zero+ version, Windows version and eero models filled in. It reminds you the report is public, and the diagnostic report hides emails and phone numbers

#### 🔔 Alerts, tray and quick view

Zero+ keeps an eye on your network from the system tray, even with its window closed.

| Alert | When |
|---|---|
| 🌐 Internet down / back | Your gateway loses or regains its internet connection (works even when eero's servers can't be reached) |
| 📡 eero offline / back | Any eero stops responding or comes back |
| 🆕 New device | A device joins your network for the first time |
| 🏡 Arrived / left | A device you're watching comes home or leaves |
| 📊 Data allowance | You pass 80% and 100% of your monthly allowance |
| ⬆️ Update ready | A new version of Zero+ has downloaded |

Click an alert to jump to the right page. You can also see eero's own notification history from the 🔔 bell.

While the internet is down or an eero is offline, the **tray icon and taskbar button show a red dot**, and hovering the tray icon says what's wrong. **Quiet hours** keep alerts silent overnight.

**🪟 Tray quick view.** Click the Zero+ icon in the tray for a small pop-up with your network at a glance, without opening the full window:

<p align="center"><img src="docs/screenshots/quick-view.png" alt="Zero+ tray quick view" width="360"></p>

- 🌐 Whether your **internet is online**, how many **eeros** and **devices** are online, and any **devices that joined today**
- ⏸️ **Pause or resume profiles** with one switch each
- 🏎️ **Run a speed test** and see the last result
- 🖱️ Click away or press **Esc** to close it; it frees its memory a minute later. **Double-click** the tray icon to open Zero+, or make a single click do that in **Settings → Application**

#### 🔍 Quick search

<img src="docs/screenshots/quick-search.png" alt="Quick search" width="100%">

Press **Ctrl+K** anywhere (or click **Search** in the top bar):

- 🔎 Find any **device** (by name, IP, MAC, maker or your note), **eero**, **profile**, **page** or **setting**. Type "dns" and it takes you to the DNS setting
- ⚡ Run actions: **speed test**, **switch theme**, **restart the network**, and **pause** or **wake** a device right from the results
- ⌨️ Shortcuts: **Ctrl+R** to refresh, **Ctrl+,** for settings, arrow keys and **Enter** to pick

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

```mermaid
flowchart LR
  E["📧 Email or 📱 mobile code"] --> S["🔑 eero session"]
  A["🅰️ Sign in with Amazon"] --> S
  W["🌐 eero website"] --> S
  S --> V[("🔐 Encrypted on your PC<br/>Windows data protection")]
  S -->|"HTTPS, only to eero"| C["☁️ eero cloud"]
  A -.->|"your password and codes<br/>go only to Amazon"| AZ["🅰️ Amazon"]
```

| | What you type | Where you type it | What Zero+ keeps |
|---|---|---|---|
| 📧📱 **Email or mobile** | A one-time code from eero | In Zero+ | The eero session |
| 🅰️ **Amazon** | Your Amazon password and any two-step code | Amazon's own page, in a private window | The eero session (no Amazon token is kept) |
| 🌐 **eero website** | Your eero sign-in | eero's own page, in a private window | The eero session |

- **One-time codes** go to eero once and are never saved or logged.
- **The private sign-in window** keeps its storage in memory only: nothing is written to disk, and it's wiped when the window closes. It can only load Amazon and eero pages, and Zero+ can't read what you type in it.
- **Amazon sign-in uses PKCE**, so a sign-in code intercepted on the way back is useless without a secret only Zero+ holds. Zero+ trades the Amazon token for an eero session once, then discards it.
- **Before saving anything**, Zero+ checks the new session by loading your eero account. A sign-in that doesn't work, or an Amazon account that isn't linked to eero, is never saved.

### 🔐 How your sign-in is protected

- 🗝️ **Encrypted with Windows data protection.** With *Keep me signed in* on, the session is saved encrypted in `%APPDATA%\Zero+\session.bin`. Only your Windows account on this PC can decrypt it; copied to another PC or another user, the file is useless.
- 💨 **Or not saved at all.** With *Keep me signed in* off, it lives only in memory and is gone when Zero+ quits.
- 🧱 **Kept away from the app's screens.** The session stays in Zero+'s background process. The windows you see run sandboxed and only ever learn whether you're signed in.
- 🎯 **Sent only to eero.** Every request goes to eero's API, and Zero+ refuses requests to any other address.
- 🚪 **Signing out** deletes the saved session and tells eero to end it.
- 🔒 **Locked down.** Built on a current Electron with Chrome's security fixes, with its program files checked for tampering.

### 🌐 What Zero+ connects to

| Service | Why | When |
|---|---|---|
| ☁️ eero | Your network data and the changes you make | While Zero+ is running |
| 🅰️ Amazon | Sign in with Amazon | Only when you use it |
| 🐙 GitHub | Checking for and downloading updates | At launch and every 4 hours |
| 🌍 Google and Cloudflare | Checking whether your internet is working | Connection checks |

There's **no Zero+ server**, no analytics and no tracking.

### 💾 What stays on your PC

Everything lives in `%APPDATA%\Zero+`, on your PC only:

- your encrypted session;
- settings;
- device notes;
- device online history, speed test log and outage log (kept for 30, 90 or 365 days, your choice);
- the last data shown, so Zero+ opens instantly.

**Settings → Application → Clear data** wipes the history at any time.

### 🐞 Bug reports

- **Copy diagnostic report** and **Copy sign-in details** hide email addresses and phone numbers automatically, and never include passwords, codes or your session.
- **Report a problem** reminds you that GitHub issues are **public** before anything is posted.

### 🔄 Automatic updates

```mermaid
sequenceDiagram
  autonumber
  participant Z as ⚡ Zero+
  participant G as 🐙 GitHub Releases
  Z->>G: Is there a newer version? (at launch and every 4 hours)
  G-->>Z: Yes, here it is
  Z->>Z: Download quietly in the background
  Z-->>Z: 🔔 "Update ready"
  Note over Z: Installs silently the next time Zero+ restarts<br/>(no setup wizard), keeping your sign-in and settings
  Z-->>Z: 🗒️ Shows what's new in the update
```

After each update, Zero+ shows a short **What's new** list grouped into ✨ New, 🚀 Improved, 🔄 Changed and 🛠️ Fixed:

<img src="docs/screenshots/whats-new.png" alt="What's new window after an update" width="100%">

### ⚖️ The honest limits

- Anything running **as your Windows user**, including malware, could use your saved session the same way Zero+ does. That's true of any app that remembers a sign-in.
- The installer **isn't code-signed yet**. Download it only from the [releases page](https://github.com/JakeCoolnia/ZeroPlus/releases/latest).

### 🔍 Check it yourself

- The full source is public at **[ZeroPlus-source](https://github.com/JakeCoolnia/ZeroPlus-source)**.
- **Check your download hasn't been changed.** On the [release page](https://github.com/JakeCoolnia/ZeroPlus/releases/latest), each file shows its **sha256** fingerprint (it's also in the release notes). Run this in PowerShell in the folder you downloaded to, and check that the two match:

  ```powershell
  Get-FileHash .\ZeroPlus-Setup-*.exe -Algorithm SHA256
  ```

  Upper or lower case doesn't matter. If they don't match, don't run the file.

<p align="right"><sub><a href="#-contents">↑ Back to contents</a></sub></p>

---

## ❓ FAQ

<details>
<summary><b>Is Zero+ made by eero?</b></summary>

No. Zero+ is an independent app. See the notice below.
</details>

<details>
<summary><b>Why does Windows warn me when I install it?</b></summary>

New apps that aren't code-signed show a SmartScreen warning until enough people have installed them. Click **More info → Run anyway**.
</details>

<details id="smart-app-control">
<summary><b>Windows says "Smart App Control blocked an app". What can I do?</b></summary>

**Smart App Control** is a Windows 11 setting that blocks any app that isn't code-signed, and unlike the SmartScreen warning it has no **Run anyway** button. Zero+ isn't code-signed yet, so while it's on, Windows won't run the installer or Zero+ itself.

It's only ever on for PCs that started with a fresh install of Windows 11, and most PCs turn it off by themselves after a trial period. To check, open **Windows Security → App & browser control → Smart App Control settings**.

The only way to install Zero+ on that PC is to turn Smart App Control **Off**. Think about it first: it's a security feature, and on some versions of Windows you can't turn it back on without reinstalling Windows. Code-signing Zero+ would fix this for good.

If Zero+ is already installed and working, Smart App Control isn't on for your PC, and updates keep working as normal.
</details>

<details>
<summary><b>Can Zero+ see my eero password?</b></summary>

No. With email or mobile sign-in there's no password, just a one-time code. With **Sign in with Amazon**, you type your Amazon password and any two-step code on Amazon's own page in a private window, and Zero+ only receives the resulting eero session. Either way the session is stored encrypted on your PC.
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
<summary><b>What does Zero+ keep on my PC?</b></summary>

Your eero session (encrypted with Windows data protection), your settings, device notes, and history Zero+ records itself (device online times, speed tests, outages), all in `%APPDATA%\Zero+`. Nothing is sent anywhere except eero. See [Privacy and security](#️-privacy-and-security).
</details>

<details>
<summary><b>How do I remove everything?</b></summary>

Sign out in Zero+ (this also ends the session with eero), then uninstall it from **Settings → Apps → Installed apps → Zero+**. Uninstalling keeps your settings in case you reinstall; to remove those too, delete the `%APPDATA%\Zero+` folder.
</details>

<details>
<summary><b>Does it work with more than one eero network?</b></summary>

Yes. If your account manages several networks, switch between them from the network picker at the top of the sidebar.
</details>

<p align="right"><sub><a href="#-contents">↑ Back to contents</a></sub></p>

---

## 📜 Licence and source code

Zero+ is free software, licensed under the [GNU General Public License v3.0 or later](LICENSE). You're free to use, study, share and change it, as long as any version you share stays under the same licence with its source code available. It comes with no warranty.

🧑‍💻 **Source code:** the full source is at **[JakeCoolnia/ZeroPlus-source](https://github.com/JakeCoolnia/ZeroPlus-source)**. Anyone can check exactly what Zero+ does with their eero sign-in (see [Privacy and security](#️-privacy-and-security)), build it themselves, or suggest improvements.

<p align="right"><sub><a href="#-contents">↑ Back to contents</a></sub></p>

---

## ⚠️ Unofficial app

Zero+ uses eero's unofficial cloud API, the same one the eero mobile app talks to. It isn't made, endorsed or supported by eero or Amazon, and features may stop working if eero changes its service. eero is a trademark of eero LLC.

<p align="right"><sub><a href="#-contents">↑ Back to contents</a></sub></p>

<p align="center"><sub>Made with ⚡ for eero owners who live on their PC.</sub></p>
