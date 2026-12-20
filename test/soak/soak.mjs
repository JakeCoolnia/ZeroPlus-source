// Overnight soak test: runs the PACKAGED app (release/win-unpacked) for hours against the fake eero
// server, the way people use it: mostly in the tray, with the window and the quick view opened now
// and then, eero going down and coming back, an eero dropping out, slow spells, timed pauses
// ending, and refreshes. Every few minutes it records memory, CPU time, handles and threads of all
// Zero+ processes, then checks nothing keeps growing and nothing crashed.
//
// Usage: node --no-warnings test/soak/soak.mjs [--hours 8] [--minutes 20] [--dev]
// Writes test/soak/output/soak-<time>.csv and prints a summary (exit code 1 if it found a problem).
// It also takes two heap snapshots of the background process (halfway and at the end, kept in the
// output folder for DevTools) and lists what grew between them, and reads the background process's
// own minute-by-minute JavaScript memory log to tell JS growth apart from Chromium's.
import { spawn, execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync, appendFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startMockEero, CODE } from '../mock-eero/server.mjs';
import { heapDiff, formatDiff } from './heap-diff.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
const arg = (name, dflt) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? Number(process.argv[i + 1]) : dflt; };
const minutes = process.argv.includes('--minutes') ? arg('minutes', 20) : arg('hours', 8) * 60;
const dev = process.argv.includes('--dev');
const PORT = 9337;
const SAMPLE_MS = minutes <= 30 ? 30_000 : 5 * 60_000;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
const outDir = path.join(here, 'output');
mkdirSync(outDir, { recursive: true });
const csv = path.join(outDir, `soak-${stamp}.csv`);
// Heap snapshots are big (tens of MB each): keep only this run's.
for (const old of readdirSync(outDir)) if (old.endsWith('.heapsnapshot')) rmSync(path.join(outDir, old), { force: true });

const mock = await startMockEero({ latencyMs: 40 });
const data = mkdtempSync(path.join(os.tmpdir(), 'zeroplus-soak-'));
const env = { ...process.env, ZEROPLUS_DATA_DIR: data, ZEROPLUS_EERO_API: mock.url, ZEROPLUS_HEAP_LOG: '1' };
delete env.VITE_DEV_SERVER_URL;
const exe = dev ? createRequire(import.meta.url)('electron') : path.join(root, 'release', 'win-unpacked', 'ZeroPlus.exe');
if (!existsSync(exe)) { console.error(`Not found: ${exe}. Build it first (npx electron-builder --win --dir).`); process.exit(2); }
const argsFor = (extra = []) => (dev ? ['.', `--remote-debugging-port=${PORT}`, ...extra] : [`--remote-debugging-port=${PORT}`, ...extra]);
let appProc = spawn(exe, argsFor(), { cwd: root, env, stdio: 'ignore' });
const ctl = (what, body) => fetch(`${mock.url}/__mock/${what}`, { method: 'POST', body: JSON.stringify(body ?? {}) }).then((r) => r.json()).catch(() => null);

// ---------- talking to the app ----------
async function pages() { try { return (await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()).filter((p) => p.type === 'page'); } catch { return []; } }
async function evalIn(target, expr, timeout = 30_000) {
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((r, j) => { ws.addEventListener('open', r, { once: true }); ws.addEventListener('error', j, { once: true }); });
  try {
    return await new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error('timeout')), timeout);
      ws.addEventListener('message', (e) => { const m = JSON.parse(e.data); if (m.id === 1) { clearTimeout(t); resolve(m.result?.result?.value); } });
      ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression: `(async () => { ${expr} })()`, awaitPromise: true, returnByValue: true } }));
    });
  } finally { ws.close(); }
}
/** The main window (opening it again through a second launch if it was freed in the tray). */
async function mainWindow() {
  let p = (await pages()).find((x) => !x.url.includes('#quick'));
  if (!p) {
    spawn(exe, argsFor(), { cwd: root, env, stdio: 'ignore' }); // second instance: shows the window
    for (let i = 0; i < 40 && !p; i++) { await wait(500); p = (await pages()).find((x) => !x.url.includes('#quick')); }
  }
  return p;
}
const H = `const W = (ms) => new Promise(r => setTimeout(r, ms));
  const until = async (fn, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { const v = fn(); if (v) return v; await W(100); } return null; };
  const set = (el, v) => { Object.getOwnPropertyDescriptor(el.constructor.prototype, 'value').set.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); };
  const submit = (f) => f.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  const key = (k, o = {}) => window.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, ...o }));`;

// ---------- measuring ----------
const procs = () => {
  const dataRe = path.basename(data).replace(/[^a-zA-Z0-9_-]/g, '.');
  const ps = `Get-CimInstance Win32_Process -Filter "Name='${path.basename(exe)}'" | Where-Object { $_.CommandLine -match 'remote-debugging-port=${PORT}' -or $_.CommandLine -match '${dataRe}' } | ForEach-Object { '{0},{1},{2},{3},{4},{5}' -f $_.ProcessId, $_.PrivatePageCount, $_.WorkingSetSize, $_.HandleCount, $_.ThreadCount, ($_.KernelModeTime + $_.UserModeTime) }`;
  try {
    return execFileSync('powershell.exe', ['-NoProfile', '-Command', ps], { encoding: 'utf8', windowsHide: true }).trim().split(/\r?\n/).filter(Boolean)
      .map((l) => { const [pid, priv, ws, handles, threads, cpu] = l.split(',').map(Number); return { pid, priv, ws, handles, threads, cpu }; });
  } catch { return []; }
};
const samples = [];
writeFileSync(csv, 'minute,processes,private_mb,working_set_mb,handles,threads,cpu_seconds,window_open\n');
async function sample(min) {
  const list = procs();
  const sum = (k) => list.reduce((a, p) => a + (p[k] || 0), 0);
  const s = { min, n: list.length, priv: sum('priv') / 1048576, ws: sum('ws') / 1048576, handles: sum('handles'), threads: sum('threads'), cpu: sum('cpu') / 1e7, window: (await pages()).some((p) => !p.url.includes('#quick')) };
  samples.push(s);
  appendFileSync(csv, `${min},${s.n},${s.priv.toFixed(1)},${s.ws.toFixed(1)},${s.handles},${s.threads},${s.cpu.toFixed(1)},${s.window ? 1 : 0}\n`);
  console.log(`[${String(min).padStart(4)} min] ${s.n} processes · ${s.priv.toFixed(0)} MB private · ${s.handles} handles · ${s.threads} threads · CPU ${s.cpu.toFixed(0)} s · window ${s.window ? 'open' : 'freed'}`);
}

/** A heap snapshot of the background process, moved into the output folder. */
async function heapSnapshot(label) {
  const p = await mainWindow(); if (!p) return null;
  const file = await evalIn(p, `const r = await window.meshdeck.test.heapSnapshot(); window.close(); return r.ok ? r.data : null;`, 180_000).catch(() => null);
  if (!file || !existsSync(file)) return null;
  const to = path.join(outDir, `soak-${stamp}-${label}.heapsnapshot`);
  renameSync(file, to);
  return to;
}

// ---------- the scenario ----------
const events = [];
const note = (t) => { events.push(`${new Date().toISOString().slice(11, 19)} ${t}`); };
async function signIn() {
  const p = await mainWindow();
  return evalIn(p, `${H}
    const email = await until(() => document.querySelector('input[type=email]'), 20000); if (!email) return 'no sign-in page';
    set(email, 'tester@example.com'); submit(document.querySelector('.login-form form'));
    const code = await until(() => document.querySelector('.login-code')); set(code, '${CODE}'); submit(code.closest('form'));
    return (await until(() => document.querySelector('.nav-item'), 15000)) ? 'ok' : 'failed';`, 60_000);
}
const actions = [
  async () => { const p = await mainWindow(); if (!p) return note('window missing'); await evalIn(p, `${H} for (const l of ['Devices', 'Network map', 'Signal', 'Activity', 'Profiles', 'Overview']) { [...document.querySelectorAll('.nav-item')].find(x => x.querySelector('span')?.textContent === l)?.click(); await W(1500); } window.close(); return 1;`); note('opened the window, browsed 6 pages, closed it to the tray'); },
  async () => { await ctl('fault', { mode: 'down', count: 100000 }); await wait(4 * 60_000); await ctl('fault', { mode: 'none' }); note('eero unreachable for 4 minutes'); },
  async () => { await ctl('eero', { index: 1, online: false }); await wait(5 * 60_000); await ctl('eero', { index: 1, online: true }); note('an eero offline for 5 minutes'); },
  async () => { await ctl('fault', { mode: 'slow', count: 20, ms: 6000 }); note('20 slow replies (6 s)'); },
  async () => { const p = await mainWindow(); if (!p) return; await evalIn(p, `await window.meshdeck.quick.open(true); await new Promise(r => setTimeout(r, 3000)); await window.meshdeck.quick.close(); window.close(); return 1;`); note('opened and closed the tray quick view'); },
  async () => { const p = await mainWindow(); if (!p) return; await evalIn(p, `const d = (await window.meshdeck.request('GET', '/2.2/networks/7105263/devices')).data.find(x => x.connected);
      if (!d) return 0; await window.meshdeck.request('PUT', '/2.3/networks/7105263/devices/' + d.mac, { paused: true });
      await window.meshdeck.pause.set({ kind: 'device', key: 'device:' + d.mac.replace(/[^0-9a-f]/gi, '').toLowerCase(), name: d.nickname || 'Device', paths: ['/2.3/networks/7105263/devices/' + d.mac], until: Date.now() + 90000 });
      window.close(); return 1;`); note('timed pause of 90 s set (background resumes it)'); },
  async () => { await ctl('fault', { mode: 'expired', count: 1 }); note('session expired once (should refresh quietly)'); },
  async () => { await ctl('fault', { mode: '429', count: 3 }); note('3 × too many requests'); },
  async () => { const p = await mainWindow(); if (!p) return; await evalIn(p, `await window.meshdeck.request('PUT', '/2.2/networks/7105263/guestnetwork', { enabled: true }, { form: true });
      await window.meshdeck.pause.set({ kind: 'guest', key: 'guest:7105263', name: 'Guest network', paths: ['/2.2/networks/7105263/guestnetwork'], until: Date.now() + 90000 });
      window.close(); return 1;`); note('guest Wi-Fi on with a 90 s timer (background turns it off)'); },
  async () => { const p = await mainWindow(); if (!p) return; await evalIn(p, `${H} document.querySelector('.topbar button[title^="Notifications"]')?.click(); await W(800);
      [...document.querySelectorAll('.drawer [role=tab]')].find(t => /From Zero/.test(t.textContent))?.click(); await W(2000);
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await W(400); window.close(); return 1;`); note('opened the bell on the From Zero+ tab'); },
  async () => {
    // An eeroOS update followed by the background process with the window closed (every other one has an eero that doesn't update).
    updates++;
    await ctl('update', { stuck: updates % 2 ? null : 1, durationMs: 120_000, pastSecs: 100 });
    const p = await mainWindow(); if (!p) return;
    await evalIn(p, `await window.meshdeck.updateRun.dismiss(); await window.meshdeck.request('POST', '/2.2/networks/7105263/updates'); await window.meshdeck.updateRun.begin('7105263'); window.close(); return 1;`);
    note(`eeroOS update started (${updates % 2 ? 'all eeros update' : 'one eero doesn’t'}); followed with the window closed`);
  },
];
let updates = 0;

const start = Date.now();
let ok = true;
let snapHalf = null;
let snapEnd = null;
const problems = [];
try {
  await wait(8000);
  const s = await signIn();
  if (s !== 'ok') throw new Error(`sign-in: ${s}`);
  note('signed in');
  // A daily data alert on one device, so the half-hourly usage check runs all night (1.4.3).
  await evalIn(await mainWindow(), `const d = (await window.meshdeck.request('GET', '/2.2/networks/7105263/devices')).data.find(x => x.connected && x.nickname);
    await window.meshdeck.app.setPrefs({ dataAlerts: d ? [{ mac: d.mac, name: d.nickname, gb: 2 }] : [] }); return 1;`);
  await sample(0);
  let nextSample = Date.now() + SAMPLE_MS;
  let nextAction = Date.now() + 60_000;
  let a = 0;
  while (Date.now() - start < minutes * 60_000) {
    if (appProc.exitCode != null && !procs().length) { problems.push('Zero+ stopped running'); ok = false; break; }
    if (Date.now() >= nextAction) {
      try { await actions[a % actions.length](); } catch (e) { note(`action ${a % actions.length} failed: ${e.message}`); }
      a++;
      nextAction = Date.now() + (minutes <= 30 ? 90_000 : 10 * 60_000);
    }
    if (Date.now() >= nextSample) { await sample(Math.round((Date.now() - start) / 60_000)); nextSample += SAMPLE_MS; }
    if (!snapHalf && Date.now() - start >= (minutes * 60_000) / 2) { snapHalf = (await heapSnapshot('half')) ?? 'failed'; note('heap snapshot of the background process (halfway)'); }
    await wait(5_000);
  }
  await sample(Math.round((Date.now() - start) / 60_000));
  snapEnd = await heapSnapshot('end');
} catch (e) {
  problems.push(e.message); ok = false;
}

// ---------- verdict ----------
// Growth is the trend (least-squares slope) over the second half of the run, so start-up and
// one-off spikes (a window opening) don't count. Only runs of 2 hours or more are judged on it.
const slope = (pts, key) => {
  const n = pts.length; if (n < 3) return 0;
  const mx = pts.reduce((a, p) => a + p.min, 0) / n, my = pts.reduce((a, p) => a + p[key], 0) / n;
  const num = pts.reduce((a, p) => a + (p.min - mx) * (p[key] - my), 0), den = pts.reduce((a, p) => a + (p.min - mx) ** 2, 0);
  return den ? (num / den) * 60 : 0; // per hour
};
const half = samples.filter((x) => x.min >= (samples.at(-1).min / 2));
const warm = half[0] ?? samples[0];
const last = samples.at(-1);
const judged = minutes >= 120;
const growth = { privateMBperHour: slope(half, 'priv'), handlesPerHour: slope(half, 'handles'), threads: last.threads - warm.threads };
const cpuIdlePct = ((last.cpu - samples[0].cpu) / ((last.min - samples[0].min) * 60 || 1)) * 100;
const errors = existsSync(path.join(data, 'errors.log')) ? readFileSync(path.join(data, 'errors.log'), 'utf8').trim().split(/\r?\n/).filter(Boolean) : [];
const pausesLeft = existsSync(path.join(data, 'pauses.json')) ? JSON.parse(readFileSync(path.join(data, 'pauses.json'), 'utf8')).length : 0;
// The background process's own JavaScript memory (ZEROPLUS_HEAP_LOG), minute by minute.
const heapLog = existsSync(path.join(data, 'heap-log.jsonl')) ? readFileSync(path.join(data, 'heap-log.jsonl'), 'utf8').trim().split(/\r?\n/).filter(Boolean).map((l) => JSON.parse(l)) : [];
const heapPts = heapLog.map((h) => ({ min: (h.t - start) / 60_000, heap: h.heap / 1048576 })).filter((h) => h.min >= minutes / 2);
const heapTrend = slope(heapPts, 'heap');
if (judged && heapTrend > 2) problems.push(`background JavaScript memory keeps growing: ${heapTrend.toFixed(2)} MB/hour over the second half`);
let diffText = '';
if (snapHalf && snapHalf !== 'failed' && snapEnd) {
  try { diffText = formatDiff(heapDiff(snapHalf, snapEnd)); writeFileSync(csv.replace(/\.csv$/, '-heap-diff.txt'), `${diffText}\n`); } catch (e) { diffText = `Couldn’t compare the heap snapshots: ${e.message}`; }
} else diffText = 'Heap snapshots: not taken (the window couldn’t be opened).';
if (judged && growth.privateMBperHour > 10) problems.push(`memory keeps growing: ${growth.privateMBperHour.toFixed(1)} MB/hour over the second half`);
if (judged && growth.handlesPerHour > 100) problems.push(`handles keep growing: ${growth.handlesPerHour.toFixed(0)}/hour over the second half`);
if (judged && growth.threads > 20) problems.push(`threads grew by ${growth.threads} over the second half`);
if (cpuIdlePct > 5) problems.push(`average CPU ${cpuIdlePct.toFixed(1)}% of one core`);
if (errors.length) problems.push(`${errors.length} entries in errors.log`);
if (pausesLeft) problems.push(`${pausesLeft} timed pause(s) never ended`);

console.log(`\nSoak test: ${minutes} min, ${samples.length} samples → ${path.relative(root, csv)}`);
console.log(`Memory ${warm.priv.toFixed(0)} → ${last.priv.toFixed(0)} MB private over the second half (trend ${growth.privateMBperHour >= 0 ? '+' : ''}${growth.privateMBperHour.toFixed(1)} MB/hour)${judged ? '' : ' · run under 2 hours: growth reported, not judged'}`);
console.log(`Handles ${warm.handles} → ${last.handles} (trend ${growth.handlesPerHour.toFixed(0)}/hour) · threads ${warm.threads} → ${last.threads} · average CPU ${cpuIdlePct.toFixed(2)}% of one core`);
console.log(heapPts.length ? `Background JS heap ${heapPts[0].heap.toFixed(1)} → ${heapPts.at(-1).heap.toFixed(1)} MB over the second half (trend ${heapTrend >= 0 ? '+' : ''}${heapTrend.toFixed(2)} MB/hour)` : 'Background JS heap: no log');
console.log(diffText);
console.log(`Events:\n  ${events.join('\n  ')}`);
if (errors.length) console.log(`errors.log:\n  ${errors.slice(-10).join('\n  ')}`);
console.log(problems.length ? `\nPROBLEMS:\n  ${problems.join('\n  ')}` : '\nNo problems found.');

for (const p of procs()) { try { process.kill(p.pid); } catch { /* gone */ } }
try { appProc.kill(); } catch { /* gone */ }
await wait(2000);
await mock.close();
try { rmSync(data, { recursive: true, force: true }); } catch { /* in use */ }
process.exit(problems.length || !ok ? 1 : 0);
