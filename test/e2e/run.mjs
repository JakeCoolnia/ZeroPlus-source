// End-to-end tests: `npm run test:e2e`.
// Builds the app, starts a separate demo copy of Zero+ (its own temporary data folder, so your
// real settings and sign-in are never touched) with a debugging port, runs the checks against
// it, then closes it and deletes the temporary folder.
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { snapshot, finish } from './coverage.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
const electronPath = createRequire(import.meta.url)('electron');
const PORT = 9334;
const data = mkdtempSync(path.join(os.tmpdir(), 'zeroplus-e2e-'));
const shots = path.join(here, 'output');
mkdirSync(shots, { recursive: true });

const env = { ...process.env, ZEROPLUS_DATA_DIR: data };
delete env.VITE_DEV_SERVER_URL;
// Keep drawing when another window covers this one: a covered Chromium window stops drawing,
// slows its timers to about once a minute and keeps removed animated elements until it draws
// again, which made long runs slow and look like a leak. Test copies only.
const KEEP_DRAWING = '--disable-features=CalculateNativeWinOcclusion';
const app = spawn(electronPath, ['.', `--remote-debugging-port=${PORT}`, KEEP_DRAWING], { cwd: root, env, stdio: 'ignore' });
// If the test copy disappears mid-run (another program stopping electron.exe, or a crash), say so.
let stopping = false;
app.on('exit', (code, signal) => { if (!stopping) console.error(`
!!! The Zero+ test copy exited at ${new Date().toLocaleTimeString()} (code ${code}, signal ${signal}).`); });

async function waitForPage(ms = 30_000) {
  const until = Date.now() + ms;
  while (Date.now() < until) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json();
      if (list.some((p) => p.type === 'page')) return;
    } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error('Zero+ didn’t start.');
}

const run = (file, ...args) => {
  console.log(`\n=== ${file} ===`);
  return spawnSync(process.execPath, [path.join(here, file), ...args], { stdio: 'inherit' }).status ?? 1;
};

// After each suite, a coverage run saves what the windows ran (nothing happens otherwise).
const step = async (...a) => { const r = run(...a); await snapshot(PORT); return r; };
let failed = 0;
try {
  await waitForPage();
  await new Promise((r) => setTimeout(r, 2500));
  failed += await step('signin-windows.mjs', shots) ? 1 : 0; // first: needs the sign-in page
  failed += await step('features.mjs', shots, data) ? 1 : 0;
  failed += await step('quick-view.mjs') ? 1 : 0;
  failed += await step('local-data.mjs') ? 1 : 0;
  failed += await step('pages-and-themes.mjs', '6', data) ? 1 : 0;
  failed += await step('leaks-overlays.mjs') ? 1 : 0;
  failed += await step('timed-pause.mjs') ? 1 : 0;
  failed += await step('release-1-4-3.mjs') ? 1 : 0;
  failed += await step('release-1-4-4.mjs') ? 1 : 0;
  failed += await step('release-1-4-6.mjs') ? 1 : 0;
  failed += await step('accessibility.mjs') ? 1 : 0;
  failed += await step('crash-recovery.mjs', data) ? 1 : 0; // last: it crashes processes on purpose
  await finish(PORT);
} catch (e) {
  console.error(e.message);
  failed++;
} finally {
  stopping = true;
  app.kill();
  await new Promise((r) => setTimeout(r, 1500));
  try { rmSync(data, { recursive: true, force: true }); } catch { /* still in use */ }
}
console.log(failed ? `\n${failed} end-to-end suite(s) failed.` : '\nAll end-to-end suites passed.');
process.exit(failed ? 1 : 0);
