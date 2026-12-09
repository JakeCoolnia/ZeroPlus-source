'use strict';
// The tray quick view: a small pop-up by the tray icon with the network at a glance (internet,
// eeros, devices, guest Wi-Fi, profile pausing, update progress, speed test). It hides when it
// loses focus and is let go a while later, so it only uses memory while you're looking at it.
const { app, BrowserWindow, screen } = require('electron');
const path = require('path');

const QUICK_W = 360;
const QUICK_H = 670; // fits everything on most screens; on short ones it scrolls

/**
 * @param {object} o
 * @param {() => import('electron').Tray | null} o.getTray
 * @param {number} o.freeAfterMs  how long a hidden pop-up is kept before it's let go
 * @param {() => { color: string }} o.applyNativeTheme  sets the theme and returns the title bar colours
 * @param {() => any} o.iconPath
 * @param {string | undefined} o.devUrl  the Vite dev server in development
 */
function createQuickView({ getTray, freeAfterMs, applyNativeTheme, iconPath, devUrl }) {
  let quick = null;
  let freeTimer = null;
  let hiddenAt = 0;

  function bounds() {
    const tray = getTray();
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

  function hide() {
    if (!quick || quick.isDestroyed() || !quick.isVisible()) return;
    hiddenAt = Date.now();
    quick.hide();
    clearTimeout(freeTimer);
    freeTimer = setTimeout(() => { if (quick && !quick.isDestroyed() && !quick.isVisible()) quick.destroy(); }, freeAfterMs);
  }

  function toggle({ demo = false } = {}) {
    if (quick && !quick.isDestroyed() && quick.isVisible()) return hide();
    // Clicking the tray icon while the pop-up is open first takes focus from it (which hides it);
    // that same click mustn't open it again.
    if (Date.now() - hiddenAt < 350) return;
    if (quick && !quick.isDestroyed()) {
      clearTimeout(freeTimer);
      quick.setBounds(bounds());
      quick.show();
      quick.focus();
      quick.webContents.send('quick:shown');
      return;
    }
    const bar = applyNativeTheme();
    quick = new BrowserWindow({
      ...bounds(),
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
      if (devUrl && url.startsWith(devUrl)) return;
      if (!url.startsWith('file://')) e.preventDefault();
    });
    q.once('ready-to-show', () => { if (!q.isDestroyed()) { q.show(); q.focus(); } });
    q.on('blur', hide);
    q.on('closed', () => { if (quick === q) quick = null; });
    const hash = demo ? 'quick-demo' : 'quick';
    if (devUrl) q.loadURL(`${devUrl}#${hash}`);
    else q.loadFile(path.join(__dirname, '..', 'dist', 'index.html'), { hash });
  }

  /** Close it for good (when Zero+ is about to quit). */
  function destroy() { if (quick && !quick.isDestroyed()) quick.destroy(); }

  return { toggle, hide, destroy };
}

module.exports = { createQuickView };
