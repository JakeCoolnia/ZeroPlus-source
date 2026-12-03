// Real crash checks on the demo copy (:9334): crashes the graphics (GPU) process and a page
// through DevTools, then checks they're logged, acceleration is switched off with a notice,
// the page reloads and works, and crash dumps are kept in the data folder. Runs LAST.
// Usage: node crash-recovery.mjs <dataDir>
import { existsSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
const DATA = process.argv[2];
const PORT = 9334;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const check = (label, cond, info) => results.push(`${cond ? 'PASS' : 'FAIL'}  ${label}${!cond && info !== undefined ? `  → ${JSON.stringify(info)}` : ''}`);

async function connect(url) {
  const ws = new WebSocket(url);
  await new Promise((r, j) => { ws.addEventListener('open', r, { once: true }); ws.addEventListener('error', j, { once: true }); });
  let id = 0; const pending = new Map();
  ws.addEventListener('message', (e) => { const m = JSON.parse(e.data); if (pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } });
  const send = (method, params = {}) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); setTimeout(() => r({ timeout: true }), 8000); });
  const run = async (x) => { const r = await send('Runtime.evaluate', { expression: `(async () => { ${x} })()`, awaitPromise: true, returnByValue: true }); return r.result?.result?.value; };
  return { ws, send, run };
}
const mainPage = async () => (await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()).find((p) => p.type === 'page' && !p.url.includes('#quick'));
const errorsSince = async (c, n) => ((await c.run(`return (await window.meshdeck.app.errorLog()).data`)) ?? []).slice(n);

let page = await connect((await mainPage()).webSocketDebuggerUrl);
// Make sure we're in the app (demo) so Settings can be checked later.
await page.run(`const b = [...document.querySelectorAll('button')].find(b => /demo network/i.test(b.textContent)); if (b) { b.click(); await new Promise(r => setTimeout(r, 2500)); } return 1`);
const before = ((await page.run(`return (await window.meshdeck.app.errorLog()).data`)) ?? []).length;
const prefsBefore = await page.run(`return (await window.meshdeck.app.getPrefs()).data`);

// 1. Graphics process crash.
const browser = await connect((await (await fetch(`http://127.0.0.1:${PORT}/json/version`)).json()).webSocketDebuggerUrl);
await browser.send('Browser.crashGpuProcess');
await wait(4000);
const gpuLogs = await errorsSince(page, before);
const prefsAfter = await page.run(`return (await window.meshdeck.app.getPrefs()).data`);
const alive = await page.run(`return 1 + 1`);
check('A graphics crash is written to the error log', gpuLogs.some((l) => l.where === 'process:GPU' && /Graphics \(GPU\) process crashed|stopped unexpectedly/.test(l.message)), gpuLogs);
check('…and graphics acceleration is switched off for the next start', prefsBefore?.hardwareAcceleration !== false && prefsAfter?.hardwareAcceleration === false && !!prefsAfter?.gpuAutoDisabledAt, { before: prefsBefore?.hardwareAcceleration, after: prefsAfter });
check('Zero+ keeps working after the graphics crash', alive === 2, alive);

// The settings page explains what happened.
const notice = await page.run(`const W = (ms) => new Promise(r => setTimeout(r, ms));
  [...document.querySelectorAll('.nav-item')].find(x => x.querySelector('span')?.textContent === 'Application')?.click(); await W(1200);
  const n = document.querySelector('.gpu-auto-notice'); const t = [...document.querySelectorAll('[aria-label="Graphics acceleration"]')][0];
  return { notice: n?.textContent ?? null, toggleOff: t ? t.getAttribute('aria-checked') === 'false' || !t.className.includes('on') : null };`);
check('Settings → Application says it was turned off automatically', /Turned off automatically/.test(notice?.notice ?? '') && /graphics driver/.test(notice?.notice ?? ''), notice);

// 2. Page crash: it's logged, and the window reloads and works again.
const n2 = ((await page.run(`return (await window.meshdeck.app.errorLog()).data`)) ?? []).length;
const id = (await mainPage()).id;
page.send('Page.crash');
await wait(2500);
page.ws.close();
let back = null;
for (let i = 0; i < 20 && !back; i++) {
  await wait(500);
  try {
    const t = await mainPage();
    if (t) { const c = await connect(t.webSocketDebuggerUrl); if ((await c.run(`return document.readyState`)) === 'complete' && (await c.run(`return !!document.getElementById('root')?.children.length`))) back = c; else c.ws.close(); }
  } catch { /* reloading */ }
}
check('A crashed page reloads by itself and works again', !!back, { id });
if (back) {
  const pageLogs = await errorsSince(back, n2);
  check('…and the page crash is written to the error log', pageLogs.some((l) => l.where === 'process:renderer' && l.message.startsWith('Page crashed') && /index\.html/.test(l.page ?? '')), pageLogs);
  page = back;
}

// 3. Crash dumps stay on this PC, in the data folder.
const dumps = [];
const walk = (d, depth = 0) => { if (depth > 4 || !existsSync(d)) return; for (const e of readdirSync(d)) { const p = path.join(d, e); if (statSync(p).isDirectory()) walk(p, depth + 1); else if (/\.dmp$/i.test(e)) dumps.push(e); } };
await wait(1500);
walk(path.join(DATA, 'Crashpad'));
check('Crash dumps are saved in the data folder (Crashpad), not uploaded', dumps.length >= 1, { dir: path.join(DATA, 'Crashpad'), dumps });

// Put the preference back, so nothing carries over.
await page.run(`await window.meshdeck.app.setPrefs({ hardwareAcceleration: true, gpuAutoDisabledAt: '' }); return 1`);
console.log(results.join('\n'));
console.log(`\n${results.filter((r) => r.startsWith('PASS')).length}/${results.length} passed`);
page.ws.close(); browser.ws.close();
process.exit(results.some((r) => r.startsWith('FAIL')) ? 1 : 0);
