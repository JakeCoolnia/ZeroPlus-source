// Accessibility: axe-core (WCAG 2.1 A and AA rules) on every page of the demo network, in the dark
// and light themes, plus the open device panel, the bell, quick search and the tray quick view.
// Usage: node accessibility.mjs [--report]   (--report lists every finding even when it passes)
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const PORT = 9334, REPORT = process.argv.includes('--report');
const axeSource = readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');
const list = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json();
// The main window, not the tray quick view (an earlier suite may have left one open).
const ws = new WebSocket(list.find((p) => p.type === 'page' && !p.url.includes('#quick')).webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener('open', r, { once: true }));
let id = 0; const pending = new Map();
ws.addEventListener('message', (e) => { const m = JSON.parse(e.data); if (pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } });
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const run = async (expression) => { const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description ?? r.result.exceptionDetails.text); return r.result?.result?.value; };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
await send('Runtime.enable');

const setPrefs = (p) => run(`window.meshdeck.app.setPrefs(${JSON.stringify(p)}).then(() => true)`);
const closeWhatsNew = () => run(`[...document.querySelectorAll('.wn-modal button')].find(b => /Got it|Close/.test(b.textContent))?.click(), true`);
const enterDemo = async ({ keepWhatsNew = false } = {}) => {
  await run(`location.reload(), true`); await wait(2500);
  await run(`(async () => { [...document.querySelectorAll('button')].find(b => /demo network/i.test(b.textContent))?.click(); await new Promise(r => setTimeout(r, 2500)); return true; })()`);
  if (!keepWhatsNew) await closeWhatsNew();
  await wait(800);
};
const inject = () => run(`window.axe ? true : (eval(${JSON.stringify(axeSource)}), true)`);
// Colour contrast is measured, not guessed: axe skips text it can't resolve (gradients, overlaps)
// and reports those as "incomplete", which we leave out.
const axeRun = (context = 'document') => run(`axe.run(${context}, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] }, resultTypes: ['violations'] })
  .then(r => r.violations.map(v => ({ id: v.id, impact: v.impact, help: v.help, nodes: v.nodes.map(n => ({ target: n.target.join(' '), summary: n.failureSummary.split('\\n').slice(1, 3).join(' ').slice(0, 220), html: n.html.slice(0, 160) })) })))`);

const findings = new Map(); // rule + target → { where: Set, ... }
const record = (where, violations) => {
  for (const v of violations) for (const n of v.nodes) {
    const key = `${v.id} ${n.target}`;
    if (!findings.has(key)) findings.set(key, { rule: v.id, impact: v.impact, help: v.help, target: n.target, summary: n.summary, html: n.html, where: new Set() });
    findings.get(key).where.add(where);
  }
};

for (const theme of ['dark', 'light']) {
  // The update pop-up (with any thank-you card), as someone updating from the last version sees it.
  await setPrefs({ theme, lastSeenVersion: '1.4.4' }); await enterDemo({ keepWhatsNew: true }); await inject();
  record(`${theme}/update pop-up`, await axeRun());
  await run(`[...document.querySelectorAll('.wn-modal button')].find(b => /Earlier versions/.test(b.textContent))?.click(), true`); await wait(500);
  record(`${theme}/update pop-up, every version`, await axeRun());
  await closeWhatsNew(); await wait(500);
  await setPrefs({ lastSeenVersion: '9.9.9' });
  const labels = await run(`[...document.querySelectorAll('.nav-item span:not(.nav-count)')].map((s) => s.textContent)`);
  for (const l of labels) {
    await run(`[...document.querySelectorAll('.nav-item')].find((x) => x.querySelector('span')?.textContent === ${JSON.stringify(l)}).click(), true`);
    await wait(900);
    record(`${theme}/${l}`, await axeRun());
  }
  // Overlays: the device panel, the bell and quick search.
  await run(`[...document.querySelectorAll('.nav-item')].find((x) => x.querySelector('span')?.textContent === 'Devices').click(), true`); await wait(900);
  await run(`document.querySelector('.dv-table tbody tr.clickable')?.click(), true`); await wait(600);
  record(`${theme}/device panel`, await axeRun());
  await run(`document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })), true`); await wait(400);
  await run(`document.querySelector('button[title^="Notifications"], [aria-label^="Notifications"]')?.click(), true`); await wait(600);
  record(`${theme}/bell`, await axeRun());
  await run(`document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })), true`); await wait(400);
  await run(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true })), true`); await wait(500);
  record(`${theme}/quick search`, await axeRun());
  await run(`document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })), true`); await wait(400);
}

// The smallest window Zero+ allows (1040 × 660): scroll areas appear that a big screen never shows.
await send('Emulation.setDeviceMetricsOverride', { width: 1040, height: 660, deviceScaleFactor: 1, mobile: false });
await wait(500);
{
  const labels = await run(`[...document.querySelectorAll('.nav-item span:not(.nav-count)')].map((s) => s.textContent)`);
  for (const l of labels) {
    await run(`[...document.querySelectorAll('.nav-item')].find((x) => x.querySelector('span')?.textContent === ${JSON.stringify(l)}).click(), true`);
    await wait(900);
    record(`small window/${l}`, await axeRun());
  }
}
await send('Emulation.clearDeviceMetricsOverride');

// The tray quick view (a separate window).
await run(`window.meshdeck.quick?.open?.(true).then(() => true) ?? true`); await wait(3000);
const qv = (await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()).find((p) => p.type === 'page' && /#quick/.test(p.url));
if (qv) {
  const qws = new WebSocket(qv.webSocketDebuggerUrl); await new Promise((r) => qws.addEventListener('open', r, { once: true }));
  let qid = 0; const qp = new Map();
  qws.addEventListener('message', (e) => { const m = JSON.parse(e.data); if (qp.has(m.id)) { qp.get(m.id)(m); qp.delete(m.id); } });
  const qrun = async (expression) => { const i = ++qid; const r = await new Promise((res) => { qp.set(i, res); qws.send(JSON.stringify({ id: i, method: 'Runtime.evaluate', params: { expression, awaitPromise: true, returnByValue: true } })); }); return r.result?.result?.value; };
  await qrun(`window.axe ? true : (eval(${JSON.stringify(axeSource)}), true)`);
  const v = await qrun(`axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] }, resultTypes: ['violations'] })
    .then(r => r.violations.map(v => ({ id: v.id, impact: v.impact, help: v.help, nodes: v.nodes.map(n => ({ target: n.target.join(' '), summary: n.failureSummary.split('\\n').slice(1, 3).join(' ').slice(0, 220), html: n.html.slice(0, 160) })) })))`);
  record('quick view', v ?? []);
  qws.close();
} else record('quick view', [{ id: 'not-opened', impact: 'serious', help: 'The quick view did not open', nodes: [{ target: '-', summary: '', html: '' }] }]);
await setPrefs({ theme: 'dark' });

const all = [...findings.values()];
const byRule = {};
for (const f of all) (byRule[f.rule] ??= { impact: f.impact, help: f.help, count: 0 }).count++;
if (REPORT || all.length) for (const f of all) console.log(`[${f.impact}] ${f.rule}  ${f.target}\n   ${f.summary}\n   ${f.html}\n   on: ${[...f.where].slice(0, 6).join(', ')}${f.where.size > 6 ? ` (+${f.where.size - 6})` : ''}`);
console.log(JSON.stringify({ problems: all.length, byRule }, null, 1));
ws.close();
process.exit(all.length ? 1 : 0);
