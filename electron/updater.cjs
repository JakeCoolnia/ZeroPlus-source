'use strict';
// Zero+'s own updates (electron-updater, from GitHub Releases): checks at launch and every 4 hours,
// downloads in the background, and tells the window and the desktop what's happening.

/**
 * @param {object} o
 * @param {any} o.autoUpdater  electron-updater's autoUpdater, or null when it isn't installed
 * @param {boolean} o.configured  an installed build with an update server set up
 * @param {boolean} o.packaged
 * @param {{ getPrefs(): any }} o.store
 * @param {(title: string, body: string, page: string) => void} o.notify
 * @param {() => import('electron').BrowserWindow | null} o.getWindow
 */
function createUpdater({ autoUpdater, configured, packaged, store, notify, getWindow }) {
  let state = { status: 'idle' };
  const notified = new Set();

  function send(status, extra = {}) {
    state = { status, ...extra, at: new Date().toISOString() };
    const win = getWindow();
    if (win && !win.isDestroyed()) win.webContents.send('updater:event', state);
  }

  /** One desktop notification per update version, however often the check runs. */
  function notifyOnce(key, title, body) {
    if (notified.has(key)) return;
    notified.add(key);
    notify(title, body, 'application');
  }

  function applyPrefs() {
    if (!autoUpdater) return;
    const prefs = store.getPrefs();
    autoUpdater.autoDownload = !!prefs.autoDownloadUpdates;
    autoUpdater.autoInstallOnAppQuit = true;
    autoUpdater.allowPrerelease = prefs.updateChannel === 'beta';
  }

  function setup() {
    if (!configured) return;
    applyPrefs();
    autoUpdater.on('checking-for-update', () => send('checking'));
    autoUpdater.on('update-available', (info) => {
      send('available', { version: info.version, releaseDate: info.releaseDate, releaseNotes: info.releaseNotes || null });
      // Without background downloads, still say when there's something new.
      if (!autoUpdater.autoDownload) notifyOnce(`available:${info.version}`, `Zero+ ${info.version} is available`, 'Open Settings → Application to download it.');
    });
    autoUpdater.on('update-not-available', (info) => send('none', { version: info?.version }));
    autoUpdater.on('download-progress', (p) =>
      send('downloading', { percent: p.percent, bytesPerSecond: p.bytesPerSecond, transferred: p.transferred, total: p.total }),
    );
    autoUpdater.on('update-downloaded', (info) => {
      send('downloaded', { version: info.version });
      notifyOnce(`ready:${info.version}`, `Zero+ ${info.version} is ready`, 'It installs the next time Zero+ restarts. Click to restart now from Settings → Application.');
    });
    autoUpdater.on('error', (err) => send('error', { message: err?.message || 'Update failed' }));

    // Check soon after launch, then every 4 hours. The setting is read each time, so turning
    // automatic checks on or off takes effect without restarting.
    const autoCheck = () => { if (store.getPrefs().autoCheckUpdates) autoUpdater.checkForUpdates().catch(() => {}); };
    setTimeout(autoCheck, 6000);
    setInterval(autoCheck, 1000 * 60 * 60 * 4);
  }

  /** Throws a readable reason when this copy can't check for or install updates. */
  function requireReady() {
    if (!autoUpdater) throw new Error('The updater module is not installed.');
    if (!packaged) throw new Error('Update checks run in the installed app. You are running a development build.');
    if (!configured) throw new Error('This build has no update server set up. Install new versions by running the new installer.');
  }

  return { state: () => state, setup, applyPrefs, requireReady };
}

module.exports = { createUpdater };
