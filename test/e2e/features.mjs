// End-to-end checks of Zero+'s features on a demo copy (:9334). Run through `npm run test:e2e`.
// Usage: node features.mjs <screenshotsDir> <dataDir>
import { writeFileSync, mkdirSync, readFileSync, existsSync } from 'node:fs';
const [out, DATA] = process.argv.slice(2); mkdirSync(out, { recursive: true });
const list = await (await fetch('http://127.0.0.1:9334/json')).json();
const ws = new WebSocket(list.find((p) => p.type === 'page').webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener('open', r, { once: true }));
let id = 0; const pending = new Map(); const errors = [];
ws.addEventListener('message', (e) => {
  const m = JSON.parse(e.data);
  if (pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); return; }
  if (m.method === 'Runtime.exceptionThrown') errors.push('EXCEPTION ' + (m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text).slice(0, 300));
  if (m.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(m.params.type)) errors.push(`console.${m.params.type} ` + m.params.args.map((a) => a.value ?? a.description).join(' ').slice(0, 300));
});
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const run = async (expression) => { const r = await send('Runtime.evaluate', { expression: `(async () => { ${expression} })()`, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description); return r.result?.result?.value; };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const shot = async (name) => { await wait(400); const r = await send('Page.captureScreenshot', { format: 'png' }); writeFileSync(`${out}/${name}.png`, Buffer.from(r.result.data, 'base64')); };
await send('Runtime.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1.25, mobile: false });
const results = [];
const check = (label, cond, info) => { results.push(`${cond ? 'PASS' : 'FAIL'}  ${label}${info !== undefined && !cond ? `  → ${JSON.stringify(info)}` : ''}`); };
const H = `const W = (ms) => new Promise(r => setTimeout(r, ms));
  const nav = async (l) => { [...document.querySelectorAll('.nav-item')].find(x => x.querySelector('span')?.textContent === l).click(); await W(900); };
  const key = (k, o = {}) => window.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, ...o }));
  const typeIn = (el, v) => { const set = Object.getOwnPropertyDescriptor(el.constructor.prototype, 'value').set; set.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); };
  const btn = (re, root = document) => [...root.querySelectorAll('button')].find(b => re.test(b.textContent));`;

// --- What's new after updating from 1.2.0: shows every version since, newest first
const CURRENT = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8')).version;
await run(`await window.meshdeck.app.setPrefs({ lastSeenVersion: '1.2.0', theme: 'dark' }); return 1`);
await run(`location.reload(); return 1`); await wait(2500);
await run(`${H} btn(/demo network/i)?.click(); await W(2500); return 1`);
const wn = await run(`const m = document.querySelector('.wn-modal'); return m && { title: m.querySelector('h2').textContent, versions: [...m.querySelectorAll('.wn-release-head .badge')].map(b => b.textContent), chips: [...m.querySelectorAll('.wn-chip')].map(c => c.textContent.trim()) }`);
check(`What’s new shows ${CURRENT} after updating from 1.2.0`, wn?.title === `Zero+ updated to ${CURRENT}` && wn.versions[0] === `v${CURRENT}` && !wn.versions.includes('v1.2.0'), wn);
check('What’s new has New and Improved groups', wn && ['✨ New', '🚀 Improved'].every((c) => wn.chips.includes(c)), wn?.chips);
const thanks = await run(`const t = document.querySelector('.wn-modal .wn-thanks'); return t && { first: t === document.querySelector('.wn-body').firstElementChild, sign: t.querySelector('.wn-thanks-sign')?.textContent, downloads: /passed 150 downloads/.test(t.textContent), site: [...t.querySelectorAll('button')].some((b) => /jclabs\\.pages\\.dev/.test(b.textContent)) }`);
check('1.4.5 update pop-up opens with the thank-you card and a link to jclabs.pages.dev', CURRENT !== '1.4.5' || (thanks?.first && thanks.sign === '— Jake Coolnia' && thanks.site && thanks.downloads), thanks);
await shot('1-whats-new');
await run(`${H} btn(/Got it/, document.querySelector('.wn-modal'))?.click(); await W(300); return 1`);

// --- Quick search
const kb = await run(`${H} key('k', { ctrlKey: true }); await W(300);
  const input = document.querySelector('.kbar input'); if (!input) return null;
  const empty = [...document.querySelectorAll('.kbar-group')].map(g => g.textContent);
  typeIn(input, 'galaxy'); await W(250);
  const dev = [...document.querySelectorAll('.kbar-item b')].map(b => b.textContent);
  typeIn(input, 'dns'); await W(250);
  const dns = [...document.querySelectorAll('.kbar-item')].map(i => i.querySelector('b').textContent + ' | ' + (i.querySelector('.kbar-text span')?.textContent ?? ''));
  typeIn(input, 'zzzzqqq'); await W(200);
  const none = document.querySelector('.kbar-empty')?.textContent;
  return { empty, dev, dns, none };`);
check('Ctrl+K opens quick search with Actions and Pages', kb?.empty?.includes('Actions') && kb.empty.includes('Pages'), kb?.empty);
check('Quick search finds a device by name', kb?.dev?.some((t) => /galaxy/i.test(t)), kb?.dev);
check('Quick search finds the DNS setting on Advanced network', kb?.dns?.some((t) => /DNS servers \| Advanced network/.test(t)), kb?.dns);
check('Quick search shows a “nothing matches” message', /Nothing matches/.test(kb?.none ?? ''), kb?.none);
await run(`${H} const input = document.querySelector('.kbar input'); typeIn(input, 'galaxy'); await W(250); return 1`);
await shot('2-quick-search');
const open = await run(`${H} const input = document.querySelector('.kbar input');
  input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); await W(1400);
  return { kbarGone: !document.querySelector('.kbar'), crumb: document.querySelector('.crumbs b')?.textContent, drawer: document.querySelector('.drawer .dv-hero h3')?.textContent };`);
check('Enter opens the device on the Devices page with its panel open', open?.kbarGone && open.crumb === 'Devices' && /galaxy/i.test(open.drawer ?? ''), open);

// --- Device panel: timeline + note
const tl = await run(`return { rows: document.querySelectorAll('.drawer .tl-row:not(.tl-axis)').length, segs: document.querySelectorAll('.drawer .tl-bar i').length, facts: document.querySelector('.drawer .tl-facts')?.textContent }`);
check('Device panel shows a 7-day timeline with online periods', tl?.rows === 7 && tl.segs > 3, tl);
await run(`document.querySelector('.drawer .tl')?.scrollIntoView({ block: 'center' }); return 1`);
await shot('3-device-timeline');
const note = await run(`${H} const ta = document.querySelector('.drawer .dv-note textarea'); typeIn(ta, 'Jordan’s phone (test note)'); ta.dispatchEvent(new FocusEvent('focusout', { bubbles: true })); ta.blur(); await W(500);
  const msg = document.querySelector('.drawer .dv-note .muted')?.textContent;
  key('Escape'); await W(300);
  const search = document.querySelector('.page input[placeholder^="Search"]'); typeIn(search, 'test note'); await W(300);
  const rows = [...document.querySelectorAll('.dv-table tbody tr .t')].map(t => t.textContent);
  typeIn(search, ''); await W(200);
  key('k', { ctrlKey: true }); await W(300); typeIn(document.querySelector('.kbar input'), 'test note'); await W(250);
  const kbar = [...document.querySelectorAll('.kbar-item b')].map(b => b.textContent); key('Escape'); document.querySelector('.kbar input')?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await W(200);
  return { msg, rows, kbar };`);
check('Note saves on blur', /Saved|Saving/.test(note?.msg ?? ''), note?.msg);
check('Device list search finds the device by its note', note?.rows?.length === 1 && /galaxy/i.test(note.rows[0]), note?.rows);
check('Quick search finds the device by its note', note?.kbar?.some((t) => /galaxy/i.test(t)), note?.kbar);

// --- Right-click menu + undo
const ctx = await run(`${H} const row = document.querySelector('.dv-table tbody tr.clickable');
  const name = row.querySelector('.t').textContent;
  row.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: 600, clientY: 400 })); await W(250);
  const items = [...document.querySelectorAll('.ctx-menu button')].map(b => b.textContent);
  return { name, items };`);
check('Right-click on a device opens its menu', ctx?.items?.includes('Pause internet') && ctx.items.includes('Copy IP address') && ctx.items.some((t) => /Block device/.test(t)), ctx?.items);
await shot('4-right-click-menu');
const undo = await run(`${H} btn(/Pause internet/, document.querySelector('.ctx-menu')).click(); await W(1200);
  const name = ${JSON.stringify(ctx?.name ?? '')};
  const toast = [...document.querySelectorAll('.toast')].map(t => t.textContent).find(t => t.includes('paused'));
  const pausedChip = [...document.querySelectorAll('.dv-table tbody tr')].find(r => r.querySelector('.t')?.textContent === name)?.textContent.includes('Paused');
  const u = [...document.querySelectorAll('.toast .toast-action')].find(b => b.closest('.toast').textContent.includes('paused'));
  u?.click(); await W(1400);
  const after = [...document.querySelectorAll('.dv-table tbody tr')].find(r => r.querySelector('.t')?.textContent === name)?.textContent.includes('Paused');
  const undone = [...document.querySelectorAll('.toast')].some(t => t.textContent.includes('Undone'));
  return { toast, pausedChip, hadUndo: !!u, after, undone };`);
check('Pause from the menu shows a toast with Undo', !!undo?.toast && undo.hadUndo && undo.pausedChip, undo);
check('Undo resumes the device', undo?.after === false && undo.undone, undo);
const esc = await run(`${H} document.querySelector('.dv-table tbody tr.clickable').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: 500, clientY: 300 })); await W(200);
  const was = !!document.querySelector('.ctx-menu'); key('Escape'); await W(200); return { was, gone: !document.querySelector('.ctx-menu') }`);
check('Escape closes the menu', esc?.was && esc.gone, esc);

// --- Map right-click
const map = await run(`${H} await nav('Network map'); await W(600);
  const node = document.querySelector('.map-svg circle.map-dev')?.closest('g'); if (!node) return { items: ['no device node'] };
  node.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: 700, clientY: 420 })); await W(250);
  const items = [...document.querySelectorAll('.ctx-menu button')].map(b => b.textContent);
  const m = document.querySelector('.ctx-menu'); if (m) btn(/Show in device list/, m)?.click(); await W(1300);
  return { items, crumb: document.querySelector('.crumbs b')?.textContent, drawer: !!document.querySelector('.drawer h3') };`);
check('Map: right-click menu and “Show in device list” opens the device', map?.items?.includes('Show in device list') && map.crumb === 'Devices' && map.drawer, map);
await run(`${H} key('Escape'); await W(200); return 1`);

// --- Changes whose eero address was updated in 1.3 (demo network only)
const writes = await run(`${H} await nav('Advanced network'); await W(900);
  const sw = () => document.querySelector('button[role=switch][aria-label="Thread"]');
  const before = sw()?.getAttribute('aria-checked');
  sw()?.click(); await W(400);
  btn(/^Turn off$/, document.querySelector('.modal'))?.click(); await W(1400);
  const off = sw()?.getAttribute('aria-checked');
  sw()?.click(); await W(1400);
  const on = sw()?.getAttribute('aria-checked');
  return { before, off, on };`);
check('Thread switch turns off and on again (eero’s /thread form)', writes?.before === 'true' && writes.off === 'false' && writes.on === 'true', writes);
const unblock = await run(`${H} await nav('Devices'); await W(500);
  [...document.querySelectorAll('.segmented button')].find(b => /^All/.test(b.textContent))?.click(); await W(400);
  const row = [...document.querySelectorAll('.dv-table tbody tr.clickable')].find(r => !r.textContent.includes('Blocked'));
  const name = row.querySelector('.t').textContent;
  row.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: 600, clientY: 400 })); await W(250);
  btn(/Block device/, document.querySelector('.ctx-menu')).click(); await W(400);
  btn(/^Block device$/, document.querySelector('.modal'))?.click(); await W(1500);
  const blocked = [...document.querySelectorAll('.dv-table tbody tr')].find(r => r.querySelector('.t')?.textContent === name)?.textContent.includes('Blocked');
  const r2 = [...document.querySelectorAll('.dv-table tbody tr.clickable')].find(r => r.querySelector('.t')?.textContent === name);
  r2.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: 600, clientY: 400 })); await W(250);
  btn(/^Unblock$/, document.querySelector('.ctx-menu')).click(); await W(1500);
  const after = [...document.querySelectorAll('.dv-table tbody tr')].find(r => r.querySelector('.t')?.textContent === name)?.textContent.includes('Blocked');
  return { blocked, after };`);
check('Block then unblock a device', unblock?.blocked === true && unblock.after === false, unblock);

// --- Undo on profile pause (Overview)
const prof = await run(`${H} await nav('Overview'); await W(500);
  const rows = () => [...document.querySelectorAll('.ov-list-row')];
  const row = rows().find(r => /Online/.test(r.textContent) && r.querySelector('[aria-label$="internet"]'));
  if (!row) return { found: false };
  const name = row.querySelector('b')?.textContent;
  row.querySelector('[aria-label$="internet"]').click(); await W(900);
  const find = () => rows().find(r => r.querySelector('b')?.textContent === name);
  const paused = /Paused/.test(find()?.textContent ?? '');
  const toast = [...document.querySelectorAll('.toast')].find(t => t.textContent.includes(name + ' paused'));
  btn(/^Undo$/, toast ?? document)?.click(); await W(1200);
  return { found: true, name, paused, undoToast: !!toast, back: /Online/.test(find()?.textContent ?? '') };`);
check('Overview: pausing a profile shows an Undo that turns it back on', prof?.found && prof.paused && prof.undoToast && prof.back, prof);

// --- Internet: automatic speed tests
const sp = await run(`${H} await nav('Internet'); await W(800);
  const card = [...document.querySelectorAll('.card')].find(c => c.textContent.includes('Automatic speed tests'));
  if (!card) return null;
  const sel = card.querySelector('select'); const set = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set; set.call(sel, '6'); sel.dispatchEvent(new Event('change', { bubbles: true })); await W(500);
  const prefs = (await window.meshdeck.app.getPrefs()).data;
  card.scrollIntoView({ block: 'center' });
  return { facts: [...card.querySelectorAll('.ov-fact')].map(f => f.textContent), schedule: prefs.speedSchedule, report: !!btn(/Report for your provider/, card) && !btn(/Report for your provider/, card).disabled };`);
check('Speed tests card shows 30-day stats', sp?.facts?.length === 4 && /Tests \(30 days\)\d+/.test(sp.facts[0]), sp?.facts);
check('Choosing “Every 6 hours” saves the schedule', sp?.schedule === 6, sp?.schedule);
check('Provider report button is enabled', sp?.report === true, sp);
await shot('5-speed-tests');
await run(`await window.meshdeck.app.setPrefs({ speedSchedule: 0 }); return 1`);

// --- Quiet hours UI
const qh = await run(`${H} await nav('Application'); await W(700);
  const row = [...document.querySelectorAll('.setting-row, .row-setting, [class*=setting]')].find(r => r.textContent.startsWith('Quiet hours'));
  const tog = row?.querySelector('button, input[type=checkbox], [role=switch]'); tog?.click(); await W(500);
  const inputs = [...document.querySelectorAll('.quiet-times input')];
  if (inputs[0]) { const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(inputs[0], '21:30'); inputs[0].dispatchEvent(new Event('input', { bubbles: true })); inputs[0].dispatchEvent(new Event('change', { bubbles: true })); await W(500); }
  document.querySelector('.quiet-times')?.scrollIntoView({ block: 'center' });
  const p = (await window.meshdeck.app.getPrefs()).data;
  const devCard = [...document.querySelectorAll('.card')].some(c => c.textContent.includes('Publishing updates'));
  return { inputs: inputs.length, quiet: p.quietHours, start: p.quietStart, devCard };`);
check('Quiet hours switch shows the time pickers and saves', qh?.inputs === 2 && qh.quiet === true && qh.start === '21:30', qh);
await shot('6-quiet-hours');

// --- Crash protection
const crash = await run(`${H} const orig = Date.prototype.toLocaleDateString; Date.prototype.toLocaleDateString = function () { throw new Error('Test crash for Zero+'); };
  await nav('Internet'); await W(500);
  Date.prototype.toLocaleDateString = orig;
  const card = document.querySelector('.crash-card'); const sidebar = !!document.querySelector('.sidebar .nav-item');
  const text = card?.textContent;
  btn(/Reload page/, card)?.click(); await W(900);
  return { shown: !!card, sidebar, text, recovered: !document.querySelector('.crash-card') && !!document.querySelector('.page h1, .page-title, .page header') };`);
check('A page crash shows the error card and keeps the sidebar', crash?.shown && crash.sidebar && /Test crash/.test(crash.text ?? ''), crash);
check('“Reload page” recovers the page', crash?.recovered === true, crash);
await wait(500);
const log = await run(`return (await window.meshdeck.app.errorLog()).data.map(e => e.where + ': ' + e.message)`);
check('The crash is written to errors.log', log?.some((l) => /page:Internet: Test crash/.test(l)), log);

// --- App-wide safety net: a crash outside a page (the notifications panel in the top bar)
const appCrash = await run(`${H} const orig = Date.prototype.toLocaleDateString;
  Date.prototype.toLocaleDateString = function () { throw new Error('Test crash in the top bar'); };
  document.querySelector('.topbar button[title^="Notifications"]')?.click(); await W(600);
  Date.prototype.toLocaleDateString = orig;
  const card = document.querySelector('.crash-card');
  return { title: card?.querySelector('h2')?.textContent, hasReload: !!btn(/Reload Zero\\+/, card ?? document) };`);
check('A crash outside a page shows “Zero+ ran into a problem” instead of a blank window', appCrash?.title === 'Zero+ ran into a problem' && appCrash.hasReload, appCrash);
await shot('7-app-crash-screen');
await run(`${H} btn(/Reload Zero\\+/)?.click(); return 1`); await wait(2500);
const back = await run(`${H} btn(/demo network/i)?.click(); await W(2500); return !!document.querySelector('.sidebar .nav-item')`);
check('“Reload Zero+” brings the app back', back === true, back);

// --- Side panels: never trapped under Windows' window buttons, and four ways out
const panel = await run(`${H}
  const open = async () => { document.querySelector('button[title^="Notifications"]').click(); await W(500); return document.querySelector('.drawer'); };
  const d = await open(); if (!d) return { opened: false };
  const ov = d.closest('.overlay'), x = d.querySelector('button[aria-label=Close]').getBoundingClientRect();
  const r = { opened: true, onBody: ov.parentElement === document.body, top: Math.round(d.getBoundingClientRect().top),
    xClearOfWindowButtons: x.top >= 44 || x.right < innerWidth - 150, noDrag: getComputedStyle(ov).getPropertyValue('-webkit-app-region') === 'no-drag' };
  d.querySelector('button[aria-label=Back]').click(); await W(300); r.back = !document.querySelector('.drawer');
  await open(); btn(/^Close$/, document.querySelector('.drawer')).click(); await W(300); r.closeButton = !document.querySelector('.drawer');
  await open(); document.querySelector('.drawer button[aria-label=Close]').click(); await W(300); r.x = !document.querySelector('.drawer');
  await open(); const o = document.querySelector('.overlay-drawer'); o.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, clientX: 200, clientY: 10 })); await W(300); r.outside = !document.querySelector('.drawer');
  await open(); key('Escape'); await W(300); r.escape = !document.querySelector('.drawer');
  return r;`);
check('Notifications panel sits below the title bar, on its own layer, never a drag area', panel?.opened && panel.onBody && panel.top >= 44 && panel.xClearOfWindowButtons && panel.noDrag, panel);
check('Notifications panel closes with Back, Close, X, a click outside and Esc', panel?.back && panel.closeButton && panel.x && panel.outside && panel.escape, panel);

// Keyboard: real Tab presses (sent through DevTools) stay inside the open panel; closing it
// hands focus back to the bell.
const tabKey = async (shift = false) => {
  const base = { key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9, nativeVirtualKeyCode: 9, modifiers: shift ? 8 : 0 };
  await send('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...base });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', ...base });
  await wait(40);
};
await run(`${H} document.querySelector('button[title^="Notifications"]').focus(); document.querySelector('button[title^="Notifications"]').click(); await W(500); return 1`);
const inside = [];
inside.push(await run(`return !!document.activeElement?.closest('.drawer')`));
for (let i = 0; i < 14; i++) { await tabKey(); inside.push(await run(`return !!document.activeElement?.closest('.drawer')`)); }
for (let i = 0; i < 6; i++) { await tabKey(true); inside.push(await run(`return !!document.activeElement?.closest('.drawer')`)); }
await run(`${H} key('Escape'); await W(300); return 1`);
const backToBell = await run(`return document.activeElement?.getAttribute('title')`);
check('Tab and Shift+Tab stay inside an open panel', inside.every(Boolean), inside);
check('Closing a panel puts focus back where it was', (backToBell ?? '').startsWith('Notifications'), backToBell);

// Notifications remembers its tab between openings.
const tabMemory = await run(`${H}
  const open = async () => { document.querySelector('button[title^="Notifications"]').click(); await W(500); };
  const current = () => document.querySelector('.drawer .segmented button[aria-pressed=true], .drawer .segmented .active, .drawer [aria-selected=true]')?.textContent?.trim();
  await open(); btn(/^Alert settings$/, document.querySelector('.drawer')).click(); await W(300); key('Escape'); await W(300);
  await open(); const remembered = current(); const hasToggles = !!document.querySelector('.drawer .setting-row, .drawer .toggle, .drawer [role=switch]');
  btn(/^From eero$/, document.querySelector('.drawer')).click(); await W(200); key('Escape'); await W(300);
  await open(); const back = current(); key('Escape'); await W(300);
  return { remembered, hasToggles, back };`);
check('Notifications reopens on the tab you last used', tabMemory?.remembered === 'Alert settings' && tabMemory.back === 'From eero', tabMemory);

// Report a problem warns that GitHub is public before anything is copied or opened.
const report = await run(`${H}
  await nav('Troubleshooting'); await W(400);
  btn(/Report a problem/).click(); await W(400);
  const m = document.querySelector('.modal');
  const r = { title: m?.querySelector('h3')?.textContent, warns: /email address, phone number/.test(m?.textContent ?? ''), focusInDialog: !!document.activeElement?.closest('.modal') };
  btn(/^Cancel$/, m).click(); await W(300);
  r.closed = !document.querySelector('.modal');
  return r;`);
check('Report a problem first warns that GitHub is public (and Cancel stops it)', report?.title === 'Bug reports on GitHub are public' && report.warns && report.focusInDialog && report.closed, report);

// --- Window memory
await send('Emulation.clearDeviceMetricsOverride');
// Electron lets the page move and resize its own window; the main process saves the result.
// The target size must fit the screen (GitHub's test machines have a 1024×768 screen, smaller than
// Zero+'s smallest window, so there the check can't be done and is skipped).
const scr = await run(`return { w: screen.availWidth, h: screen.availHeight }`);
const tw = Math.min(1300, scr.w - 160), th = Math.min(820, scr.h - 110);
if (tw < 1040 || th < 660) {
  results.push(`SKIP  Window size and position are saved  (screen ${scr.w}×${scr.h} is smaller than Zero+'s smallest window)`);
} else {
  await run(`window.resizeTo(${tw}, ${th}); window.moveTo(140, 90); return 1`);
  await wait(1500);
  const saved = DATA && existsSync(`${DATA}/window.json`) ? JSON.parse(readFileSync(`${DATA}/window.json`, 'utf8')) : null;
  // (Page-driven resizes include Windows' invisible border on Electron 45, so allow a few pixels.)
  check('Window size and position are saved', saved && Math.abs(saved.width - tw) <= 24 && Math.abs(saved.height - th) <= 24 && saved.x === 140 && saved.y === 90, saved);
}

check('No errors or warnings in the console (besides the deliberate test crash)', !errors.filter((e) => !/Test crash/.test(e) && !/The above error occurred/.test(e)).length, errors);
console.log(results.join('\n'));
const skipped = results.filter((r) => r.startsWith('SKIP')).length;
console.log(`\n${results.filter((r) => r.startsWith('PASS')).length}/${results.length - skipped} passed${skipped ? ` (${skipped} skipped)` : ''}`);
ws.close(); process.exit(results.some((r) => r.startsWith('FAIL')) ? 1 : 0);
