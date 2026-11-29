// Leak check: opens and closes quick search, right-click menus and the device panel 15 times per
// round, then compares memory, page elements and event listeners between rounds.
const list = await (await fetch('http://127.0.0.1:9334/json')).json();
const ws = new WebSocket(list.find((p) => p.type === 'page').webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener('open', r, { once: true }));
let id = 0; const pending = new Map();
ws.addEventListener('message', (e) => { const m = JSON.parse(e.data); if (pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } });
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = (x) => send('Runtime.evaluate', { expression: `(async () => { ${x} })()`, awaitPromise: true, returnByValue: true });
const measure = async () => { await send('HeapProfiler.collectGarbage'); await new Promise((r) => setTimeout(r, 300)); await send('HeapProfiler.collectGarbage'); const d = (await send('Memory.getDOMCounters')).result; const h = (await send('Runtime.getHeapUsage')).result; return { heapMB: +(h.usedSize / 1048576).toFixed(2), nodes: d.nodes, listeners: d.jsEventListeners }; };
await send('HeapProfiler.enable');
const loop = `const W = (ms) => new Promise(r => setTimeout(r, ms));
  [...document.querySelectorAll('.nav-item')].find(x => x.querySelector('span')?.textContent === 'Devices').click(); await W(800);
  for (let i = 0; i < 15; i++) {
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true })); await W(120);
    const inp = document.querySelector('.kbar input'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(inp, i % 2 ? 'a' : 'dns'); inp.dispatchEvent(new Event('input', { bubbles: true })); await W(80);
    inp.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await W(80);
    document.querySelector('.dv-table tbody tr.clickable').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: 500, clientY: 300 })); await W(80);
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); await W(80);
    document.querySelector('.dv-table tbody tr.clickable').click(); await W(150);
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); await W(100);
  }
  [...document.querySelectorAll('.nav-item')][0].click(); await W(800); return 1;`;
await ev(loop); const rows = [{ round: 'warm-up', ...(await measure()) }];
for (let r = 1; r <= 4; r++) { await ev(loop); rows.push({ round: r, ...(await measure()) }); }
console.table(rows);
const grew = rows.at(-1).nodes > rows[1].nodes + 50 || rows.at(-1).listeners > rows[1].listeners + 10;
if (grew) console.log('Page elements or listeners kept growing: possible leak.');
ws.close(); process.exit(grew ? 1 : 0);
