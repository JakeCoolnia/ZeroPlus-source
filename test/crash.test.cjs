'use strict';
/**
 * Native crash handling: what gets logged, the graphics fallback, page reloads (without loops),
 * and pruning of local crash dumps. Electron's app and crashReporter are replaced with fakes.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { EventEmitter } = require('node:events');
const { setupCrashHandling, describeGone, isGpuFault, pruneDumps } = require('../electron/crash.cjs');

// Temporary folders made by these tests, deleted when they finish.
const tempDirs = [];
const tempDir = (prefix) => { const d = fs.mkdtempSync(path.join(os.tmpdir(), prefix)); tempDirs.push(d); return d; };
test.after(() => { for (const d of tempDirs) fs.rmSync(d, { recursive: true, force: true }); });

function fakes({ accel = true } = {}) {
  const dir = tempDir('zp-crash-');
  const app = new EventEmitter();
  app.paths = {};
  app.getPath = () => dir;
  app.setPath = (k, v) => { app.paths[k] = v; };
  const crashReporter = { started: null, start(o) { this.started = o; } };
  const logs = [];
  let prefs = { hardwareAcceleration: accel, gpuAutoDisabledAt: '' };
  const store = { logError: (e) => logs.push(e), getPrefs: () => ({ ...prefs }), setPrefs: (p) => { prefs = { ...prefs, ...p }; return prefs; } };
  return { dir, app, crashReporter, logs, store, prefs: () => prefs };
}

test('normal endings are not logged; crashes are, in plain words', () => {
  assert.equal(describeGone('GPU', { reason: 'clean-exit', exitCode: 0 }), null);
  assert.equal(describeGone('renderer', { reason: 'killed' }), null);
  const g = describeGone('GPU', { reason: 'crashed', exitCode: -1073741571 });
  assert.equal(g.where, 'process:GPU');
  assert.match(g.message, /^Graphics \(GPU\) process crashed \(exit code -1073741571, 0xc00000fd\)$/);
  assert.match(describeGone('renderer', { reason: 'oom' }).message, /^Page ran out of memory/);
  assert.match(describeGone('Utility', { reason: 'abnormal-exit', name: 'Network Service', exitCode: 1 }).message, /^Network Service process stopped unexpectedly \(exit code 1\)$/);
});

test('only driver-type graphics failures count as faults', () => {
  for (const r of ['crashed', 'abnormal-exit', 'launch-failed', 'integrity-failure']) assert.equal(isGpuFault({ reason: r }), true, r);
  for (const r of ['oom', 'clean-exit', 'killed', 'memory-eviction']) assert.equal(isGpuFault({ reason: r }), false, r);
});

test('crash dumps are kept on this PC only, in the data folder', () => {
  const f = fakes();
  setupCrashHandling({ ...f });
  assert.equal(f.app.paths.crashDumps, path.join(f.dir, 'Crashpad'));
  assert.equal(f.crashReporter.started.uploadToServer, false);
});

test('a graphics crash is logged and switches acceleration off once, with a notice', () => {
  const f = fakes();
  let notices = 0;
  setupCrashHandling({ ...f, onGpuFallback: () => notices++ });
  f.app.emit('child-process-gone', {}, { type: 'GPU', reason: 'crashed', exitCode: -1073741571 });
  assert.equal(f.prefs().hardwareAcceleration, false);
  assert.ok(f.prefs().gpuAutoDisabledAt);
  assert.equal(notices, 1);
  assert.ok(f.logs.some((l) => /Graphics \(GPU\) process crashed/.test(l.message)));
  assert.ok(f.logs.some((l) => /switched off after a graphics crash/.test(l.message)));
  // A second crash (software rendering this session) is logged but doesn't notify again.
  f.app.emit('child-process-gone', {}, { type: 'GPU', reason: 'crashed', exitCode: 1 });
  assert.equal(notices, 1);
});

test('nothing changes for a normal exit, memory pressure, or when acceleration is already off', () => {
  for (const [details, accel] of [[{ type: 'GPU', reason: 'clean-exit' }, true], [{ type: 'GPU', reason: 'oom' }, true], [{ type: 'GPU', reason: 'crashed' }, false]]) {
    const f = fakes({ accel });
    let notices = 0;
    setupCrashHandling({ ...f, onGpuFallback: () => notices++ });
    f.app.emit('child-process-gone', {}, details);
    assert.equal(notices, 0, JSON.stringify(details));
    assert.equal(f.prefs().gpuAutoDisabledAt, '');
  }
});

test('processes ending while Zero+ quits are ignored', () => {
  const f = fakes();
  setupCrashHandling({ ...f, isQuitting: () => true });
  f.app.emit('child-process-gone', {}, { type: 'GPU', reason: 'crashed' });
  assert.equal(f.logs.length, 0);
  assert.equal(f.prefs().hardwareAcceleration, true);
});

test('a crashed page is logged and reloaded, but not in a loop', async () => {
  const f = fakes();
  setupCrashHandling({ ...f });
  let reloads = 0;
  const wc = { id: 7, getURL: () => 'file:///C:/x/dist/index.html#devices', isDestroyed: () => false, reload: () => { reloads++; } };
  for (let i = 0; i < 5; i++) f.app.emit('render-process-gone', {}, wc, { reason: 'crashed', exitCode: 1 });
  await new Promise((r) => setTimeout(r, 700));
  assert.equal(reloads, 3, 'reloads three times, then stops');
  assert.ok(f.logs.some((l) => l.page === 'index.html#devices' && l.message.startsWith('Page crashed')));
  assert.ok(f.logs.some((l) => /kept crashing/.test(l.message)));
});

test('old and excess crash dumps are pruned', () => {
  const dir = tempDir('zp-dumps-');
  const reports = path.join(dir, 'reports');
  fs.mkdirSync(reports, { recursive: true });
  const now = Date.now();
  for (let i = 0; i < 14; i++) {
    const p = path.join(reports, `d${i}.dmp`);
    fs.writeFileSync(p, 'x');
    const t = new Date(now - i * 3_600_000);
    fs.utimesSync(p, t, t);
  }
  const old = path.join(reports, 'old.dmp');
  fs.writeFileSync(old, 'x');
  const t = new Date(now - 40 * 86_400_000);
  fs.utimesSync(old, t, t);
  fs.writeFileSync(path.join(reports, 'notes.txt'), 'keep me');
  const r = pruneDumps(dir, { now });
  assert.deepEqual(r, { kept: 10, removed: 5 });
  assert.equal(fs.existsSync(old), false);
  assert.equal(fs.existsSync(path.join(reports, 'd0.dmp')), true, 'newest kept');
  assert.equal(fs.existsSync(path.join(reports, 'notes.txt')), true, 'other files untouched');
  assert.deepEqual(pruneDumps(path.join(dir, 'missing')), { kept: 0, removed: 0 });
});
