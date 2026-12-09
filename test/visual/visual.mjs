// Screenshot comparisons: every page in every theme, compared with saved screenshots, so a layout
// break shows up as a failed test with a diff image. The page's clock and random numbers are fixed
// and animations are off, so the demo network looks the same on every run.
//
// Usage: node test/visual/visual.mjs            compare (fails if a page changed by more than 0.6%)
//        node test/visual/visual.mjs --update   save new reference screenshots (after a deliberate change)
// Reference images: test/visual/baseline/  ·  differences: test/visual/output/
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PNG } from 'pngjs';
import pixelmatch from 'pixelmatch';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
const UPDATE = process.argv.includes('--update');
const PORT = 9338;
const W = 1440, Hgt = 900;
const LIMIT = 0.006; // share of pixels allowed to differ (anti-aliasing, the odd moving number)
const baseDir = path.join(here, 'baseline');
const outDir = path.join(here, 'output');
mkdirSync(baseDir, { recursive: true });
rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const data = mkdtempSync(path.join(os.tmpdir(), 'zeroplus-visual-'));
const env = { ...process.env, ZEROPLUS_DATA_DIR: data };
delete env.VITE_DEV_SERVER_URL;
// Keep drawing even when another window covers this one (test copies only).
const app = spawn(createRequire(import.meta.url)('electron'), ['.', `--remote-debugging-port=${PORT}`, '--disable-features=CalculateNativeWinOcclusion'], { cwd: root, env, stdio: 'ignore' });

let target;
for (let i = 0; i < 60 && !target; i++) {
  try { target = (await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()).find((p) => p.type === 'page'); } catch { /* starting */ }
  if (!target) await wait(500);
}
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener('open', r, { once: true }));
let id = 0; const pending = new Map();
ws.addEventListener('message', (e) => { const m = JSON.parse(e.data); if (pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } });
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const run = async (x) => { const r = await send('Runtime.evaluate', { expression: `(async () => { ${x} })()`, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description); return r.result?.result?.value; };

// A fixed clock (time still moves on from it) and fixed random numbers, before the page's own code runs.
await send('Page.enable');
await send('Page.addScriptToEvaluateOnNewDocument', { source: `
  (() => {
    const FIXED = Date.UTC(2026, 10, 18, 3, 30, 0); // a Wednesday afternoon in Australia
    const start = performance.now();
    const RealDate = Date;
    const now = () => FIXED + Math.round(performance.now() - start);
    class FixedDate extends RealDate { constructor(...a) { super(...(a.length ? a : [now()])); } static now() { return now(); } }
    globalThis.Date = FixedDate;
    let seed = 42;
    Math.random = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
    document.addEventListener('DOMContentLoaded', () => {
      const s = document.createElement('style');
      s.textContent = '*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important}';
      document.head.appendChild(s);
    });
  })();` });
// One time zone everywhere (GitHub's machines run on UTC): the demo network's busy hours and the
// chart's hour labels follow local time.
await send('Emulation.setTimezoneOverride', { timezoneId: 'Australia/Sydney' });
await send('Emulation.setDeviceMetricsOverride', { width: W, height: Hgt, deviceScaleFactor: 1, mobile: false });
await run(`location.reload(); return 1`).catch(() => {});
await wait(3000);
await run(`const b = [...document.querySelectorAll('button')].find(b => /demo network/i.test(b.textContent)); b?.click(); await new Promise(r => setTimeout(r, 2500));
  [...document.querySelectorAll('.wn-modal button')].find(b => /Got it/.test(b.textContent))?.click(); return 1;`);

const results = [];
const shot = async (name) => {
  // Park the pointer in a neutral corner so no hover highlight depends on where the real mouse is.
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: W - 2, y: Hgt - 2 });
  await wait(900);
  const r = await send('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: W, height: Hgt, scale: 1 } });
  const png = Buffer.from(r.result.data, 'base64');
  const file = path.join(baseDir, `${name}.png`);
  if (UPDATE || !existsSync(file)) { writeFileSync(file, png); results.push({ name, status: UPDATE ? 'updated' : 'new' }); return; }
  const a = PNG.sync.read(readFileSync(file));
  const b = PNG.sync.read(png);
  if (a.width !== b.width || a.height !== b.height) { results.push({ name, status: 'size changed' }); writeFileSync(path.join(outDir, `${name}.actual.png`), png); return; }
  const diff = new PNG({ width: a.width, height: a.height });
  const changed = pixelmatch(a.data, b.data, diff.data, a.width, a.height, { threshold: 0.12 });
  const share = changed / (a.width * a.height);
  if (share > LIMIT) {
    writeFileSync(path.join(outDir, `${name}.diff.png`), PNG.sync.write(diff));
    writeFileSync(path.join(outDir, `${name}.actual.png`), png);
  }
  results.push({ name, status: share > LIMIT ? 'CHANGED' : 'same', share });
};

const pages = await run(`return [...document.querySelectorAll('.nav-item span:not(.nav-count)')].map(s => s.textContent)`);
for (const theme of ['dark', 'light', 'oled']) {
  await run(`await window.meshdeck.app.setPrefs({ theme: '${theme}', accent: 'blue' }); location.reload(); return 1`).catch(() => {});
  await wait(2500);
  await run(`const b = [...document.querySelectorAll('button')].find(b => /demo network/i.test(b.textContent)); b?.click(); await new Promise(r => setTimeout(r, 2000));
    [...document.querySelectorAll('.wn-modal button')].find(b => /Got it/.test(b.textContent))?.click(); return 1;`);
  for (const p of pages) {
    await run(`[...document.querySelectorAll('.nav-item')].find(x => x.querySelector('span')?.textContent === ${JSON.stringify(p)})?.click(); document.querySelector('.content')?.scrollTo?.(0, 0); return 1`);
    await shot(`${theme}-${p.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`);
  }
}
// The sign-in page, once.
await run(`[...document.querySelectorAll('button')].find(b => /Exit demo|Sign out/.test(b.title || b.textContent))?.click(); return 1`).catch(() => {});
await run(`document.querySelector('button[title="Sign out"]')?.click(); return 1`).catch(() => {});
await wait(1500);
if (await run(`return !!document.querySelector('.login-form')`)) await shot('sign-in');

ws.close();
app.kill();
await wait(1500);
try { rmSync(data, { recursive: true, force: true }); } catch { /* in use */ }

const changed = results.filter((r) => r.status === 'CHANGED' || r.status === 'size changed');
for (const r of results) console.log(`${r.status === 'same' ? 'same   ' : r.status.padEnd(7)}  ${r.name}${r.share != null ? `  (${(r.share * 100).toFixed(2)}% of pixels)` : ''}`);
console.log(`\n${results.length} screenshots: ${results.filter((r) => r.status === 'same').length} same, ${changed.length} changed, ${results.filter((r) => r.status === 'new' || r.status === 'updated').length} saved as references.`);
if (changed.length) console.log(`Differences (red = changed) are in ${path.relative(root, outDir)}. If the change is intended, run with --update.`);
process.exit(changed.length ? 1 : 0);
