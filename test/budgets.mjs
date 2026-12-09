// Speed and size limits: fails if Zero+ gets noticeably heavier or slower than the limits in
// test/budgets.json (bundle sizes, installer size, startup time, memory, idle CPU).
// Usage: node test/budgets.mjs [--packaged] [--measure]   (--measure prints numbers without failing)
import { spawn, execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const packaged = process.argv.includes('--packaged');
const measureOnly = process.argv.includes('--measure');
const limits = JSON.parse(readFileSync(path.join(here, 'budgets.json'), 'utf8'));
const PORT = 9339;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const kb = (b) => Math.round(b / 1024);
const got = {};

// ---- sizes ----
const assets = path.join(root, 'dist', 'assets');
const files = readdirSync(assets).map((f) => ({ f, size: statSync(path.join(assets, f)).size }));
const js = files.filter((x) => x.f.endsWith('.js'));
got.mainBundleKB = kb(js.find((x) => x.f.startsWith('index-'))?.size ?? 0);
got.appBundleKB = kb(js.find((x) => x.f.startsWith('App-'))?.size ?? 0);
got.quickViewBundleKB = kb(js.find((x) => x.f.startsWith('QuickView-'))?.size ?? 0);
got.totalJsKB = kb(js.reduce((a, x) => a + x.size, 0));
got.cssKB = kb(files.filter((x) => x.f.endsWith('.css')).reduce((a, x) => a + x.size, 0));
const version = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8')).version;
const installer = path.join(root, 'release', `ZeroPlus-Setup-${version}.exe`);
if (existsSync(installer)) got.installerMB = Math.round(statSync(installer).size / 1048576 * 10) / 10;

// ---- startup, memory, idle CPU ----
const data = mkdtempSync(path.join(os.tmpdir(), 'zeroplus-budget-'));
const env = { ...process.env, ZEROPLUS_DATA_DIR: data, ZEROPLUS_FREE_WINDOW_MS: '5000' };
delete env.VITE_DEV_SERVER_URL;
// ZEROPLUS_BUDGET_EXE measures another build the same way (e.g. the installed previous version).
const exe = process.env.ZEROPLUS_BUDGET_EXE || (packaged ? path.join(root, 'release', 'win-unpacked', 'ZeroPlus.exe') : createRequire(import.meta.url)('electron'));
const procs = () => {
  // The main process has the debugging port; its helper processes carry the data folder.
  const dataRe = path.basename(data).replace(/[^a-zA-Z0-9_-]/g, '.');
  const ps = `Get-CimInstance Win32_Process -Filter "Name='${path.basename(exe)}'" | Where-Object { $_.CommandLine -match 'remote-debugging-port=${PORT}' -or $_.CommandLine -match '${dataRe}' } | ForEach-Object { '{0},{1}' -f $_.PrivatePageCount, ($_.KernelModeTime + $_.UserModeTime) }`;
  try { return execFileSync('powershell.exe', ['-NoProfile', '-Command', ps], { encoding: 'utf8', windowsHide: true }).trim().split(/\r?\n/).filter(Boolean).map((l) => l.split(',').map(Number)); } catch { return []; }
};
const memMB = () => Math.round(procs().reduce((a, [p]) => a + p, 0) / 1048576);
const cpuS = () => procs().reduce((a, [, c]) => a + c, 0) / 1e7;
const t0 = performance.now();
const app = spawn(exe, packaged ? [`--remote-debugging-port=${PORT}`] : ['.', `--remote-debugging-port=${PORT}`], { cwd: root, env, stdio: 'ignore' });
let target;
while (!target && performance.now() - t0 < 30_000) {
  try { target = (await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()).find((p) => p.type === 'page'); } catch { /* starting */ }
  if (!target) await wait(50);
}
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener('open', r, { once: true }));
let id = 0; const pending = new Map();
ws.addEventListener('message', (e) => { const m = JSON.parse(e.data); if (pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } });
// Every call has a time limit, so a page that's gone (or closing) can't stall the run.
const run = (x, ms = 10_000) => new Promise((r) => {
  if (ws.readyState !== WebSocket.OPEN) return r(undefined);
  const i = ++id;
  const t = setTimeout(() => { pending.delete(i); r(undefined); }, ms);
  pending.set(i, (m) => { clearTimeout(t); r(m.result?.result?.value); });
  ws.send(JSON.stringify({ id: i, method: 'Runtime.evaluate', params: { expression: `(async () => { ${x} })()`, awaitPromise: true, returnByValue: true } }));
});
while (!(await run(`return !!document.querySelector('.login-form')`)) && performance.now() - t0 < 30_000) await wait(50);
got.startupToSignInMs = Math.round(performance.now() - t0);
const t1 = performance.now();
await run(`[...document.querySelectorAll('button')].find(b => /demo network/i.test(b.textContent))?.click(); return 1`);
while (!(await run(`return document.querySelectorAll('.content .card').length > 3`)) && performance.now() - t1 < 15_000) await wait(50);
got.demoOverviewMs = Math.round(performance.now() - t1);
await run(`[...document.querySelectorAll('.wn-modal button')].find(b => /Got it/.test(b.textContent))?.click(); return 1`);
await wait(15_000);
got.memoryWindowOpenMB = memMB();
// Close the window to the tray; it's let go 5 s later (ZEROPLUS_FREE_WINDOW_MS). Measure the tray-only footprint.
run(`setTimeout(() => window.close(), 100); return 1`, 2000);
await wait(500);
ws.close();
await wait(20_000);
got.memoryInTrayMB = memMB();
const c0 = cpuS(); await wait(60_000); got.idleCpuPercent = Math.round(((cpuS() - c0) / 60) * 1000) / 10;
try { app.kill(); } catch { /* gone */ }
try { execFileSync('powershell.exe', ['-NoProfile', '-Command', `Get-CimInstance Win32_Process -Filter "Name='${path.basename(exe)}'" | Where-Object { $_.CommandLine -match 'remote-debugging-port=${PORT}' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }`], { windowsHide: true }); } catch { /* gone */ }
await wait(1500);
try { rmSync(data, { recursive: true, force: true }); } catch { /* in use */ }

// ---- verdict ----
let failed = 0;
for (const [k, v] of Object.entries(got)) {
  const lim = limits[k];
  const over = lim != null && v > lim;
  if (over) failed++;
  console.log(`${over ? 'OVER ' : 'ok   '} ${k.padEnd(20)} ${String(v).padStart(8)}${lim != null ? `   (limit ${lim})` : ''}`);
}
console.log(failed ? `\n${failed} over the limit${measureOnly ? ' (measure only)' : ''}.` : '\nAll within limits.');
process.exit(failed && !measureOnly ? 1 : 0);
