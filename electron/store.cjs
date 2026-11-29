'use strict';
/**
 * Local storage for the main process.
 * - The eero session token is encrypted with Electron safeStorage (Windows DPAPI),
 *   so it can only be read by your Windows user account.
 * - App preferences are stored as plain JSON.
 */
const { app, safeStorage } = require('electron');
const fs = require('fs');
const path = require('path');

const DEFAULT_PREFS = {
  autoCheckUpdates: true,
  autoDownloadUpdates: true,
  updateChannel: 'stable',
  refreshInterval: 60,
  accent: 'blue',
  theme: 'dark', // 'dark' | 'light' | 'oled' | 'system'
  accentCustom: '', // #hex when accent is 'custom'
  lastSeenVersion: '', // version whose "What's new" was last shown
  confirmDangerous: true,
  lastNetworkId: null,
  planDown: 0,
  planUp: 0,
  planName: '',
  // Background & alerts
  keepInTray: true,
  startAtLogin: false,
  alertsEnabled: true,
  alertInternet: true,
  alertEeroOffline: true,
  alertNewDevice: true,
  alertPresence: true,
  alertDataCap: true,
  watched: [], // [{ mac, name }] devices to announce arriving / leaving
  // Monthly data allowance (GB, 0 = off) and the day the billing month starts
  capGB: 0,
  capResetDay: 1,
};

const file = (name) => path.join(app.getPath('userData'), name);
const ensureDir = () => fs.mkdirSync(app.getPath('userData'), { recursive: true });
/** Write via a temp file and rename, so a crash or power cut mid-write can't leave a half-written file. */
function writeAtomic(f, data) {
  ensureDir();
  const tmp = `${f}.tmp`;
  fs.writeFileSync(tmp, data);
  fs.renameSync(tmp, f);
}

let tokenCache; // undefined = not loaded yet
let persisted = false;

function getToken() {
  if (tokenCache !== undefined) return tokenCache;
  try {
    const buf = fs.readFileSync(file('session.bin'));
    tokenCache = safeStorage.isEncryptionAvailable() ? safeStorage.decryptString(buf) : null;
    persisted = !!tokenCache;
  } catch {
    tokenCache = null;
  }
  return tokenCache;
}

// persist defaults to the current mode, so token refreshes keep "remember me" as chosen.
function setToken(token, persist = persisted) {
  tokenCache = token || null;
  const f = file('session.bin');
  if (!token || !persist || !safeStorage.isEncryptionAvailable()) {
    try { fs.unlinkSync(f); } catch { /* none */ }
    persisted = false;
    return;
  }
  writeAtomic(f, safeStorage.encryptString(token));
  persisted = true;
}

function isPersisted() {
  getToken();
  return persisted;
}

// Prefs are read often (monitor ticks, window close, updater), so keep them in memory
// and only touch the disk on the first read and on writes.
let prefsCache = null;
function getPrefs() {
  if (!prefsCache) {
    try {
      prefsCache = { ...DEFAULT_PREFS, ...JSON.parse(fs.readFileSync(file('prefs.json'), 'utf8')) };
    } catch {
      prefsCache = { ...DEFAULT_PREFS };
    }
  }
  return { ...prefsCache };
}

const ALLOWED_PREFS = new Set(Object.keys(DEFAULT_PREFS));
function setPrefs(patch) {
  const next = getPrefs();
  for (const [k, v] of Object.entries(patch || {})) if (ALLOWED_PREFS.has(k)) next[k] = v;
  writeAtomic(file('prefs.json'), JSON.stringify(next, null, 2));
  prefsCache = next;
  return { ...next };
}

/** The background monitor's memory (known devices, last eero/internet state, presence). */
function getMonitorState() {
  try { return JSON.parse(fs.readFileSync(file('monitor.json'), 'utf8')); } catch { return {}; }
}
function setMonitorState(state) {
  writeAtomic(file('monitor.json'), JSON.stringify(state));
}

/** Internet outages seen by the monitor: [{ start, end|null, detectedBy, approx? }], newest last. */
const MAX_OUTAGES = 500;
function getOutages() {
  try {
    const v = JSON.parse(fs.readFileSync(file('outages.json'), 'utf8'));
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}
function setOutages(list) {
  writeAtomic(file('outages.json'), JSON.stringify(list.slice(-MAX_OUTAGES)));
}
function clearOutages() {
  try { fs.unlinkSync(file('outages.json')); } catch { /* none */ }
}

module.exports = { getToken, setToken, isPersisted, getPrefs, setPrefs, DEFAULT_PREFS, getMonitorState, setMonitorState, getOutages, setOutages, clearOutages };
