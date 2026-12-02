'use strict';
/**
 * What happens when part of Zero+ crashes at the native level (not a JavaScript error):
 *   - the graphics (GPU) process, a page, or a helper process stopping is written to errors.log,
 *     so it shows in Troubleshooting and the diagnostic report;
 *   - crash dumps are kept in the data folder (Crashpad), never uploaded, and pruned;
 *   - after a graphics crash, graphics acceleration is switched off for the next start (and the
 *     user is told), since a bad graphics driver is a common cause of crashes and freezes;
 *   - a crashed window reloads itself, but not in a loop.
 */
const fs = require('fs');
const path = require('path');

// Normal ways for a process to end (quitting, the window being freed): not worth logging.
const QUIET = new Set(['clean-exit', 'killed']);
const REASONS = {
  crashed: 'crashed',
  oom: 'ran out of memory',
  'launch-failed': 'failed to start',
  'integrity-failure': 'failed a code integrity check',
  'abnormal-exit': 'stopped unexpectedly',
  'memory-eviction': 'was closed to free memory',
};

/** A log entry for a process that stopped, or null when it ended normally. */
function describeGone(kind, details = {}) {
  const reason = String(details.reason || 'unknown');
  if (QUIET.has(reason)) return null;
  const what = kind === 'GPU' ? 'Graphics (GPU) process' : kind === 'renderer' ? 'Page' : `${details.name || kind} process`;
  const code = Number.isFinite(details.exitCode) ? details.exitCode : null;
  const hex = code == null ? '' : ` (exit code ${code}${code < 0 || code > 0xffff ? `, 0x${(code >>> 0).toString(16)}` : ''})`;
  return { where: `process:${kind}`, message: `${what} ${REASONS[reason] || reason}${hex}`, reason, exitCode: code };
}

/** Graphics crashes that point at the driver (not a normal shutdown or the PC running low on memory). */
const isGpuFault = (details = {}) => ['crashed', 'abnormal-exit', 'launch-failed', 'integrity-failure'].includes(details.reason);

/** Delete crash dumps older than maxAgeDays, then keep only the newest `keep`. Never throws. */
function pruneDumps(dir, { maxAgeDays = 30, keep = 10, now = Date.now() } = {}) {
  const found = [];
  const walk = (d, depth = 0) => {
    if (depth > 4) return;
    let entries = [];
    try { entries = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p, depth + 1);
      else if (/\.dmp$/i.test(e.name)) { try { found.push({ p, t: fs.statSync(p).mtimeMs }); } catch { /* gone */ } }
    }
  };
  walk(dir);
  found.sort((a, b) => b.t - a.t);
  let removed = 0;
  found.forEach((f, i) => {
    if (i >= keep || now - f.t > maxAgeDays * 86_400_000) { try { fs.unlinkSync(f.p); removed++; } catch { /* in use */ } }
  });
  return { kept: found.length - removed, removed };
}

/**
 * Wire it all up. Call before app 'ready' (crash dumps must be set up first).
 *   onGpuFallback()  – called once when acceleration was just switched off after a graphics crash
 *   isQuitting()     – true while Zero+ is closing, when processes ending is expected
 */
function setupCrashHandling({ app, crashReporter, store, onGpuFallback, isQuitting = () => false }) {
  // Crash dumps stay on this PC, in the data folder, so they can be shared if a problem needs it.
  const dumps = path.join(app.getPath('userData'), 'Crashpad');
  try {
    app.setPath('crashDumps', dumps);
    crashReporter.start({ uploadToServer: false, compress: true });
  } catch (e) {
    store.logError({ where: 'crash-reporter', message: e?.message || String(e) });
  }
  setTimeout(() => pruneDumps(dumps), 30_000).unref?.();

  app.on('child-process-gone', (_e, details) => {
    if (isQuitting()) return;
    const entry = describeGone(details.type, details);
    if (!entry) return;
    store.logError({ ...entry, serviceName: details.serviceName || undefined });
    if (details.type === 'GPU' && isGpuFault(details) && store.getPrefs().hardwareAcceleration !== false) {
      store.setPrefs({ hardwareAcceleration: false, gpuAutoDisabledAt: new Date().toISOString() });
      store.logError({ where: 'process:GPU', message: 'Graphics acceleration switched off after a graphics crash (from the next start)' });
      try { onGpuFallback?.(); } catch { /* never let this throw */ }
    }
  });

  // A page that crashes reloads, unless it keeps crashing (three times in a minute).
  const recent = new Map(); // webContents id -> crash times
  app.on('render-process-gone', (_e, wc, details) => {
    if (isQuitting()) return;
    const entry = describeGone('renderer', details);
    if (!entry) return;
    let url = '';
    try { url = wc.getURL().replace(/^.*\/dist\//, '').replace(/^https?:\/\/[^/]+/, ''); } catch { /* destroyed */ }
    store.logError({ ...entry, page: url || undefined });
    const now = Date.now();
    const times = (recent.get(wc.id) || []).filter((t) => now - t < 60_000);
    times.push(now);
    recent.set(wc.id, times);
    if (times.length > 3) {
      store.logError({ where: 'process:renderer', message: 'Page kept crashing; not reloading it again' });
      return;
    }
    setTimeout(() => { try { if (!wc.isDestroyed()) wc.reload(); } catch { /* gone */ } }, 500);
  });
}

module.exports = { setupCrashHandling, describeGone, isGpuFault, pruneDumps };
