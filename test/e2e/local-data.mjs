// Zero+'s own history on this PC: backup import (merges, no duplicates), the history setting
// (prunes old entries), "clear data recorded on this PC", and opening straight on a page from an
// alert (#page). Runs against the test copy (:9334). Usage: node local-data.mjs
const ev = async (expr) => {
  const list = await (await fetch('http://127.0.0.1:9334/json')).json();
  const ws = new WebSocket(list.find((p) => p.type === 'page' && p.url.includes('index.html')).webSocketDebuggerUrl);
  await new Promise((r) => ws.addEventListener('open', r, { once: true }));
  ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression: `(async () => { ${expr} })()`, awaitPromise: true, returnByValue: true } }));
  const m = await new Promise((r) => ws.addEventListener('message', (e) => { const x = JSON.parse(e.data); if (x.id === 1) r(x); }));
  ws.close();
  return m.result?.result?.value;
};
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const check = (label, cond, info) => results.push(`${cond ? 'PASS' : 'FAIL'}  ${label}${cond ? '' : `  → ${JSON.stringify(info)}`}`);
const old = new Date(Date.now() - 200 * 86400e3).toISOString(), recent = new Date(Date.now() - 3 * 86400e3).toISOString();
const imp = await ev(`return (await window.meshdeck.app.importLocal({ notes: { 'aa:bb:cc:dd:ee:ff': 'Imported note' }, outages: [{ start: '${old}', end: '${old}', detectedBy: 'local' }, { start: '${recent}', end: '${recent}', detectedBy: 'eero' }], speedLog: [{ at: '${recent}', down: 900, up: 40 }] })).data`);
check('Backup import adds notes, outages and speed results', imp?.notes === 1 && imp.outages === 2 && imp.speeds === 1, imp);
const again = await ev(`return (await window.meshdeck.app.importLocal({ notes: { 'aa:bb:cc:dd:ee:ff': 'Other' }, outages: [{ start: '${recent}', end: '${recent}', detectedBy: 'eero' }] })).data`);
check('Importing again adds no duplicates and keeps existing notes', again?.notes === 0 && again.outages === 0, again);
await ev(`await window.meshdeck.app.setPrefs({ historyDays: 30 }); return 1`); await wait(300);
const pruned = await ev(`return (await window.meshdeck.app.outages()).data.length`);
check('“Keep history for 30 days” drops the 200-day-old outage', pruned === 1, pruned);
await ev(`await window.meshdeck.app.clearLocalData(); return 1`);
const cleared = await ev(`return { outages: (await window.meshdeck.app.outages()).data.length, notes: Object.keys((await window.meshdeck.app.notes()).data).length, speed: (await window.meshdeck.app.speedLog()).data.length }`);
check('“Clear data recorded on this PC” empties the logs and notes', cleared?.outages === 0 && cleared.notes === 0 && cleared.speed === 0, cleared);
await ev(`await window.meshdeck.app.setPrefs({ historyDays: 90 }); return 1`);
await ev(`location.hash = 'signal'; location.reload(); return 1`); await wait(2500);
await ev(`[...document.querySelectorAll('button')].find(b => /demo network/i.test(b.textContent))?.click(); await new Promise(r => setTimeout(r, 2500)); return 1`);
const opened = await ev(`return { crumb: document.querySelector('.crumbs b')?.textContent, hashCleared: location.hash === '' }`);
check('Opening from an alert lands on the right page (#signal)', opened?.crumb === 'Signal' && opened.hashCleared, opened);
const local = await ev(`return (await window.meshdeck.app.localCheck()).data`);
check('This PC’s own connection check answers', typeof local?.connected === 'boolean' && typeof local.internet === 'boolean', local && { connected: local.connected, internet: local.internet });
console.log(results.join('\n'));
process.exit(results.some((r) => r.startsWith('FAIL')) ? 1 : 0);
