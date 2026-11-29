// Every page in every theme (errors, broken text), safety checks on the bridge, and a memory-leak run.
// Usage: node pages-and-themes.mjs <rounds> <dataDir>
const PORT = 9334, ROUNDS = Number(process.argv[2] || 6), DATA = process.argv[3];
import { readdirSync } from 'node:fs';
const list = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json();
const ws = new WebSocket(list.find((p) => p.type === 'page').webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener('open', r, { once: true }));
let id = 0; const pending = new Map(); const errors = [];
ws.addEventListener('message', (e) => {
  const m = JSON.parse(e.data);
  if (pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); return; }
  if (m.method === 'Runtime.exceptionThrown') errors.push('EXCEPTION ' + (m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text));
  if (m.method === 'Runtime.consoleAPICalled' && ['error', 'warning', 'assert'].includes(m.params.type)) errors.push(`console.${m.params.type} ` + m.params.args.map((a) => a.value ?? a.description).join(' '));
  if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') errors.push('LOG ' + m.params.entry.text);
});
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const run = async (expression) => { const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description); return r.result?.result?.value; };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
await send('Runtime.enable'); await send('Log.enable'); await send('HeapProfiler.enable');
const out = {};

const enterDemo = async () => {
  await run(`location.reload(), true`); await wait(2500);
  await run(`(async () => { [...document.querySelectorAll('button')].find(b => /demo network/i.test(b.textContent))?.click(); await new Promise(r => setTimeout(r, 2500)); document.querySelector('.wn-modal .btn-primary, .wn-modal button.primary')?.click(); [...document.querySelectorAll('.wn-modal button')].find(b => /Got it|Close/.test(b.textContent))?.click(); return true; })()`);
};
const visitAll = `(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const labels = [...document.querySelectorAll('.nav-item span:not(.nav-count)')].map((s) => s.textContent);
  const bad = [];
  for (const l of labels) {
    [...document.querySelectorAll('.nav-item')].find((x) => x.querySelector('span')?.textContent === l).click();
    await wait(800);
    const c = document.querySelector('.content');
    if (!c || c.innerText.trim().length < 20) bad.push(l + ': empty');
    // Plain text matching (this code is inside a template string, so regex escapes would be lost).
    const txt = c?.innerText || '';
    for (const w of ['Couldn’t load this', 'Something went wrong', 'undefined', 'NaN', '[object Object]', 'Invalid Date']) if (txt.includes(w)) bad.push(l + ': ' + w);
    if (l === 'Devices') { document.querySelector('.dv-table tbody tr.clickable')?.click(); await wait(300); window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); await wait(200); }
  }
  [...document.querySelectorAll('.nav-item')][0].click(); await wait(1000);
  return { pages: labels.length, bad };
})()`;
const setPrefs = (p) => run(`window.meshdeck.app.setPrefs(${JSON.stringify(p)}).then(() => true)`);

// 1) Every page in every theme
for (const theme of ['dark', 'light', 'oled']) {
  await setPrefs({ theme, lastSeenVersion: '1.3.0' }); await enterDemo();
  const before = errors.length;
  const r = await run(visitAll);
  out[`pages_${theme}`] = { pages: r.pages, problems: r.bad, newErrors: errors.slice(before) };
}

// 2) Custom accent: pick a colour and leave the page at once — it must still be saved.
await setPrefs({ theme: 'dark', accent: 'blue', accentCustom: '' }); await enterDemo();
await run(`(async () => { [...document.querySelectorAll('.nav-item')].find(x => x.querySelector('span')?.textContent === 'Application').click(); await new Promise(r => setTimeout(r, 800));
  const inp = document.querySelector('.accent-custom input[type=color], input[type=color]');
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(inp, '#ff5500'); inp.dispatchEvent(new Event('input', { bubbles: true }));
  [...document.querySelectorAll('.nav-item')][0].click(); await new Promise(r => setTimeout(r, 600)); return true; })()`);
const p2 = await run(`window.meshdeck.app.getPrefs().then(r => r.data)`);
out.customAccentSavedAfterQuickLeave = { accent: p2.accent, accentCustom: p2.accentCustom, cssAccent: await run(`getComputedStyle(document.documentElement).getPropertyValue('--accent').trim()`) };
await setPrefs({ accent: 'blue', accentCustom: '' });

// 3) IPC sanity
out.ipc = await run(`(async () => ({
  titleBar: (await window.meshdeck.app.setTitleBar('#090b10', '#aab2c5')).data,
  titleBarBadHex: (await window.meshdeck.app.setTitleBar('red', 'x')).data,
  outages: Array.isArray((await window.meshdeck.app.outages()).data),
  wakeBadMac: (await window.meshdeck.app.wake('nope')).error?.message,
  blockedPath: (await window.meshdeck.request('GET', '/../etc')).error?.message,
  openExternalHttp: (await window.meshdeck.app.openExternal('http://example.com')).error?.message,
  unknownPrefIgnored: !('evil' in (await window.meshdeck.app.setPrefs({ evil: 1 })).data),
}))()`);

// 4) Leak test
const measure = async () => {
  await send('HeapProfiler.collectGarbage'); await wait(400); await send('HeapProfiler.collectGarbage');
  const heap = (await send('Runtime.getHeapUsage')).result; const dom = (await send('Memory.getDOMCounters')).result;
  return { heapMB: +(heap.usedSize / 1048576).toFixed(2), nodes: dom.nodes, listeners: dom.jsEventListeners };
};
await enterDemo(); await run(visitAll);
const rows = [{ round: 'warm-up', ...(await measure()) }];
for (let i = 1; i <= ROUNDS; i++) { await run(visitAll); rows.push({ round: i, ...(await measure()) }); }
out.leak = rows;
if (DATA) out.leftoverTmpFiles = readdirSync(DATA).filter((f) => f.endsWith('.tmp'));
out.allErrors = errors;
console.log(JSON.stringify(out, null, 1));
// Fail on any error, or if page elements / listeners keep growing (a leak).
const grew = out.leak.at(-1).nodes > out.leak[1].nodes + 50 || out.leak.at(-1).listeners > out.leak[1].listeners + 10;
const pageErrors = ['dark', 'light', 'oled'].some((t) => out[`pages_${t}`].newErrors.length || out[`pages_${t}`].problems.length);
ws.close(); process.exit(out.allErrors.length || pageErrors || grew ? 1 : 0);
