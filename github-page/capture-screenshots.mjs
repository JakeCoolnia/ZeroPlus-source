// Capture the README screenshots from a demo-network copy of Zero+ that this script starts itself
// (its own temp data folder, so it never touches your settings or sign-in).
// Usage: npm run build, then  node github-page/capture-screenshots.mjs [outDir]
//   outDir defaults to github-page/docs/screenshots
// Every PNG is then shrunk with oxipng, which is lossless: the pixels stay exactly the same.
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const out = path.resolve(process.argv[2] || path.join(here, 'docs', 'screenshots'));
mkdirSync(out, { recursive: true });
const PORT = 9334, W = 1440, H = 900, SCALE = 1.25;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const data = mkdtempSync(path.join(os.tmpdir(), 'zeroplus-shots-'));
const env = { ...process.env, ZEROPLUS_DATA_DIR: data };
delete env.VITE_DEV_SERVER_URL;
const app = spawn(createRequire(import.meta.url)('electron'), ['.', `--remote-debugging-port=${PORT}`], { cwd: root, env, stdio: 'ignore' });

const pages = async () => (await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()).filter((p) => p.type === 'page');
async function connect(target) {
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((r) => ws.addEventListener('open', r, { once: true }));
  let id = 0; const pending = new Map();
  ws.addEventListener('message', (e) => { const m = JSON.parse(e.data); if (pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } });
  const send = (method, params = {}) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
  const run = async (x) => { const r = await send('Runtime.evaluate', { expression: `(async () => { ${H_} ${x} })()`, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description); return r.result?.result?.value; };
  return { ws, send, run };
}
// Helpers available inside every page script.
const H_ = `const W = (ms) => new Promise(r => setTimeout(r, ms));
  const until = async (f, ms = 3000) => { const t = Date.now(); while (Date.now() - t < ms) { const v = f(); if (v) return v; await W(100); } return null; };
  const btn = (re, root = document) => [...root.querySelectorAll('button')].find(b => re.test(b.textContent));
  const key = (k, o = {}) => window.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, ...o }));
  const closeAll = async () => { for (let i = 0; i < 4 && document.querySelector('.drawer, .modal, .kbar, .ctx-menu'); i++) { (document.activeElement || document.body).dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); key('Escape'); await W(250); } };
  const pick = (sel, v) => { Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(sel, v); sel.dispatchEvent(new Event('change', { bubbles: true })); };
  const nav = async (l) => { await closeAll(); [...document.querySelectorAll('.nav-item')].find(x => x.querySelector('span')?.textContent === l).click(); await W(1300); document.querySelector('.content')?.scrollTo(0, 0); };
  const card = (re) => [...document.querySelectorAll('.card')].find(c => re.test(c.querySelector('h2, h3')?.textContent ?? ''));
  const show = (el, block = 'start') => { el?.scrollIntoView({ block }); };`;

// Join same-sized PNG screenshots into a looping animated PNG (APNG): frame 1's image data stays as
// IDAT, later frames' data goes into fdAT chunks, each frame shown for `delayMs`.
function apng(pngs, delayMs) {
  const chunks = (buf) => { const list = []; for (let o = 8; o < buf.length;) { const len = buf.readUInt32BE(o); list.push({ type: buf.toString('latin1', o + 4, o + 8), data: buf.subarray(o + 8, o + 8 + len) }); o += 12 + len; } return list; };
  const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (b) => { let c = 0xffffffff; for (const x of b) c = crcTable[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type, data) => { const t = Buffer.from(type, 'latin1'); const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const c = Buffer.alloc(4); c.writeUInt32BE(crc(Buffer.concat([t, data]))); return Buffer.concat([len, t, data, c]); };
  const parsed = pngs.map(chunks);
  const ihdr = parsed[0].find((c) => c.type === 'IHDR').data;
  if (parsed.some((p) => !p.find((c) => c.type === 'IHDR').data.equals(ihdr))) throw new Error('frames differ in size or format');
  const w = ihdr.readUInt32BE(0), h = ihdr.readUInt32BE(4);
  let seq = 0;
  const fctl = () => { const d = Buffer.alloc(26); d.writeUInt32BE(seq++, 0); d.writeUInt32BE(w, 4); d.writeUInt32BE(h, 8); d.writeUInt16BE(delayMs, 20); d.writeUInt16BE(1000, 22); return chunk('fcTL', d); };
  const actl = Buffer.alloc(8); actl.writeUInt32BE(pngs.length, 0); actl.writeUInt32BE(0, 4); // 0 plays = loop forever
  const parts = [pngs[0].subarray(0, 8), chunk('IHDR', ihdr), chunk('acTL', actl)];
  parsed.forEach((p, i) => {
    parts.push(fctl());
    for (const c of p.filter((x) => x.type === 'IDAT')) {
      if (i === 0) parts.push(chunk('IDAT', c.data));
      else { const s = Buffer.alloc(4); s.writeUInt32BE(seq++); parts.push(chunk('fdAT', Buffer.concat([s, c.data]))); }
    }
  });
  parts.push(chunk('IEND', Buffer.alloc(0)));
  return Buffer.concat(parts);
}

// Lossless PNG compression (oxipng, as WebAssembly). Screenshots from Chromium come out about 40%
// bigger than they need to be. Returns the smaller of the two.
let oxipng;
async function shrink(png) {
  if (!oxipng) {
    const mod = await import('@jsquash/oxipng/optimise.js');
    await mod.init(readFileSync(createRequire(import.meta.url).resolve('@jsquash/oxipng/codec/pkg/squoosh_oxipng_bg.wasm')));
    oxipng = mod.default;
  }
  const small = Buffer.from(await oxipng(png, { level: 4, interlace: false, optimiseAlpha: false }));
  return small.length < png.length ? small : png;
}
// The tour joins frames by copying their IHDR and IDAT chunks only, so a frame can use its shrunk
// version only if oxipng kept the same format (size, bit depth, colour type) and added no palette.
const header = (png) => png.subarray(8, 33);
const shrinkFrames = async (frames) => {
  const small = [];
  for (const f of frames) small.push(await shrink(f));
  const palette = (png) => { const p = png.indexOf('PLTE', 8, 'latin1'); return p !== -1 && p < png.indexOf('IDAT', 8, 'latin1'); };
  const same = small.every((s, i) => header(s).equals(header(frames[i])) && !palette(s));
  return same ? small : frames;
};
const saved = [];

let target;
for (let i = 0; i < 60 && !target; i++) { try { target = (await pages()).find((p) => p.url.includes('index.html')); } catch { /* starting */ } if (!target) await wait(500); }
const main = await connect(target);
await main.send('Page.enable');
// A fixed clock (time still moves on from it), so dates in the screenshots look tidy.
await main.send('Page.addScriptToEvaluateOnNewDocument', { source: `(() => {
  const FIXED = Date.UTC(2026, 11, 3, 4, 30, 0); const start = performance.now(); const RealDate = Date;
  const now = () => FIXED + Math.round(performance.now() - start);
  class FixedDate extends RealDate { constructor(...a) { super(...(a.length ? a : [now()])); } static now() { return now(); } }
  globalThis.Date = FixedDate; })();` });
await main.send('Emulation.setTimezoneOverride', { timezoneId: 'Australia/Sydney' });
await main.send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: SCALE, mobile: false });
await main.run(`location.reload(); return 1`).catch(() => {});
await wait(3500);

const shot = async (name, c = main) => {
  await c.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: W - 2, y: H - 2 });
  await wait(900);
  const r = await c.send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(path.join(out, `${name}.png`), Buffer.from(r.result.data, 'base64'));
  saved.push(name);
  console.log('saved', name);
};

try {
  await shot('signin');
  await main.run(`btn(/demo network/i)?.click(); await W(3000); const g = document.querySelector('.wn-modal'); if (g) { btn(/Got it/, g)?.click(); await W(400); } return 1`);

  await main.run(`await nav('Overview'); return 1`); await shot('overview');
  await main.run(`show(card(/Last 7 days/), 'center'); return 1`); await shot('weekly');

  await main.run(`await nav('Devices'); return 1`); await shot('devices');
  // Right-click menu with the timed pauses.
  await main.run(`const row = [...document.querySelectorAll('.dv-table tbody tr.clickable')][2]; const r = row.getBoundingClientRect();
    row.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: r.left + 260, clientY: r.top + r.height / 2 })); await W(500); return 1`);
  await shot('timed-pause');
  await main.run(`await closeAll(); document.querySelectorAll('.dv-table tbody tr.clickable')[0].click(); await W(900); document.activeElement?.blur(); return 1`);
  await shot('device-panel');
  await main.run(`show([...document.querySelectorAll('.drawer h4, .drawer h3, .drawer .section-title')].find(h => /Last 7 days/.test(h.textContent))); document.activeElement?.blur(); await W(300); return 1`);
  await shot('device-timeline');

  await main.run(`await nav('Network map'); await W(1500); return 1`); await shot('network-map');
  await main.run(`await nav('Profiles'); return 1`); await shot('profiles');
  await main.run(`await nav('eeros'); return 1`); await shot('eeros');
  await main.run(`await nav('Signal'); return 1`); await shot('signal');
  await main.run(`await nav('Activity'); await W(800); return 1`); await shot('activity');
  await main.run(`await nav('Internet'); await W(800); show(card(/Automatic speed tests/)); return 1`); await shot('speed-tests');
  await main.run(`show(card(/Internet outages/)); return 1`); await shot('outage-log');

  await main.run(`await nav('Wi‑Fi network'); return 1`); await shot('wifi');
  await main.run(`await nav('Guest network'); const s = await until(() => document.querySelector('select[aria-label^="Turn the guest network o"]'));
    if (s) { pick(s, '2h'); await W(1500); } document.querySelectorAll('.toast button[aria-label="Dismiss"]').forEach(b => b.click()); await W(400); return 1`);
  await shot('guest-timer');
  await main.run(`await nav('Advanced network'); const r = [...document.querySelectorAll('.setting-row')].find(x => /SQM/.test(x.textContent));
    r?.querySelector('.info-toggle')?.click(); await W(300); r?.scrollIntoView({ block: 'center' }); return 1`);
  await shot('advanced');

  // An eeroOS update part-way through (the demo network acts it out).
  await main.run(`await nav('Updates & admins'); await until(() => btn(/^Install now$/), 4000);
    btn(/^Install now$/).click(); const m = await until(() => document.querySelector('.modal'), 2000); btn(/^Install now$/, m).click();
    await until(() => document.querySelector('.up-run'), 4000); await window.__zeroplusUpdate.advance(48500); await W(1500); document.querySelectorAll('.toast button[aria-label="Dismiss"]').forEach(b => b.click()); await W(400);
    document.querySelector('.content')?.scrollTo(0, 0); return 1`);
  await shot('update-progress');
  await main.run(`await window.__zeroplusUpdate.advance(120000); await W(1500); const c = document.querySelector('.up-run'); if (c) btn(/^Dismiss$/, c)?.click(); await W(800); return 1`);

  await main.run(`await nav('Troubleshooting'); [...document.querySelectorAll('.ts-problem')].find(x => /slow/i.test(x.textContent))?.click(); await W(500);
    show(document.querySelector('.ts-guide')); return 1`);
  await shot('troubleshooting-guide');

  await main.run(`await nav('Overview'); document.querySelector('.topbar button[title^="Notifications"]').click(); await W(600);
    const d = document.querySelector('.drawer'); btn(/^From Zero\\+/, d)?.click(); await W(800); document.activeElement?.blur(); return 1`);
  await shot('alert-history');

  await main.run(`await closeAll(); key('k', { ctrlKey: true }); await W(500); const i = document.querySelector('.kbar input');
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(i, 'pa'); i.dispatchEvent(new Event('input', { bubbles: true })); await W(600); return 1`);
  await shot('quick-search');

  await main.run(`await nav('Application'); btn(/What’s new/)?.click(); await W(900); document.activeElement?.blur(); return 1`);
  await shot('whats-new');

  await main.run(`await closeAll(); await nav('Application'); btn(/^Light$/)?.click(); await W(600); await nav('Overview'); return 1`);
  await shot('theme-light');
  await main.run(`await nav('Application'); btn(/^Dark$/)?.click(); await W(600); await nav('Overview'); return 1`);

  // A short looping tour (animated PNG, which GitHub plays like a GIF), at 1x to keep it small.
  await main.send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false });
  const frames = [];
  const frame = async (x) => {
    await main.run(`${x}; return 1`);
    await main.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: W - 2, y: H - 2 });
    await wait(900);
    frames.push(Buffer.from((await main.send('Page.captureScreenshot', { format: 'png' })).result.data, 'base64'));
  };
  await frame(`await nav('Overview')`);
  await frame(`await nav('Devices')`);
  await frame(`document.querySelectorAll('.dv-table tbody tr.clickable')[3].click(); await W(900); document.activeElement?.blur()`);
  await frame(`await nav('Network map'); await W(1500)`);
  await frame(`await nav('Profiles')`);
  await frame(`await nav('Signal')`);
  await frame(`await nav('Updates & admins'); await W(800)`);
  await frame(`await nav('Troubleshooting'); [...document.querySelectorAll('.ts-problem')].find(x => /slow/i.test(x.textContent))?.click(); await W(500); show(document.querySelector('.ts-guide'))`);
  await frame(`await nav('Overview'); key('k', { ctrlKey: true }); await W(500); const i = document.querySelector('.kbar input');
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(i, 'dns'); i.dispatchEvent(new Event('input', { bubbles: true })); await W(600)`);
  await main.run(`await closeAll(); return 1`);
  writeFileSync(path.join(out, 'tour.png'), apng(await shrinkFrames(frames), 2200));
  console.log('saved tour', frames.length, 'frames');
  await main.send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: SCALE, mobile: false });

  // The tray quick view: its own small window.
  await main.run(`await window.meshdeck.quick.open(true); return 1`);
  let qt = null;
  for (let i = 0; i < 30 && !qt; i++) { await wait(300); qt = (await pages()).find((p) => p.url.includes('#quick')); }
  if (qt) {
    const q = await connect(qt);
    await q.send('Emulation.setDeviceMetricsOverride', { width: 360, height: 660, deviceScaleFactor: 2, mobile: false });
    await q.run(`await until(() => document.querySelector('.quick-status'), 6000); await W(800); return 1`);
    await shot('quick-view', q);
    q.ws.close();
  } else console.log('quick view did not open');
} catch (e) {
  console.log('Capture failed:', e.message.slice(0, 300));
  await shot('failed').catch(() => {});
  process.exitCode = 1;
} finally {
  main.ws.close();
  app.kill();
  await wait(1500);
  rmSync(data, { recursive: true, force: true });
}

// Shrink the still screenshots now that the app is closed (oxipng takes a few seconds each).
let before = 0, after = 0;
for (const name of saved) {
  const file = path.join(out, `${name}.png`);
  const png = readFileSync(file), small = await shrink(png);
  if (small !== png) writeFileSync(file, small);
  before += png.length; after += small.length;
}
if (saved.length) console.log(`shrank ${saved.length} screenshots losslessly: ${(before / 1048576).toFixed(1)} MB -> ${(after / 1048576).toFixed(1)} MB`);
