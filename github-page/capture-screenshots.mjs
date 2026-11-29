// Capture README screenshots from a demo-mode Zero+ (CDP on port 9334).
import { writeFileSync, mkdirSync } from 'node:fs';
const out = process.argv[2];
mkdirSync(out, { recursive: true });
const list = await (await fetch('http://127.0.0.1:9334/json')).json();
const ws = new WebSocket(list.find((p) => p.type === 'page').webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener('open', r, { once: true }));
let id = 0;
const pending = new Map();
ws.addEventListener('message', (e) => { const m = JSON.parse(e.data); if (pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } });
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const run = async (expression) => (await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })).result?.result?.value;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const W = 1440, H = 900;
await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1.25, mobile: false });
await wait(800);

const shot = async (name) => {
  await wait(700);
  const r = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
  writeFileSync(`${out}/${name}.png`, Buffer.from(r.result.data, 'base64'));
  console.log('saved', name);
};
const nav = (label) => run(`(async () => { [...document.querySelectorAll('.nav-item')].find(x => x.querySelector('span')?.textContent === ${JSON.stringify(label)})?.click(); await new Promise(r => setTimeout(r, 1500)); document.querySelector('.content')?.scrollTo(0, 0); return true; })()`);

// 1. Sign-in page (signed out)
await run(`new Promise(r => setTimeout(r, 1500))`);
await shot('signin');
// 2. Enter demo mode
await run(`(async () => { [...document.querySelectorAll('button')].find(b => /demo network/i.test(b.textContent))?.click(); await new Promise(r => setTimeout(r, 3500)); return true; })()`);

await nav('Overview'); await shot('overview');
await nav('Devices'); await shot('devices');
await run(`(async () => { document.querySelectorAll('.dv-table tbody tr.clickable')[0]?.click(); await new Promise(r => setTimeout(r, 800)); return true; })()`);
await shot('device-panel');
await run(`(async () => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); await new Promise(r => setTimeout(r, 400)); return true; })()`);
await nav('Network map'); await wait(1200); await shot('network-map');
await nav('Signal'); await shot('signal');
await nav('Activity'); await wait(800); await shot('activity');
await nav('Profiles'); await shot('profiles');
await nav('eeros'); await shot('eeros');
await nav('Advanced network');
await run(`(async () => { const r = [...document.querySelectorAll('.setting-row')].find(x => /SQM/.test(x.textContent)); r?.querySelector('.info-toggle')?.click(); await new Promise(res => setTimeout(res, 300)); r?.scrollIntoView({ block: 'center' }); return true; })()`);
await shot('advanced');
await nav('Troubleshooting');
await run(`(async () => { [...document.querySelectorAll('.ts-problem')].find(x => /slow/i.test(x.textContent))?.click(); await new Promise(r => setTimeout(r, 400)); return true; })()`);
await shot('troubleshooting');
await run(`(async () => { document.querySelector('.ts-guide')?.scrollIntoView({ block: 'start' }); return true; })()`);
await shot('troubleshooting-guide');
await nav('Wi‑Fi network'); await shot('wifi');
await nav('Overview');
ws.close();
