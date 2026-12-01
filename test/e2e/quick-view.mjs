// End-to-end checks of the tray quick view on a demo copy (:9334). Run through `npm run test:e2e`.
// Opens the pop-up the way the tray icon does (in demo mode, which only test copies allow), then
// checks what it shows and that pausing, the speed test, Esc and "Open Zero+" work.
const PORT = 9334;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const pages = async () => (await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()).filter((p) => p.type === 'page');
async function connect(target) {
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((r, j) => { ws.addEventListener('open', r, { once: true }); ws.addEventListener('error', j, { once: true }); });
  let id = 0; const pending = new Map(); const errors = [];
  ws.addEventListener('message', (e) => {
    const m = JSON.parse(e.data);
    if (pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); return; }
    if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description?.slice(0, 200));
    if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push(m.params.args.map((a) => a.value ?? a.description).join(' ').slice(0, 200));
  });
  const send = (method, params = {}) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
  const run = async (x) => { const r = await send('Runtime.evaluate', { expression: `(async () => { ${x} })()`, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description); return r.result?.result?.value; };
  await send('Runtime.enable');
  return { ws, run, errors };
}

const results = [];
const check = (label, cond, info) => results.push(`${cond ? 'PASS' : 'FAIL'}  ${label}${!cond && info !== undefined ? `  → ${JSON.stringify(info)}` : ''}`);

const main = await connect((await pages()).find((p) => p.url.includes('index.html') && !p.url.includes('#quick')));
await main.run(`await window.meshdeck.quick.open(true); return 1`);
let qt = null;
for (let i = 0; i < 30 && !qt; i++) { await wait(300); qt = (await pages()).find((p) => p.url.includes('#quick')); }
check('The quick view opens in its own small window', !!qt, (await pages()).map((p) => p.url.split('/').pop()));
if (!qt) { console.log(results.join('\n')); process.exit(1); }
const q = await connect(qt);
await q.run(`for (let i = 0; i < 40 && !document.querySelector('.quick-status'); i++) await new Promise(r => setTimeout(r, 150)); return 1`);

const view = await q.run(`return {
  w: innerWidth, h: innerHeight, title: document.title,
  status: document.querySelector('.quick-status b')?.textContent,
  tiles: [...document.querySelectorAll('.quick-tile')].map(t => t.innerText.replace(/\\s+/g, ' ').trim()),
  newToday: [...document.querySelectorAll('.quick-section')].some(s => /new today/i.test(s.textContent)),
  profiles: [...document.querySelectorAll('.quick-section .quick-row')].filter(r => r.querySelector('.toggle, [role=switch], button[aria-label$="internet"]')).length,
  speed: document.querySelector('.quick-speed')?.innerText.replace(/\\s+/g, ' '),
  openButton: [...document.querySelectorAll('button')].some(b => /Open Zero\\+/.test(b.textContent)),
  speedOneLine: (() => { const n = document.querySelector('.quick-speed-nums'); return !!n && n.getBoundingClientRect().height < 30; })(),
  scrollsSideways: document.documentElement.scrollWidth > innerWidth,
}`);
check('It is a 360-pixel-wide pop-up', view.w === 360 && view.h >= 500 && !view.scrollsSideways, view);
check('It shows the internet status', view.status === 'Internet is online', view);
check('It shows eeros online and devices online', view.tiles.length === 2 && /3\/3 eeros online/.test(view.tiles[0]) && /\d+ devices online/.test(view.tiles[1]), view.tiles);
check('It lists new devices and the profiles with pause switches', view.newToday && view.profiles >= 3, view);
check('It shows the last speed test on one line and an Open Zero+ button', /Mbps/.test(view.speed ?? '') && /Run test/.test(view.speed ?? '') && view.speedOneLine && view.openButton, view);

// Pause and resume a profile from the pop-up.
const pause = await q.run(`const W = (ms) => new Promise(r => setTimeout(r, ms));
  const row = [...document.querySelectorAll('.quick-section .quick-row')].find(r => r.querySelector('small')?.textContent === 'Online');
  const name = row.querySelector('.quick-row-name').textContent;
  row.querySelector('button[aria-label$="internet"], .toggle, [role=switch]').click(); await W(600);
  const find = () => [...document.querySelectorAll('.quick-row')].find(r => r.querySelector('.quick-row-name')?.textContent === name);
  const paused = find().querySelector('small').textContent;
  find().querySelector('button[aria-label$="internet"], .toggle, [role=switch]').click(); await W(600);
  return { name, paused, back: find().querySelector('small').textContent };`);
check('A profile can be paused and resumed from the pop-up', pause.paused === 'Paused' && pause.back === 'Online', pause);

// Speed test.
const speed = await q.run(`const W = (ms) => new Promise(r => setTimeout(r, ms));
  const btn = [...document.querySelectorAll('.quick-speed button')][0]; btn.click(); await W(150);
  const during = btn.textContent;
  for (let i = 0; i < 60 && /Testing/.test(btn.textContent); i++) await W(200);
  return { during, after: btn.textContent, error: document.querySelector('.quick-error')?.textContent ?? null };`);
check('The speed test runs from the pop-up', /Testing/.test(speed.during) && /Run test/.test(speed.after) && !speed.error, speed);

// Esc hides it; opening again reuses the same window.
await q.run(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); return 1`); await wait(500);
const hidden = await q.run(`return document.visibilityState`);
check('Esc hides the pop-up', hidden === 'hidden', hidden);
await main.run(`await window.meshdeck.quick.open(true); return 1`); await wait(800);
const again = await q.run(`return document.visibilityState`);
const count = (await pages()).filter((p) => p.url.includes('#quick')).length;
check('Opening it again shows the same window (no duplicates)', again === 'visible' && count === 1, { again, count });

// "Open Zero+" brings up the main window and hides the pop-up.
await q.run(`[...document.querySelectorAll('button')].find(b => /Open Zero\\+/.test(b.textContent)).click(); return 1`); await wait(800);
const afterOpen = { quick: await q.run(`return document.visibilityState`), main: await main.run(`return document.visibilityState`) };
check('“Open Zero+” shows the main window and hides the pop-up', afterOpen.quick === 'hidden' && afterOpen.main === 'visible', afterOpen);

check('No errors in the quick view', !q.errors.length, q.errors);
console.log(results.join('\n'));
console.log(`\n${results.filter((r) => r.startsWith('PASS')).length}/${results.length} passed`);
q.ws.close(); main.ws.close();
process.exit(results.some((r) => r.startsWith('FAIL')) ? 1 : 0);
