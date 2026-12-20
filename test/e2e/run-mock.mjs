// Live-path tests: Zero+'s REAL eero connection (sign-in, the background monitor, timed pauses,
// retries, session refresh) against the fake eero server, with faults injected on purpose and a
// 500-device network. Run with `npm run test:mock` (add `--packaged` to test release/win-unpacked).
// Uses its own temporary data folder and port 9336; your real Zero+ and sign-in are never touched.
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startMockEero, CODE } from '../mock-eero/server.mjs';
import { COVERAGE_DIR, snapshot, finish } from './coverage.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
const PORT = 9336;
const packaged = process.argv.includes('--packaged');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const check = (label, cond, info) => { results.push(`${cond ? 'PASS' : 'FAIL'}  ${label}${!cond && info !== undefined ? `  → ${JSON.stringify(info).slice(0, 600)}` : ''}`); };

const mock = await startMockEero({ latencyMs: 20 });
const data = mkdtempSync(path.join(os.tmpdir(), 'zeroplus-mock-'));
const env = { ...process.env, ZEROPLUS_DATA_DIR: data, ZEROPLUS_EERO_API: mock.url };
delete env.VITE_DEV_SERVER_URL;
const exe = packaged ? path.join(root, 'release', 'win-unpacked', 'ZeroPlus.exe') : createRequire(import.meta.url)('electron');
// Keep drawing when another window covers this one: a covered Chromium window stops drawing,
// slows its timers to about once a minute and keeps removed animated elements until it draws
// again, which made long runs slow and look like a leak. Test copies only.
const KEEP_DRAWING = '--disable-features=CalculateNativeWinOcclusion';
const app = spawn(exe, packaged ? [`--remote-debugging-port=${PORT}`, KEEP_DRAWING] : ['.', `--remote-debugging-port=${PORT}`, KEEP_DRAWING], { cwd: root, env, stdio: 'ignore' });
// Coverage runs save what the windows ran every 20 s (nothing happens otherwise).
const covTimer = COVERAGE_DIR ? setInterval(() => snapshot(PORT), 20_000) : null;
const ctl = (what, body) => fetch(`${mock.url}/__mock/${what}`, { method: 'POST', body: JSON.stringify(body ?? {}) }).then((r) => r.json());
const mockLog = () => fetch(`${mock.url}/__mock/log`).then((r) => r.json());

async function page() {
  for (let i = 0; i < 60; i++) {
    try {
      const t = (await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()).find((p) => p.type === 'page' && !p.url.includes('#quick'));
      if (t) return t;
    } catch { /* starting */ }
    await wait(500);
  }
  throw new Error('Zero+ didn’t start');
}
async function connect(t) {
  const ws = new WebSocket(t.webSocketDebuggerUrl);
  await new Promise((r) => ws.addEventListener('open', r, { once: true }));
  let id = 0; const pending = new Map(); const errors = [];
  ws.addEventListener('message', (e) => {
    const m = JSON.parse(e.data);
    if (pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); return; }
    if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description?.slice(0, 200));
  });
  const send = (method, params = {}) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
  const run = async (x) => { const r = await send('Runtime.evaluate', { expression: `(async () => { ${x} })()`, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description); return r.result?.result?.value; };
  await send('Runtime.enable');
  return { ws, run, send, errors };
}
const H = `const W = (ms) => new Promise(r => setTimeout(r, ms));
  const until = async (fn, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { const v = fn(); if (v) return v; await W(100); } return null; };
  const nav = async (l) => { [...document.querySelectorAll('.nav-item')].find(x => x.querySelector('span')?.textContent === l)?.click(); await W(900); };
  const set = (el, v) => { Object.getOwnPropertyDescriptor(el.constructor.prototype, 'value').set.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); };
  const submit = (f) => f.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  const btn = (re, root = document) => [...root.querySelectorAll('button')].find(b => re.test(b.textContent));
  const key = (k, o = {}) => window.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, ...o }));
  const closeAll = async () => { for (let i = 0; i < 3 && document.querySelector('.drawer, .modal, .kbar'); i++) { key('Escape'); await W(250); } };
  const errorsOnPage = () => document.querySelectorAll('.page-error, .error-card').length;`;

let c;
try {
  c = await connect(await page());
  await wait(1500);

  // 1. Sign in with an email code: a wrong code first, then the right one.
  const signin = await c.run(`${H}
    await until(() => document.querySelector('input[type=email]'));
    set(document.querySelector('input[type=email]'), 'tester@example.com');
    submit(document.querySelector('.login-form form'));
    const codeBox = await until(() => document.querySelector('.login-code'));
    if (!codeBox) return { step: 'no code box', text: document.querySelector('.login-form')?.innerText.slice(0, 200) };
    set(codeBox, '000000'); submit(codeBox.closest('form')); await W(1200);
    const wrong = { error: document.querySelector('.login-error')?.innerText ?? null };
    set(document.querySelector('.login-code'), '${CODE}'); submit(document.querySelector('.login-code').closest('form'));
    const shell = await until(() => document.querySelector('.nav-item'), 10000);
    const g = await until(() => document.querySelector('.wn-modal'), 2500); if (g) { btn(/Got it/, g)?.click(); await W(300); }
    return { wrong, signedIn: !!shell, network: document.querySelector('.net-switch-btn, .sidebar')?.innerText?.split('\\n')[0] ?? null };`);
  check('Sign-in: a wrong code is refused with a clear message and eero’s reference', /wasn’t accepted/.test(signin.wrong?.error ?? '') && /error\.code\.invalid/.test(signin.wrong?.error ?? ''), signin);
  check('Sign-in: the right code signs in (real sign-in code path, cookie session)', signin.signedIn, signin);
  check('The session is saved encrypted on disk', existsSync(path.join(data, 'session.bin')));

  // 2. Every page through the real connection.
  const pages = await c.run(`${H}
    const items = [...document.querySelectorAll('.nav-item')]; const bad = [];
    for (const it of items) { it.click(); await W(900); if (errorsOnPage()) bad.push(it.innerText.trim()); }
    await nav('Overview');
    return { count: items.length, bad };`);
  check(`All ${pages.count} pages load over the real connection`, pages.count >= 17 && !pages.bad.length, pages);

  // 3. Faults.
  await ctl('fault', { mode: '429', count: 2 });
  const r429 = await c.run(`${H} key('r', { ctrlKey: true }); await W(4500); return { errors: errorsOnPage(), signedIn: (await window.meshdeck.auth.status()).data.signedIn };`);
  const after429 = (await mockLog()).filter((e) => e.status === 429).length;
  check('“Too many requests” (429) is retried politely and the page still loads', after429 >= 1 && r429.errors === 0 && r429.signedIn, { after429, r429 });

  await ctl('fault', { mode: 'expired', count: 1 });
  const before = (await mockLog()).length;
  const rexp = await c.run(`${H} key('r', { ctrlKey: true }); await W(3500); return { errors: errorsOnPage(), signedIn: (await window.meshdeck.auth.status()).data.signedIn, onLogin: !!document.querySelector('.login-form') };`);
  const refreshed = (await mockLog()).slice(before).some((e) => e.path === '/2.2/login/refresh' && e.status === 200);
  check('An expired session is refreshed quietly; you stay signed in', refreshed && rexp.signedIn && !rexp.onLogin, { refreshed, rexp });

  await ctl('fault', { mode: 'garbled', count: 1 });
  const rgar = await c.run(`${H} key('r', { ctrlKey: true }); await W(2500); key('r', { ctrlKey: true }); await W(2500); return { errors: errorsOnPage(), alive: 1 + 1 };`);
  check('A garbled reply from eero doesn’t crash anything; the next refresh recovers', rgar.alive === 2 && rgar.errors === 0, rgar);

  await ctl('fault', { mode: 'slow', count: 6, ms: 4000 });
  const rslow = await c.run(`${H} await nav('Devices'); await nav('eeros'); await W(9000); return { errors: errorsOnPage() };`);
  check('Slow replies (4 s) only delay pages; nothing errors', rslow.errors === 0, rslow);
  await ctl('fault', { mode: 'none' });

  await ctl('fault', { mode: 'down', count: 1000 });
  const rdown = await c.run(`${H} await nav('Overview'); key('r', { ctrlKey: true });
    const shown = await until(() => /Can’t reach eero/.test(document.body.innerText), 25000);
    return { shown: !!shown, banner: document.querySelector('.offline-banner')?.innerText?.split('\\n')[0] ?? null, pageStillShowsData: !!document.querySelector('.ov-list, .stat, .card') };`);
  check('eero unreachable: Zero+ says “Can’t reach eero” and keeps the last data on screen', rdown.shown && rdown.pageStillShowsData, rdown);
  await ctl('fault', { mode: 'none' });
  const rback = await c.run(`${H} key('r', { ctrlKey: true }); const back = await until(() => !/Can’t reach eero/.test(document.querySelector('.sidebar')?.innerText ?? document.body.innerText), 25000); return { back: !!back, errors: errorsOnPage() };`);
  check('…and recovers by itself once eero answers again', rback.back && rback.errors === 0, rback);

  // 4. Background monitor: an eero going offline is noticed and logged.
  // The monitor reuses an eero list fetched in the last minute (by design), so wait that out.
  await c.run(`await window.meshdeck.app.checkNow(); return 1`);
  await ctl('eero', { index: 1, online: false });
  await wait(57_000);
  await c.run(`await window.meshdeck.app.checkNow(); return 1`);
  const eerolog = () => { try { return JSON.parse(readFileSync(path.join(data, 'eerolog.json'), 'utf8')); } catch { return []; } };
  const off = eerolog();
  await ctl('eero', { index: 1, online: true });
  await wait(57_000);
  await c.run(`await window.meshdeck.app.checkNow(); return 1`);
  const on = eerolog();
  check('Background monitor: an eero going offline and back is noticed and logged', off.length === 1 && !off[0].end && on.length === 1 && !!on[0].end, { off, on });

  // 5. Timed pause through the background process, end to end.
  const tp = await c.run(`${H}
    await closeAll(); await nav('Devices');
    const row = await until(() => [...document.querySelectorAll('.dv-table tbody tr.clickable')].find(r => !r.textContent.includes('Resume')));
    row.click(); await W(800);
    const d = document.querySelector('.drawer'); const name = d.querySelector('.dv-hero h3')?.textContent;
    const sel = d.querySelector('.pause-for select'); Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(sel, '30m'); sel.dispatchEvent(new Event('change', { bubbles: true })); await W(2000);
    const t = (await window.meshdeck.pause.list()).data[0];
    if (!t) return { name, timer: null };
    await window.meshdeck.pause.set({ kind: t.kind, key: t.key, name: t.name, paths: t.paths, until: Date.now() + 2500 });
    await closeAll();
    return { name, timer: t.key };`);
  await wait(7000);
  const puts = (await mockLog()).filter((e) => e.method === 'PUT' && /\/devices\//.test(e.path));
  const left = await c.run(`return (await window.meshdeck.pause.list()).data.length`);
  check('Timed pause: paused through eero, then resumed by the background process on time', puts.some((e) => e.body?.paused === true) && puts.some((e) => e.body?.paused === false) && left === 0, { tp, puts: puts.map((e) => [e.path, e.body]), left });

  // 5b. Guest Wi-Fi timer (1.4.3): set from the Guest network page, switched off by the background
  // process when it's up, and kept in the bell's alert history.
  const nid = (await mockLog()).map((e) => /^\/2\.2\/networks\/(\d+)/.exec(e.path)?.[1]).find(Boolean);
  const gt = await c.run(`${H}
    await closeAll(); await nav('Guest network');
    const sw = await until(() => document.querySelector('[aria-label="Guest network"]'));
    if (sw.getAttribute('aria-checked') !== 'true') { sw.click(); await W(1500); }
    const sel = await until(() => document.querySelector('select[aria-label="Turn the guest network off after a while"]'));
    if (!sel) return { step: 'no timer picker' };
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(sel, '1h'); sel.dispatchEvent(new Event('change', { bubbles: true })); await W(1500);
    const t = (await window.meshdeck.pause.list()).data.find(x => x.kind === 'guest');
    if (!t) return { step: 'no guest timer' };
    await window.meshdeck.pause.set({ kind: t.kind, key: t.key, name: t.name, paths: t.paths, until: Date.now() + 2500 });
    return { key: t.key, paths: t.paths };`);
  await wait(7000);
  const guestPuts = (await mockLog()).filter((e) => e.method === 'PUT' && e.path.endsWith('/guestnetwork'));
  const gAfter = await c.run(`${H} await W(1500); return { timers: (await window.meshdeck.pause.list()).data.length, sub: document.querySelector('.page-header p')?.textContent, history: (await window.meshdeck.alerts.list()).data.items.map(a => a.kind + ': ' + a.title) };`);
  check('Guest Wi‑Fi timer: the background process turns the guest network off on time', gt.key === `guest:${nid}` && guestPuts.some((e) => String(e.body?.enabled) === 'false') && gAfter.timers === 0, { gt, puts: guestPuts.map((e) => [e.path, e.body]), gAfter });
  check('…the page shows it off without a refresh, and the alert is in the bell’s history', /Off, so guests/.test(gAfter.sub ?? '') && gAfter.history.includes('timer: Guest network is off'), gAfter);

  // 5c. Per-device daily data alert (1.4.3): a device over its limit raises one alert, once a day.
  const da = await c.run(`${H}
    await closeAll();
    const now = new Date(); const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const raw = await window.meshdeck.request('GET', '/2.2/networks/${nid}/data_usage/breakdown?start=' + encodeURIComponent(midnight.toISOString()) + '&end=' + encodeURIComponent(now.toISOString()));
    const list = (raw?.data ?? raw)?.devices ?? [];
    const top = list.filter(d => d.nickname).map(d => ({ name: d.nickname, bytes: (d.download || 0) + (d.upload || 0) })).sort((a, b) => b.bytes - a.bytes)[0];
    if (!top || top.bytes < 1.5e9) return { step: 'no busy device', top };
    await nav('Devices');
    const row = await until(() => [...document.querySelectorAll('.dv-table tbody tr.clickable')].find(r => r.textContent.includes(top.name)));
    if (!row) return { step: 'device not in the table', top, rows: [...document.querySelectorAll('.dv-table tbody tr.clickable')].slice(0, 5).map(r => r.textContent.slice(0, 60)) };
    row.click(); await W(800);
    const sel = document.querySelector('.drawer select[aria-label="Daily data alert"]');
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(sel, '1'); sel.dispatchEvent(new Event('change', { bubbles: true })); await W(1200);
    await closeAll();
    await window.meshdeck.app.checkNow(); await W(1000);
    await window.meshdeck.app.checkNow(); await W(500); // a second check doesn't repeat it
    const hits = (await window.meshdeck.alerts.list()).data.items.filter(a => a.kind === 'usage');
    return { top: top.name, rules: (await window.meshdeck.app.getPrefs()).data.dataAlerts, hits: hits.map(a => a.title) };`);
  check('Daily data alert: a device over its limit raises one alert, kept in the history', da.hits?.length === 1 && da.hits[0] === `${da.top} used over 1 GB today` && da.rules?.length === 1, da);
  await c.run(`await window.meshdeck.app.setPrefs({ dataAlerts: [] }); return 1`);

  // 5d. eeroOS update (1.4.4): eero's release notes (from its asset host), Install now, then the
  // background process follows each eero, holds "eero offline" alerts while they restart, and says
  // when it's done or that an eero didn't update. Past updates are made short so this runs in minutes.
  await ctl('update', { stuck: 1, durationMs: 60_000, pastSecs: 65 });
  const alertKinds = () => c.run(`return (await window.meshdeck.alerts.list()).data.items.map(a => ({ kind: a.kind, title: a.title, body: a.body }))`);
  const eeroAlertsBefore = (await alertKinds()).filter((a) => a.kind === 'eero').length;
  const runNow = () => c.run(`return (await window.meshdeck.updateRun.get()).data`);
  const up1 = await c.run(`${H}
    await closeAll(); await nav('Updates & admins');
    await until(() => document.querySelector('.up-size'), 10000);
    const r = { notes: [...document.querySelectorAll('.up-notes li')].slice(0, 3).map(l => l.textContent), size: document.querySelector('.up-size')?.textContent };
    btn(/^Install now$/).click();
    const m = await until(() => document.querySelector('.modal'), 3000);
    r.confirm = m?.textContent; btn(/^Install now$/, m)?.click();
    await until(() => document.querySelector('.up-run'), 10000);
    r.card = document.querySelector('.up-run h2')?.textContent;
    return r;`);
  const started = await runNow();
  check('eeroOS release notes come through eero’s asset host (here the fake server), size pulled out', /Faster roaming/.test(up1.notes?.[0] ?? '') && /Download: up to 175 MB/.test(up1.size ?? ''), up1);
  check('Install now: the background process follows the update, estimating from past updates', up1.card === 'Updating to eeroOS 7.7.0' && started?.source === 'zeroplus' && started?.expectedSecs === 65 && started?.eeros?.length === 3 && !started.finishedAt, { up1, started });
  await wait(40_000); // the eeros are restarting now
  await c.run(`await window.meshdeck.app.checkNow(); return 1`);
  await wait(3000);
  const mid = await runNow();
  const midAlerts = (await alertKinds()).filter((a) => a.kind === 'eero').length;
  check('…eeros restarting are followed, and “eero offline” alerts wait', mid?.eeros?.some((e) => e.phase === 'restarting' || e.phase === 'updated') && !mid.finishedAt && midAlerts === eeroAlertsBefore, { mid: mid?.eeros?.map((e) => e.phase), midAlerts, eeroAlertsBefore });
  let end1 = null;
  for (let i = 0; i < 40 && !end1?.finishedAt; i++) { await wait(3000); end1 = await runNow(); }
  const partialAlerts = await alertKinds();
  const partialPage = await c.run(`${H} await until(() => document.querySelector('.up-run[data-update-run="partial"]'), 5000); return document.querySelector('.up-run')?.textContent`);
  check('An eero that doesn’t come back on the new version: “didn’t finish”, naming it, in the bell’s history', end1?.result === 'partial' && end1.eeros.map((e) => e.phase).join() === 'updated,stuck,updated' && partialAlerts.some((a) => a.kind === 'update' && a.title === 'eeroOS update didn’t finish' && /Office didn’t update to 7\.7\.0/.test(a.body)) && /didn’t finish/.test(partialPage ?? ''), { end1, partial: partialAlerts.filter((a) => a.kind === 'update'), partialPage });
  check('…and no “eero offline/back” alerts from the restarts', partialAlerts.filter((a) => a.kind === 'eero').length === eeroAlertsBefore, partialAlerts.filter((a) => a.kind === 'eero'));
  await ctl('update', { stuck: null });
  await c.run(`${H} btn(/^Dismiss$/, document.querySelector('.up-run'))?.click(); await W(1500);
    btn(/^Install now$/)?.click(); const m = await until(() => document.querySelector('.modal'), 3000); btn(/^Install now$/, m)?.click(); await until(() => document.querySelector('.up-run'), 10000); return 1;`);
  let end2 = null;
  for (let i = 0; i < 40 && !end2?.finishedAt; i++) { await wait(3000); end2 = await runNow(); }
  const doneAlert = (await alertKinds()).find((a) => a.kind === 'update' && a.title === 'eeroOS update finished');
  check('Install again: every eero updates, and Zero+ says so once with the time it took', end2?.result === 'done' && /^All 3 eeros are on 7\.7\.0\. It took \d+ min\.$/.test(doneAlert?.body ?? ''), { end2, doneAlert });
  await c.run(`await window.meshdeck.updateRun.dismiss(); return 1`);

  // 5e. New-device alert buttons (1.4.6): one device joins, its alert has Pause it / Show device.
  // Pause it pauses it through eero, and the confirmation's Unpause turns it back on.
  const notes = async () => (await c.run(`return (await window.meshdeck.test.notifications()).data`)) ?? [];
  const press = (i, b) => c.run(`await window.meshdeck.test.pressButton(${i}, ${b}); return 1`);
  const count0 = await c.run(`return (await window.meshdeck.request('GET', '/2.2/networks/${nid}/devices')).data.length`);
  const newName = `Test device ${count0 + 1}`;
  await ctl('scale', { devices: count0 + 1 });
  // A fresh list (the background check reuses one fetched in the last minute, like the one above).
  await c.run(`await window.meshdeck.request('GET', '/2.2/networks/${nid}/devices'); await window.meshdeck.app.checkNow(); return 1`);
  await wait(1000);
  const joined = (await notes()).find((n) => n.title === 'New device joined' && n.body.includes(newName));
  check('New device alert: has Pause it and Show device buttons', joined && joined.buttons.join() === 'Pause it,Show device', { joined, all: (await notes()).map((n) => n.title) });
  if (joined) {
    await press(joined.i, 1);
    const shown = await c.run(`${H} const d = await until(() => document.querySelector('.drawer'), 6000); return { page: document.querySelector('.page-header h1')?.textContent, drawer: d?.textContent?.slice(0, 200) }`);
    check('…Show device opens Zero+ on that device’s panel', shown.page === 'Devices' && (shown.drawer ?? '').includes(newName), shown);
    await c.run(`${H} await closeAll(); return 1`);
    const putsBefore = (await mockLog()).length;
    await press(joined.i, 0);
    await wait(800);
    const pausePuts = (await mockLog()).slice(putsBefore).filter((e) => e.method === 'PUT' && /\/devices\//.test(e.path));
    const paused = (await notes()).find((n) => n.title === `Paused ${newName}`);
    const state1 = await c.run(`return (await window.meshdeck.request('GET', '/2.2/networks/${nid}/devices')).data.find(d => d.nickname === '${newName}')?.paused`);
    check('…Pause it pauses the device through eero, and the confirmation has Unpause', pausePuts.some((e) => e.body?.paused === true) && state1 === true && paused?.buttons.join() === 'Unpause', { pausePuts, state1, paused });
    if (paused) await press(paused.i, 0);
    await wait(800);
    const state2 = await c.run(`return (await window.meshdeck.request('GET', '/2.2/networks/${nid}/devices')).data.find(d => d.nickname === '${newName}')?.paused`);
    const back = (await notes()).find((n) => n.title === `${newName} is back online`);
    const hist = await c.run(`return (await window.meshdeck.alerts.list()).data.items.map(a => a.title)`);
    check('…Unpause turns it back on, and both are in the bell’s history', state2 === false && !!back && hist.includes(`Paused ${newName}`) && hist.includes(`${newName} is back online`), { state2, back, hist: hist.slice(0, 5) });
  }

  // 5f. Scheduled restart (1.4.6): a heads-up with "Skip this time", the restart through eero, the
  // eeros followed until every one is back, "eero offline" alerts held meanwhile, and the result on
  // the eeros page. A second one the same day is skipped. (Test copies can set a restart seconds ahead.)
  await ctl('restart', { durationMs: 30_000, stuck: null });
  const eeroAlerts0 = (await alertKinds()).filter((a) => a.kind === 'eero').length;
  await c.run(`await window.meshdeck.test.restartAt(8000); return 1`);
  await wait(1500);
  const warn = (await notes()).find((n) => n.title.startsWith('Restarting your eeros at '));
  check('Scheduled restart: a heads-up alert first, with Skip this time', warn?.buttons.join() === 'Skip this time', { warn, all: (await notes()).slice(-3) });
  await wait(9000);
  const rebooted = (await mockLog()).some((e) => e.method === 'POST' && e.path === `/2.2/networks/${nid}/reboot`);
  const running = await c.run(`return (await window.meshdeck.restart.status()).data`);
  check('…restarts the network through eero on time, and follows it', rebooted && running?.running === true, { rebooted, running });
  await wait(6000);
  await c.run(`await window.meshdeck.app.checkNow(); return 1`); // the monitor sees eeros offline mid-restart
  let rs = null;
  for (let i = 0; i < 30 && !(rs?.history?.[0]?.result === 'ok'); i++) { await wait(3000); rs = await c.run(`return (await window.meshdeck.restart.status()).data`); }
  const backAlert = (await notes()).find((n) => n.title === 'All eeros are back online');
  const eeroAlerts1 = (await alertKinds()).filter((a) => a.kind === 'eero').length;
  check('…says when every eero is back, with how long it took', rs?.history?.[0]?.result === 'ok' && /^The scheduled restart took \d+ (seconds|min)\.$/.test(backAlert?.body ?? ''), { rs, backAlert });
  check('…and no “eero offline/back” alerts from the restart', eeroAlerts1 === eeroAlerts0, { eeroAlerts0, eeroAlerts1 });
  const card = await c.run(`${H} await closeAll(); await nav('eeros'); await until(() => document.querySelector('.restart-history-title'), 5000); return [...document.querySelectorAll('.card')].find(x => /Scheduled restart/.test(x.textContent))?.textContent`);
  check('…and the eeros page lists it under Recent restarts', /Recent restarts/.test(card ?? '') && /All eeros back in/.test(card ?? ''), card?.slice(0, 300));
  const logBefore = (await mockLog()).length;
  await c.run(`await window.meshdeck.test.restartAt(2000); return 1`);
  await wait(4000);
  const again = await c.run(`return (await window.meshdeck.restart.status()).data`);
  const reboots2 = (await mockLog()).slice(logBefore).filter((e) => e.path.endsWith('/reboot')).length;
  check('A second scheduled restart the same day is skipped', reboots2 === 0 && again?.history?.[0]?.reason === 'Already restarted today', { reboots2, again: again?.history?.[0] });

  // 6. A 500-device network.
  await ctl('scale', { devices: 500 });
  const big = await c.run(`${H}
    await closeAll(); await nav('Overview'); key('r', { ctrlKey: true }); await W(2500);
    const t0 = performance.now(); await nav('Devices');
    await until(() => document.querySelectorAll('.dv-table tbody tr.clickable').length > 10, 15000);
    const ms = Math.round(performance.now() - t0);
    // 1.4.7: only the rows near the visible part are drawn; scrolling draws the rest.
    const all = Number(document.querySelector('.dv-table')?.getAttribute('aria-rowcount') ?? 0) - 1;
    const drawn = document.querySelectorAll('.dv-table tbody tr.clickable').length;
    const content = document.querySelector('.content');
    const scrollH = content.scrollHeight;
    content.scrollTop = content.scrollHeight; await W(600);
    const rowsNow = [...document.querySelectorAll('.dv-table tbody tr.clickable')];
    const lastRow = rowsNow.at(-1);
    const lastVisible = !!lastRow && lastRow.getBoundingClientRect().bottom <= content.getBoundingClientRect().bottom + 2 && lastRow.getBoundingClientRect().bottom > content.getBoundingClientRect().top;
    const atEnd = { drawn: rowsNow.length, lastIndex: Number(lastRow?.getAttribute('aria-rowindex') ?? 0), lastVisible };
    content.scrollTop = 0; await W(400);
    const tile = [...document.querySelectorAll('.dv-tile')].map(x => x.innerText.replace(/\\s+/g, ' '));
    const search = document.querySelector('.dv-search input, input[type=search], .page input[placeholder*="Search"]');
    if (search) { set(search, 'Test device 500'); await W(800); }
    const filtered = document.querySelectorAll('.dv-table tbody tr.clickable').length;
    if (search) { set(search, ''); await W(400); }
    const m = performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : null;
    for (const l of ['Overview', 'Network map', 'Signal', 'Activity', 'Devices']) await nav(l);
    return { ms, all, drawn, scrollH, atEnd, tile, filtered, heapMB: m, errors: errorsOnPage() };`);
  check('500 devices: the Devices page loads in under 4 s and search finds one device', big.ms < 4000 && big.filtered === 1 && big.errors === 0, big);
  check('…only the rows on screen are drawn, and scrolling to the bottom reaches the last device', big.all > 300 && big.drawn < 120 && big.atEnd.drawn < 120 && big.atEnd.lastIndex === big.all + 1 && big.atEnd.lastVisible, big);

  // 7. Sign out ends the session with eero and removes the saved sign-in.
  const out = await c.run(`${H} await closeAll(); document.querySelector('button[title="Sign out"]')?.click(); await W(400);
    const m = document.querySelector('.modal'); if (m) btn(/Sign out/, m)?.click();
    return { onLogin: !!(await until(() => document.querySelector('.login-form'), 6000)) };`);
  await wait(800);
  const loggedOut = (await mockLog()).some((e) => e.path === '/2.2/logout');
  check('Sign out tells eero, shows the sign-in page and deletes the saved sign-in', out.onLogin && loggedOut && !existsSync(path.join(data, 'session.bin')), { out, loggedOut });

  check('No errors in the page during all of this', !c.errors.length, c.errors);
} catch (e) {
  check('The run finished', false, e.message);
} finally {
  clearInterval(covTimer);
  await finish(PORT);
  c?.ws.close();
  app.kill();
  await wait(1500);
  await mock.close();
  try { rmSync(data, { recursive: true, force: true }); } catch { /* still in use */ }
}
console.log(results.join('\n'));
console.log(`\n${results.filter((r) => r.startsWith('PASS')).length}/${results.length} passed`);
process.exit(results.some((r) => r.startsWith('FAIL')) ? 1 : 0);
