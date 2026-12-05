'use strict';
const { app, BrowserWindow, ipcMain, shell, nativeTheme, clipboard, Tray, Menu, Notification, nativeImage, dialog, screen, powerMonitor, session, crashReporter } = require('electron');
const path = require('path');
const os = require('os');
const fs = require('fs');
const dns = require('dns').promises;
const store = require('./store.cjs');
const { EeroClient } = require('./eero-client.cjs');
const { Monitor, anyReachable, ping, inQuietHours } = require('./monitor.cjs');
const { drawIcon, drawIco, drawDot } = require('./icon.cjs');
const { wakeOnLan } = require('./wol.cjs');
const { signInWithAmazon, signInWithEeroWebsite } = require('./external-signin.cjs');
const { setupCrashHandling } = require('./crash.cjs');
const { PauseTimers } = require('./pause-timers.cjs');
const { UpdateWatch } = require('./update-watch.cjs');
const { fetchNotes } = require('./eero-notes.cjs');
const { AlertLog } = require('./alert-log.cjs');

// Data lives in %APPDATA%\Zero+. The app used to be called MeshDeck, so on first launch an old
// "MeshDeck" folder is moved across (sign-in, preferences, alert state and signal history all
// carry over). This must run before anything touches the data folder.
function dataFolder() {
  // For testing and screenshots: run a separate, signed-out copy with its own data folder.
  if (process.env.ZEROPLUS_DATA_DIR) return path.resolve(process.env.ZEROPLUS_DATA_DIR);
  const appData = app.getPath('appData');
  const current = path.join(appData, 'Zero+');
  const legacy = path.join(appData, 'MeshDeck');
  if (!fs.existsSync(current) && fs.existsSync(legacy)) {
    try {
      fs.renameSync(legacy, current);
    } catch (e) {
      // Files still in use (an older copy is running): keep using the old folder this time.
      console.warn('[data] could not move the MeshDeck folder:', e.message);
      return legacy;
    }
  }
  return current;
}
app.setPath('userData', dataFolder());
let quitting = false;
// Windows groups taskbar buttons, pins and notifications by this id and takes the icon and
// launch target from the Start menu shortcut that carries it. Development and test copies
// (electron.exe, or a packaged build on a temporary data folder) get their own id, so they can
// never hand the installed app's taskbar button or pins an Electron icon or target.
const RELEASE_APP_ID = 'com.zeroplus.app';
const APP_ID = app.isPackaged && !process.env.ZEROPLUS_DATA_DIR ? RELEASE_APP_ID : `${RELEASE_APP_ID}.dev`;

// Anything that slips through is written to errors.log (shown in Troubleshooting) instead of
// crashing the background process.
process.on('uncaughtException', (e) => { console.error(e); store.logError({ where: 'main', message: e?.message || String(e), stack: e?.stack }); });
process.on('unhandledRejection', (e) => { console.error(e); store.logError({ where: 'main', message: e?.message || String(e), stack: e?.stack }); });

// Settings → Application can turn graphics acceleration off for PCs with display glitches.
if (store.getPrefs().hardwareAcceleration === false) app.disableHardwareAcceleration();

// Native crashes (graphics, pages, helpers) go to errors.log, dumps stay on this PC, and a
// graphics crash switches acceleration off for the next start. See crash.cjs.
setupCrashHandling({
  app, crashReporter, store,
  isQuitting: () => quitting,
  onGpuFallback: () => {
    // Open windows show the change (and why) straight away.
    for (const w of BrowserWindow.getAllWindows()) if (!w.isDestroyed()) w.webContents.send('app:prefsChanged', store.getPrefs());
    notify(
      'Graphics acceleration turned off',
      'Zero+’s graphics crashed, which usually means a graphics driver problem. From the next start Zero+ draws without the graphics card. You can turn it back on in Settings → Application.',
      'application',
    );
  },
});

const START_HIDDEN = process.argv.includes('--hidden');
// While Zero+ sits in the tray, the window (and its memory) is let go after this long; the
// background monitor doesn't need it. Reopening builds a fresh one in about a second.
const FREE_WINDOW_AFTER_MS = Number(process.env.ZEROPLUS_FREE_WINDOW_MS) || 60_000;
let freeWindowTimer = null;
let tray = null;
let trayHintShown = false;

/**
 * The icon as a multi-size .ico, drawn once and cached in the data folder, so Windows picks a
 * pixel-exact size for the taskbar, title bar, tray and Start menu. Bump ICON_VERSION when the
 * artwork changes (a new file name also makes Windows refresh its icon cache).
 */
const ICON_VERSION = 2;
const ICON_FILE = path.join(app.getPath('userData'), `zeroplus-${ICON_VERSION}.ico`);
try {
  if (!fs.existsSync(ICON_FILE)) {
    fs.mkdirSync(path.dirname(ICON_FILE), { recursive: true });
    fs.writeFileSync(ICON_FILE, drawIco());
    for (const f of fs.readdirSync(path.dirname(ICON_FILE))) {
      if (/^zeroplus(-\d+)?\.ico$/.test(f) && f !== path.basename(ICON_FILE)) fs.rmSync(path.join(path.dirname(ICON_FILE), f), { force: true });
    }
  }
} catch (e) { console.warn('[icon]', e.message); }
const appIcon = fs.existsSync(ICON_FILE) ? nativeImage.createFromPath(ICON_FILE) : nativeImage.createFromBuffer(drawIcon(256));
const iconPath = () => (fs.existsSync(ICON_FILE) ? ICON_FILE : appIcon);

let autoUpdater = null;
try {
  ({ autoUpdater } = require('electron-updater'));
} catch (e) {
  console.warn('[updater] electron-updater not available:', e.message);
}
// electron-builder writes app-update.yml only when package.json has a publish target.
// Without it the updater can't know where to look, so update checks are switched off.
const UPDATES_CONFIGURED = !!autoUpdater && app.isPackaged && fs.existsSync(path.join(process.resourcesPath, 'app-update.yml'));

const DEV_URL = process.env.VITE_DEV_SERVER_URL;
let win = null;
let updaterState = { status: 'idle' };

/**
 * Tests only: ZEROPLUS_EERO_API points a test copy (one with its own ZEROPLUS_DATA_DIR) at the
 * fake eero server in test/mock-eero. Only addresses on this PC are accepted, so the installed app,
 * and your real sign-in, can never be sent anywhere else.
 */
function testApiBase() {
  const v = process.env.ZEROPLUS_EERO_API;
  if (!v || !process.env.ZEROPLUS_DATA_DIR) return undefined;
  try {
    const u = new URL(v);
    if (!/^https?:$/.test(u.protocol) || !['127.0.0.1', 'localhost', '[::1]'].includes(u.hostname)) return undefined;
    return u.origin;
  } catch { return undefined; }
}

const client = new EeroClient({
  getToken: () => store.getToken(),
  setToken: (token, persist) => store.setToken(token, persist),
  userAgent: `ZeroPlus/${app.getVersion()} (Windows; unofficial)`,
  baseUrl: testApiBase(),
});

// ---------- IPC helpers ----------
const ok = (data) => ({ ok: true, data });
const fail = (e) => ({
  ok: false,
  error: { message: e?.message || String(e), status: e?.status ?? 0, code: e?.code ?? null, reference: e?.reference ?? null },
});
function handle(channel, fn) {
  ipcMain.handle(channel, async (_event, ...args) => {
    try {
      return ok(await fn(...args));
    } catch (e) {
      return fail(e);
    }
  });
}

// ---------- Window ----------
/**
 * Tells Windows-facing parts of Electron (dialogs, prefers-color-scheme) which theme Zero+ uses,
 * and returns the title bar colours for it. The page then fine-tunes the bar via app:setTitleBar.
 */
function applyNativeTheme() {
  const pref = store.getPrefs().theme;
  nativeTheme.themeSource = pref === 'light' ? 'light' : pref === 'system' ? 'system' : 'dark';
  const light = pref === 'light' || (pref === 'system' && !nativeTheme.shouldUseDarkColors);
  if (light) return { color: '#f3f5f9', symbol: '#3a4357' };
  return pref === 'oled' ? { color: '#000000', symbol: '#aab2c5' } : { color: '#090b10', symbol: '#aab2c5' };
}

// ---------- Window size and position ----------
const MIN_W = 1040, MIN_H = 660;
/** The saved size and place, if it still fits on a connected screen (monitors come and go). */
function savedBounds() {
  const s = store.readJson('window.json', null);
  if (!s || !(s.width >= MIN_W) || !(s.height >= MIN_H)) return null;
  const size = { width: Math.round(s.width), height: Math.round(s.height), maximized: !!s.maximized };
  if (!Number.isFinite(s.x) || !Number.isFinite(s.y)) return size;
  const onScreen = screen.getAllDisplays().some(({ workArea: a }) =>
    s.x + 120 < a.x + a.width && s.x + s.width - 120 > a.x && s.y >= a.y - 8 && s.y + 40 < a.y + a.height);
  return onScreen ? { ...size, x: Math.round(s.x), y: Math.round(s.y) } : size;
}
let saveBoundsTimer = null;
function saveBounds() {
  clearTimeout(saveBoundsTimer);
  if (!win || win.isDestroyed() || win.isMinimized()) return;
  try { store.writeJson('window.json', { ...win.getNormalBounds(), maximized: win.isMaximized() }); } catch { /* not important */ }
}
const saveBoundsSoon = () => { clearTimeout(saveBoundsTimer); saveBoundsTimer = setTimeout(saveBounds, 800); };

function createWindow({ page, show = true } = {}) {
  const bar = applyNativeTheme();
  const saved = savedBounds();
  win = new BrowserWindow({
    width: saved?.width ?? 1380,
    height: saved?.height ?? 880,
    ...(saved && 'x' in saved ? { x: saved.x, y: saved.y } : {}),
    minWidth: MIN_W,
    minHeight: MIN_H,
    backgroundColor: bar.color,
    title: 'Zero+',
    show: false,
    titleBarStyle: 'hidden',
    titleBarOverlay: process.platform === 'win32' ? { color: bar.color, symbolColor: bar.symbol, height: 44 } : undefined,
    trafficLightPosition: { x: 16, y: 14 },
    icon: iconPath(),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
      devTools: !app.isPackaged,
    },
  });
  // The page never needs the camera, mic, location etc., and never embeds other sites.
  win.webContents.session.setPermissionRequestHandler((_wc, _perm, cb) => cb(false));
  win.webContents.on('will-attach-webview', (e) => e.preventDefault());

  // Maximising a hidden window would show it, so wait until it's shown (it may start in the tray).
  maximizeOnShow = !!saved?.maximized;
  win.once('ready-to-show', () => { if (show) reveal(); });
  if (trayProblem && process.platform === 'win32') win.setOverlayIcon(nativeImage.createFromBuffer(drawDot(16)), trayProblem);
  for (const ev of ['resize', 'move', 'maximize', 'unmaximize']) win.on(ev, saveBoundsSoon);
  // Closing the window keeps Zero+ running in the tray (so alerts keep working), unless turned off.
  win.on('close', (e) => {
    saveBounds();
    if (quitting || !store.getPrefs().keepInTray) return;
    e.preventDefault();
    win.hide();
    // After a minute in the tray, let the window go to free its memory.
    clearTimeout(freeWindowTimer);
    freeWindowTimer = setTimeout(() => { if (win && !win.isDestroyed() && !win.isVisible()) win.destroy(); }, FREE_WINDOW_AFTER_MS);
    if (!trayHintShown) {
      trayHintShown = true;
      notify('Zero+ is still running', 'It keeps watching your network from the tray. Right-click the tray icon to quit.');
    }
  });
  win.on('show', () => clearTimeout(freeWindowTimer));
  win.on('closed', () => {
    win = null;
    // With keep-in-tray off, closing the window quits Zero+: a hidden quick view mustn't keep it
    // running until it's let go a minute later.
    if (!store.getPrefs().keepInTray && quick && !quick.isDestroyed()) quick.destroy();
  });
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => {
    if (DEV_URL && url.startsWith(DEV_URL)) return;
    if (!url.startsWith('file://')) e.preventDefault();
  });

  // A page to open straight away (e.g. from clicking an alert) goes in the URL's #hash.
  const hash = page && /^[a-z-]+$/.test(page) ? page : undefined;
  if (DEV_URL) win.loadURL(hash ? `${DEV_URL}#${hash}` : DEV_URL);
  else win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'), hash ? { hash } : undefined);
}

// ---------- Tray, notifications, login item ----------
let maximizeOnShow = false;
function reveal() {
  if (!win || win.isDestroyed()) return;
  if (win.isMinimized()) win.restore();
  if (maximizeOnShow) { maximizeOnShow = false; win.maximize(); }
  win.show();
  win.focus();
}
function showWindow(page) {
  // No window (started in the tray, or let go to save memory): build one that opens on `page`.
  if (!win || win.isDestroyed()) return createWindow({ page });
  reveal();
  if (page) win.webContents.send('app:navigate', page);
}

// Notifications are kept referenced until they close: if one is garbage-collected while it's
// still on screen, clicking it does nothing. The cap stops the set growing without limit.
const liveNotifications = new Set();
function notify(title, body, page) {
  if (!Notification.isSupported()) return;
  const n = new Notification({ title, body, icon: appIcon, silent: false });
  const drop = () => liveNotifications.delete(n);
  n.on('click', () => { drop(); showWindow(page); });
  n.on('close', drop);
  n.on('failed', drop);
  liveNotifications.add(n);
  if (liveNotifications.size > 20) liveNotifications.delete(liveNotifications.values().next().value);
  n.show();
}

/**
 * Network status on the tray icon and taskbar button: a red dot and a tooltip such as
 * "Zero+ · Internet is down" while something is wrong.
 */
let trayProblem = null;
let badgeImage = null;
function trayBadgeImage() {
  if (badgeImage) return badgeImage;
  badgeImage = nativeImage.createEmpty();
  for (const [scaleFactor, size] of [[1, 16], [1.25, 20], [1.5, 24], [2, 32]]) {
    badgeImage.addRepresentation({ scaleFactor, buffer: drawIcon(size, { badge: true }) });
  }
  return badgeImage;
}
function setTrayStatus(problem) {
  if (problem === trayProblem) return;
  trayProblem = problem;
  if (tray && !tray.isDestroyed()) {
    tray.setImage(problem ? trayBadgeImage() : iconPath());
    tray.setToolTip(problem ? `Zero+ · ${problem}` : 'Zero+');
  }
  if (win && !win.isDestroyed() && process.platform === 'win32') {
    win.setOverlayIcon(problem ? nativeImage.createFromBuffer(drawDot(16)) : null, problem || '');
  }
}

function createTray() {
  if (tray) return;
  tray = new Tray(trayProblem ? trayBadgeImage() : iconPath());
  tray.setToolTip(trayProblem ? `Zero+ · ${trayProblem}` : 'Zero+');
  const menu = Menu.buildFromTemplate([
    { label: 'Open Zero+', click: () => showWindow() },
    { label: 'Quick view', click: () => toggleQuickView() },
    { label: 'Devices', click: () => showWindow('devices') },
    { label: 'Network map', click: () => showWindow('map') },
    { type: 'separator' },
    { label: 'Check network now', click: () => monitor.tick().catch(() => {}) },
    { type: 'separator' },
    { label: 'Quit Zero+', click: () => { quitting = true; app.quit(); } },
  ]);
  tray.setContextMenu(menu);
  tray.on('click', () => (store.getPrefs().trayClick === 'window' ? showWindow() : toggleQuickView()));
  // Double-clicking a tray icon is how many people open an app: open Zero+ (the pop-up hides
  // itself as the window takes focus).
  tray.on('double-click', () => showWindow());
}

// ---------- Tray quick view ----------
// A small pop-up by the tray icon with the network at a glance (internet, eeros, devices,
// profile pausing, speed test). It hides when it loses focus and is let go a minute later, so
// it only uses memory while you're looking at it.
const QUICK_W = 360;
const QUICK_H = 580;
let quick = null;
let quickFreeTimer = null;
let quickHiddenAt = 0;

function quickViewBounds() {
  const tb = tray && !tray.isDestroyed() ? tray.getBounds() : null;
  const point = tb && tb.width ? { x: tb.x + tb.width / 2, y: tb.y + tb.height / 2 } : screen.getCursorScreenPoint();
  const area = screen.getDisplayNearestPoint(point).workArea;
  const gap = 10;
  const height = Math.min(QUICK_H, area.height - 2 * gap); // short screens: it scrolls instead
  const x = Math.min(Math.max(Math.round(point.x - QUICK_W / 2), area.x + gap), area.x + area.width - QUICK_W - gap);
  // Taskbar at the bottom (the usual): sit just above it; otherwise just below the top edge.
  const y = point.y > area.y + area.height / 2 ? area.y + area.height - height - gap : area.y + gap;
  return { x, y, width: QUICK_W, height };
}

function hideQuickView() {
  if (!quick || quick.isDestroyed() || !quick.isVisible()) return;
  quickHiddenAt = Date.now();
  quick.hide();
  clearTimeout(quickFreeTimer);
  quickFreeTimer = setTimeout(() => { if (quick && !quick.isDestroyed() && !quick.isVisible()) quick.destroy(); }, FREE_WINDOW_AFTER_MS);
}

function toggleQuickView({ demo = false } = {}) {
  if (quick && !quick.isDestroyed() && quick.isVisible()) return hideQuickView();
  // Clicking the tray icon while the pop-up is open first takes focus from it (which hides it);
  // that same click mustn't open it again.
  if (Date.now() - quickHiddenAt < 350) return;
  if (quick && !quick.isDestroyed()) {
    clearTimeout(quickFreeTimer);
    quick.setBounds(quickViewBounds());
    quick.show();
    quick.focus();
    quick.webContents.send('quick:shown');
    return;
  }
  const bar = applyNativeTheme();
  quick = new BrowserWindow({
    ...quickViewBounds(),
    frame: false,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    show: false,
    title: 'Zero+ quick view',
    backgroundColor: bar.color,
    icon: iconPath(),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
      devTools: !app.isPackaged,
    },
  });
  const q = quick;
  q.webContents.session.setPermissionRequestHandler((_wc, _perm, cb) => cb(false));
  q.webContents.on('will-attach-webview', (e) => e.preventDefault());
  q.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  q.webContents.on('will-navigate', (e, url) => {
    if (DEV_URL && url.startsWith(DEV_URL)) return;
    if (!url.startsWith('file://')) e.preventDefault();
  });
  q.once('ready-to-show', () => { if (!q.isDestroyed()) { q.show(); q.focus(); } });
  q.on('blur', hideQuickView);
  q.on('closed', () => { if (quick === q) quick = null; });
  const hash = demo ? 'quick-demo' : 'quick';
  if (DEV_URL) q.loadURL(`${DEV_URL}#${hash}`);
  else q.loadFile(path.join(__dirname, '..', 'dist', 'index.html'), { hash });
}

function applyLoginItem() {
  const { startAtLogin } = store.getPrefs();
  // In development the app runs through electron.exe, so pass the app folder too.
  const args = app.isPackaged ? ['--hidden'] : [path.resolve(__dirname, '..'), '--hidden'];
  app.setLoginItemSettings({ openAtLogin: !!startAtLogin, path: process.execPath, args });
}

/**
 * In development, keep a "Zero+ (dev)" Start menu shortcut with the app's id and icon so Windows
 * shows its notifications. It's named apart from the installer's "Zero+" shortcut so the two
 * never overwrite each other. Old development shortcuts (MeshDeck, Electron, or a "Zero+" one
 * pointing at electron.exe) are removed: one that carried the installed app's id made Windows show
 * the installed app with an Electron icon and pin electron.exe. The installed "Zero+" shortcut is
 * left alone.
 */
function fixShortcutAppId() {
  if (process.platform !== 'win32' || app.isPackaged || process.env.ZEROPLUS_DATA_DIR) return;
  const dir = path.join(app.getPath('appData'), 'Microsoft', 'Windows', 'Start Menu', 'Programs');
  const lnk = path.join(dir, 'Zero+ (dev).lnk');
  const isDevShortcut = (p) => { try { return /electron\.exe$/i.test(shell.readShortcutLink(p).target); } catch { return false; } };
  try {
    for (const old of ['MeshDeck.lnk', 'Electron.lnk', 'Zero+.lnk'].map((n) => path.join(dir, n))) {
      if (fs.existsSync(old) && isDevShortcut(old)) fs.unlinkSync(old);
    }
    const ico = ICON_FILE;
    if (!fs.existsSync(ico)) return;
    shell.writeShortcutLink(lnk, fs.existsSync(lnk) ? 'replace' : 'create', {
      target: process.execPath,
      args: `"${path.resolve(__dirname, '..')}"`,
      cwd: path.resolve(__dirname, '..'),
      description: 'Zero+ for eero',
      icon: ico,
      iconIndex: 0,
      appUserModelId: APP_ID,
    });
  } catch { /* ignore */ }
}

const sendAll = (channel, payload) => { for (const w of BrowserWindow.getAllWindows()) if (!w.isDestroyed()) w.webContents.send(channel, payload); };
// Every alert Zero+ raises, for the bell's "From Zero+" tab (alerts.json).
const alertLog = new AlertLog({ store, onChange: (state) => sendAll('alerts:changed', state) });
const record = (entry) => { try { alertLog.add(entry); } catch (e) { console.warn('[alerts]', e?.message); } };

// Timed pauses ("pause for an hour") and the guest Wi-Fi timer: kept and run here, so they work
// with the window closed. What they announce goes into the alert history too.
const pauseTimers = new PauseTimers({
  client, store,
  notify: (title, body, page) => { record({ kind: 'timer', title, body, page }); notify(title, body, page); },
  onChange: (list) => sendAll('pause:changed', list),
});
// eeroOS update progress: followed here, so it carries on with the window closed. Its "finished"
// alert follows the eeroOS update alert's switch and quiet hours, like the monitor's alerts.
const updateWatch = new UpdateWatch({
  client, store,
  notify: (kind, title, body, page) => {
    const prefs = store.getPrefs();
    if (!prefs.alertsEnabled || prefs.alertEeroUpdate === false) return;
    const quiet = inQuietHours(prefs);
    record({ kind, title, body, page, quiet });
    if (!quiet) notify(title, body, page);
  },
  onChange: (state) => sendAll('updaterun:changed', state),
});
const deviceKey = (d) => `device:${String(d?.mac ?? '').replace(/[^0-9a-f]/gi, '').toLowerCase()}`;
const monitor = new Monitor({
  client, store, notify, record, onStatus: setTrayStatus, onBattery: () => powerMonitor.isOnBatteryPower(),
  onDevices: (devices) => pauseTimers.observeDevices(devices, deviceKey),
  onNetwork: (nid, net) => { pauseTimers.observeGuest(nid, net?.guest_network?.enabled); updateWatch.observe(nid, net?.updates); },
  releaseNotes: (url) => fetchNotes(url, testApiBase()),
  // While eeroOS updates, eeros restart and phones drop off Wi‑Fi: those alerts would all be false alarms.
  holdAlert: (kind) => ['eero', 'internet', 'presence'].includes(kind) && updateWatch.holdsAlerts(),
});

// ---------- Updater ----------
function sendUpdater(status, extra = {}) {
  updaterState = { status, ...extra, at: new Date().toISOString() };
  if (win && !win.isDestroyed()) win.webContents.send('updater:event', updaterState);
}

function applyUpdaterPrefs() {
  if (!autoUpdater) return;
  const prefs = store.getPrefs();
  autoUpdater.autoDownload = !!prefs.autoDownloadUpdates;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.allowPrerelease = prefs.updateChannel === 'beta';
}

function setupUpdater() {
  if (!UPDATES_CONFIGURED) return;
  applyUpdaterPrefs();
  autoUpdater.on('checking-for-update', () => sendUpdater('checking'));
  autoUpdater.on('update-available', (info) => {
    sendUpdater('available', { version: info.version, releaseDate: info.releaseDate, releaseNotes: info.releaseNotes || null });
    // Without background downloads, still say when there's something new.
    if (!autoUpdater.autoDownload) notifyOnce(`available:${info.version}`, `Zero+ ${info.version} is available`, 'Open Settings → Application to download it.');
  });
  autoUpdater.on('update-not-available', (info) => sendUpdater('none', { version: info?.version }));
  autoUpdater.on('download-progress', (p) =>
    sendUpdater('downloading', { percent: p.percent, bytesPerSecond: p.bytesPerSecond, transferred: p.transferred, total: p.total }),
  );
  autoUpdater.on('update-downloaded', (info) => {
    sendUpdater('downloaded', { version: info.version });
    notifyOnce(`ready:${info.version}`, `Zero+ ${info.version} is ready`, 'It installs the next time Zero+ restarts. Click to restart now from Settings → Application.');
  });
  autoUpdater.on('error', (err) => sendUpdater('error', { message: err?.message || 'Update failed' }));

  // Check soon after launch, then every 4 hours. The setting is read each time, so turning
  // automatic checks on or off takes effect without restarting.
  const autoCheck = () => { if (store.getPrefs().autoCheckUpdates) autoUpdater.checkForUpdates().catch(() => {}); };
  setTimeout(autoCheck, 6000);
  setInterval(autoCheck, 1000 * 60 * 60 * 4);
}

/** One desktop notification per update version, however often the check runs. */
const notified = new Set();
function notifyOnce(key, title, body) {
  if (notified.has(key)) return;
  notified.add(key);
  notify(title, body, 'application');
}

function requireUpdater() {
  if (!autoUpdater) throw new Error('The updater module is not installed.');
  if (!app.isPackaged) throw new Error('Update checks run in the installed app. You are running a development build.');
  if (!UPDATES_CONFIGURED) throw new Error('This build has no update server set up. Install new versions by running the new installer.');
}

// ---------- Network check ----------
async function netcheck() {
  const targets = [
    { label: 'eero cloud API', host: 'api-user.e2ro.com', url: 'https://api-user.e2ro.com/2.2/' },
    { label: 'Cloudflare', host: 'one.one.one.one', url: 'https://one.one.one.one/' },
    { label: 'Google', host: 'www.google.com', url: 'https://www.google.com/generate_204' },
  ];
  return Promise.all(
    targets.map(async (t) => {
      const r = { label: t.label, host: t.host, address: null, dnsMs: null, httpMs: null, ok: false, error: null };
      try {
        const s = performance.now();
        const a = await dns.lookup(t.host);
        r.dnsMs = Math.round(performance.now() - s);
        r.address = a.address;
      } catch {
        r.error = 'DNS lookup failed';
        return r;
      }
      try {
        const s = performance.now();
        await fetch(t.url, { method: 'GET', signal: AbortSignal.timeout(8000) });
        r.httpMs = Math.round(performance.now() - s);
        r.ok = true;
      } catch {
        r.error = 'HTTPS request failed';
      }
      return r;
    }),
  );
}

// ---------- IPC ----------
function registerIpc() {
  handle('auth:status', () => ({ signedIn: !!store.getToken(), remembered: store.isPersisted() }));
  handle('auth:login', (identifier) => client.login(identifier));
  handle('auth:resend', () => client.resend());
  handle('auth:verify', (code, remember) => client.verify(code, remember !== false));
  handle('auth:logout', () => client.logout());
  // Accounts linked to Amazon (including Amazon two-step verification), or set up on eero's website.
  let outsideSignIn = null;
  const outside = (fn) => (remember) => {
    if (outsideSignIn) throw new Error('A sign-in window is already open.');
    outsideSignIn = fn({ BrowserWindow, session, app, parent: win && !win.isDestroyed() ? win : null, client, remember: remember !== false })
      .finally(() => { outsideSignIn = null; });
    return outsideSignIn;
  };
  handle('auth:amazon', outside(signInWithAmazon));
  handle('auth:eeroWebsite', outside(signInWithEeroWebsite));

  handle('eero:request', ({ method, path: p, body, opts } = {}) => client.request(method, p, { body, form: !!opts?.form, maxAge: Math.max(0, Math.min(60_000, Number(opts?.maxAge) || 0)) }));
  handle('eero:log', () => client.log);
  handle('eero:clearLog', () => {
    client.log = [];
    return true;
  });

  handle('app:info', () => ({
    name: app.getName(),
    version: app.getVersion(),
    packaged: app.isPackaged,
    electron: process.versions.electron,
    chrome: process.versions.chrome,
    node: process.versions.node,
    v8: process.versions.v8,
    platform: process.platform,
    arch: process.arch,
    osRelease: os.release(),
    locale: app.getLocale(),
    userData: app.getPath('userData'),
    updaterAvailable: !!autoUpdater,
    updatesConfigured: UPDATES_CONFIGURED,
  }));
  handle('app:getPrefs', () => store.getPrefs());
  handle('app:setPrefs', (patch) => {
    const next = store.setPrefs(patch);
    applyUpdaterPrefs();
    if (patch && 'startAtLogin' in patch) applyLoginItem();
    if (patch && 'theme' in patch) applyNativeTheme();
    // Turning automatic speed tests on runs the first one soon, if one is due.
    if (patch && Number(patch.speedSchedule) > 0) setTimeout(() => monitor.tick().catch(() => {}), 3000);
    if (patch && 'historyDays' in patch) store.pruneHistory(next.historyDays);
    return next;
  });
  const HEX = /^#[0-9a-f]{6}$/i;
  handle('app:setTitleBar', (color, symbol) => {
    if (!win || win.isDestroyed() || process.platform !== 'win32' || !HEX.test(String(color)) || !HEX.test(String(symbol))) return false;
    win.setTitleBarOverlay({ color, symbolColor: symbol, height: 44 });
    win.setBackgroundColor(color);
    return true;
  });
  handle('app:wake', (mac) => wakeOnLan(mac));
  handle('app:outages', () => store.getOutages());
  handle('app:speedLog', () => store.readJson('speedlog.json', []));
  handle('app:timeline', () => store.readJson('timeline.json', { devices: {} }));
  // Timed pauses: the page pauses with eero, then hands over the request that resumes it.
  handle('app:weeklySummary', () => monitor.summary(store.getPrefs()));
  handle('pause:list', () => pauseTimers.list());
  handle('pause:set', (timer) => pauseTimers.set(timer));
  handle('pause:cancel', (key) => pauseTimers.cancel(String(key ?? '')));
  // Alert history (the bell's "From Zero+" tab).
  handle('alerts:list', () => alertLog.state());
  handle('alerts:seen', () => alertLog.markSeen());
  handle('alerts:clear', () => alertLog.clear());
  handle('updaterun:get', () => updateWatch.state());
  handle('updaterun:begin', (nid) => updateWatch.begin({ nid, source: 'zeroplus' }));
  handle('updaterun:dismiss', () => updateWatch.dismiss());
  handle('app:notes', () => store.readJson('notes.json', {}));
  handle('app:setNote', (mac, text) => {
    const key = String(mac ?? '').replace(/[^0-9a-f]/gi, '').toLowerCase();
    if (key.length !== 12) throw new Error('That device has no MAC address to attach a note to.');
    const notes = store.readJson('notes.json', {});
    const clean = String(text ?? '').slice(0, 2000).trim();
    if (clean) notes[key] = clean; else delete notes[key];
    store.writeJson('notes.json', notes);
    return notes;
  });
  handle('app:logError', (entry) => {
    const str = (v, n) => (v == null ? undefined : String(v).slice(0, n));
    store.logError({ where: str(entry?.where, 80) || 'page', message: str(entry?.message, 500), stack: str(entry?.stack, 4000) });
    return true;
  });
  handle('app:errorLog', () => store.readErrors(50));
  // When eero's servers can't be reached: what this PC can still see for itself.
  handle('app:localCheck', async () => {
    const st = store.getMonitorState();
    const ifaces = Object.values(os.networkInterfaces()).flat().filter((n) => n && n.family === 'IPv4' && !n.internal);
    const [internet, gateway] = await Promise.all([
      anyReachable(['https://www.google.com/generate_204', 'https://one.one.one.one/']),
      ping(st.gatewayIp),
    ]);
    return { connected: ifaces.length > 0, localIp: ifaces[0]?.address ?? null, gatewayIp: st.gatewayIp ?? null, gatewayUp: gateway, internet, at: new Date().toISOString() };
  });
  // Restore Zero+'s own history from a backup, merged with what's already here.
  handle('app:importLocal', (data) => store.importLocal(data));
  handle('app:clearLocalData', () => { store.clearLocalData(); sendAll('alerts:changed', alertLog.reload()); return true; });
  handle('app:clearOutages', () => { store.clearOutages(); return true; });
  handle('app:testNotification', () => { notify('Zero+ alerts are on', 'This is how network alerts will look.', 'application'); return true; });
  handle('app:checkNow', async () => { await monitor.tick(); return true; });
  // Quick view: open the full window (optionally on a page), close the pop-up, or (test copies
  // only) open it in demo mode.
  handle('quick:openMain', (page) => { hideQuickView(); showWindow(typeof page === 'string' ? page : undefined); return true; });
  handle('quick:close', () => { hideQuickView(); return true; });
  handle('quick:open', (demo) => {
    toggleQuickView({ demo: !!demo && (!app.isPackaged || !!process.env.ZEROPLUS_DATA_DIR) });
    return true;
  });
  // Save / open text files (backups) through the normal Windows dialogs.
  handle('app:saveFile', async (defaultName, content, kind) => {
    const ext = /^[a-z0-9]{1,5}$/i.test(String(kind?.ext ?? '')) ? String(kind.ext) : 'json';
    const label = typeof kind?.label === 'string' && kind.label.length < 60 ? kind.label : 'Zero+ backup';
    const r = await dialog.showSaveDialog(win, { defaultPath: path.join(app.getPath('documents'), String(defaultName || `zeroplus.${ext}`)), filters: [{ name: label, extensions: [ext] }] });
    if (r.canceled || !r.filePath) return { saved: false };
    fs.writeFileSync(r.filePath, String(content ?? ''), 'utf8');
    return { saved: true, path: r.filePath };
  });
  handle('app:openFile', async () => {
    const r = await dialog.showOpenDialog(win, { properties: ['openFile'], filters: [{ name: 'Zero+ backup', extensions: ['json'] }] });
    if (r.canceled || !r.filePaths[0]) return null;
    const p = r.filePaths[0];
    if (fs.statSync(p).size > 20_000_000) throw new Error('That file is too large to be a Zero+ backup.');
    return { name: path.basename(p), content: fs.readFileSync(p, 'utf8') };
  });
  handle('app:openData', () => shell.openPath(app.getPath('userData')));
  handle('app:openExternal', (url) => {
    if (typeof url !== 'string' || !/^https:\/\//i.test(url)) throw new Error('Only https links can be opened.');
    return shell.openExternal(url);
  });
  handle('app:relaunch', () => {
    app.relaunch();
    app.exit(0);
  });
  handle('app:netcheck', () => netcheck());
  // eero's release notes live on a public CDN; only that host is allowed (electron/eero-notes.cjs).
  handle('app:fetchPublic', (url) => fetchNotes(url, testApiBase()));
  handle('app:copy', (text) => {
    clipboard.writeText(String(text ?? ''));
    return true;
  });

  handle('updater:state', () => updaterState);
  handle('updater:check', async () => {
    requireUpdater();
    const r = await autoUpdater.checkForUpdates();
    return { version: r?.updateInfo?.version ?? null };
  });
  handle('updater:download', async () => {
    requireUpdater();
    await autoUpdater.downloadUpdate();
    return true;
  });
  handle('updater:install', () => {
    requireUpdater();
    // Silent: no setup wizard. Zero+ closes, updates and opens again by itself.
    setImmediate(() => autoUpdater.quitAndInstall(true, true));
    return true;
  });
}

// ---------- Lifecycle ----------
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => showWindow());
  app.setAppUserModelId(APP_ID);
  app.on('before-quit', () => { quitting = true; });
  app.whenReady().then(() => {
    // No menu bar in the installed app: it also removes the reload / dev tools shortcuts.
    if (app.isPackaged) Menu.setApplicationMenu(null);
    // A brand-new install (never signed in, no "What's new" seen yet) starts on the current
    // version, so the update catalog only appears after a real update. Existing users who
    // update from a version without this setting still get it once.
    if (!store.getPrefs().lastSeenVersion && !store.getToken()) store.setPrefs({ lastSeenVersion: app.getVersion() });
    fixShortcutAppId();
    registerIpc();
    if (!(START_HIDDEN && store.getPrefs().keepInTray)) createWindow();
    createTray();
    applyLoginItem();
    setupUpdater();
    app.on('before-quit', saveBounds);
    monitor.start();
    pauseTimers.fire(); // anything that came due while Zero+ was closed
    updateWatch.resume(); // an eeroOS update that was running when Zero+ closed
    // Sleep and wake: check soon after waking (once Wi‑Fi has reconnected), and switch to a
    // slower check rhythm on battery.
    powerMonitor.on('suspend', () => monitor.pause());
    powerMonitor.on('resume', () => { monitor.resume(15_000); setTimeout(() => { pauseTimers.fire(); updateWatch.resume(); }, 15_000); });
    powerMonitor.on('on-battery', () => monitor.reschedule());
    powerMonitor.on('on-ac', () => monitor.reschedule());
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) showWindow();
    });
  });
  app.on('window-all-closed', () => {
    // With keep-in-tray on, the window hides instead of closing, so this only runs when quitting.
    if (process.platform !== 'darwin' && !store.getPrefs().keepInTray) app.quit();
  });
}
