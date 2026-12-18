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
  trayClick: 'quick', // 'quick' (small pop-up) | 'window' (open Zero+)
  startAtLogin: false,
  alertsEnabled: true,
  alertInternet: true,
  alertEeroOffline: true,
  alertNewDevice: true,
  alertPresence: true,
  alertDataCap: true,
  alertSlowSpeed: true, // a speed test well below your plan
  slowSpeedPct: 50, // …below this % of the plan's download speed
  alertEeroUpdate: true, // an eeroOS update is ready
  weeklySummary: true, // a short summary every Monday morning
  watched: [], // [{ mac, name }] devices to announce arriving / leaving
  alertDeviceData: true, // a device passes its daily data limit (eero Plus)
  dataAlerts: [], // [{ mac, name, gb }] daily data limits per device
  // Monthly data allowance (GB, 0 = off) and the day the billing month starts
  capGB: 0,
  capResetDay: 1,
  // Quiet hours: no network alerts between these times (24-hour "HH:MM", local time)
  quietHours: false,
  quietStart: '22:00',
  quietEnd: '07:00',
  quietAllowInternet: true, // still say when the internet goes down
  // Automatic speed tests every N hours (0 = off)
  speedSchedule: 0,
  // Scheduled eero restart: 'off', 'daily' or a weekday ('0' = Sunday … '6'), at restartTime (24-hour "HH:MM")
  restartDay: 'off',
  restartTime: '04:00',
  // How long to keep the outage log and speed test log (days)
  historyDays: 90,
  // Turn off for PCs with display glitches (takes effect after a restart)
  hardwareAcceleration: true,
  gpuAutoDisabledAt: '', // set when a graphics crash switched acceleration off automatically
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

/** Small JSON files (window position, speed log, device timeline, notes). */
function readJson(name, fallback) {
  try { return JSON.parse(fs.readFileSync(file(name), 'utf8')) ?? fallback; } catch { return fallback; }
}
function writeJson(name, value) {
  writeAtomic(file(name), JSON.stringify(value));
}

/** errors.log: one JSON line per error, trimmed to the newest half once it passes 256 KB. */
const MAX_LOG = 256 * 1024;
const EOL = String.fromCharCode(10);
function logError(entry) {
  try {
    ensureDir();
    const f = file('errors.log');
    fs.appendFileSync(f, JSON.stringify({ at: new Date().toISOString(), ...entry }) + EOL);
    if (fs.statSync(f).size > MAX_LOG) {
      const lines = fs.readFileSync(f, 'utf8').trim().split(EOL);
      writeAtomic(f, lines.slice(Math.floor(lines.length / 2)).join(EOL) + EOL);
    }
  } catch { /* logging must never throw */ }
}
function readErrors(limit = 50) {
  try {
    return fs.readFileSync(file('errors.log'), 'utf8').trim().split(EOL).filter(Boolean).slice(-limit)
      .map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
  } catch { return []; }
}

const DAY = 24 * 60 * 60 * 1000;
const keepDays = (d) => Math.max(7, Math.min(3650, Number(d) || 90));

/** Drop outages and speed results older than the history setting. */
function pruneHistory(days = getPrefs().historyDays) {
  const cutoff = Date.now() - keepDays(days) * DAY;
  const outages = getOutages();
  const keptOutages = outages.filter((o) => !o.end || Date.parse(o.end) >= cutoff);
  if (keptOutages.length !== outages.length) setOutages(keptOutages);
  const log = readJson('speedlog.json', []);
  if (Array.isArray(log)) {
    const kept = log.filter((r) => Date.parse(r.at) >= cutoff);
    if (kept.length !== log.length) writeJson('speedlog.json', kept);
  }
  const eeros = readJson('eerolog.json', []);
  if (Array.isArray(eeros)) {
    const kept = eeros.filter((r) => !r.end || Date.parse(r.end) >= cutoff);
    if (kept.length !== eeros.length) writeJson('eerolog.json', kept);
  }
}

/**
 * Merge Zero+'s own history from a backup into what's already here: notes (backup fills gaps),
 * outages (by start time) and speed results (by time). Returns how many of each were added.
 */
function importLocal(data) {
  const added = { notes: 0, outages: 0, speeds: 0 };
  if (data?.notes && typeof data.notes === 'object') {
    const notes = readJson('notes.json', {});
    for (const [k, v] of Object.entries(data.notes)) {
      const key = String(k).replace(/[^0-9a-f]/gi, '').toLowerCase();
      if (key.length === 12 && typeof v === 'string' && v.trim() && !notes[key]) { notes[key] = v.trim().slice(0, 2000); added.notes++; }
    }
    writeJson('notes.json', notes);
  }
  if (Array.isArray(data?.outages)) {
    const outages = getOutages();
    const have = new Set(outages.map((o) => o.start));
    for (const o of data.outages) {
      if (o && typeof o.start === 'string' && Number.isFinite(Date.parse(o.start)) && !have.has(o.start)) {
        outages.push({ start: o.start, end: typeof o.end === 'string' ? o.end : null, detectedBy: o.detectedBy === 'eero' ? 'eero' : 'local', ...(o.approx ? { approx: true } : {}) });
        have.add(o.start); added.outages++;
      }
    }
    outages.sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
    setOutages(outages);
  }
  if (Array.isArray(data?.speedLog)) {
    const log = readJson('speedlog.json', []);
    const rows = Array.isArray(log) ? log : [];
    const have = new Set(rows.map((r) => r.at));
    for (const r of data.speedLog) {
      if (r && typeof r.at === 'string' && Number.isFinite(Date.parse(r.at)) && !have.has(r.at)) {
        rows.push({ at: r.at, down: Number(r.down) || null, up: Number(r.up) || null, scheduled: !!r.scheduled });
        have.add(r.at); added.speeds++;
      }
    }
    rows.sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
    writeJson('speedlog.json', rows.slice(-3000));
  }
  return added;
}

/** Everything Zero+ has recorded on this PC (not settings or the sign-in). */
function clearLocalData() {
  for (const f of ['outages.json', 'speedlog.json', 'timeline.json', 'notes.json', 'errors.log', 'eerolog.json', 'alerts.json']) { // not pauses.json: running timers must still resume
    try { fs.unlinkSync(file(f)); } catch { /* none */ }
  }
}

module.exports = {
  readJson, writeJson, logError, readErrors, pruneHistory, importLocal, clearLocalData, getToken, setToken, isPersisted, getPrefs, setPrefs, DEFAULT_PREFS, getMonitorState, setMonitorState, getOutages, setOutages, clearOutages };
