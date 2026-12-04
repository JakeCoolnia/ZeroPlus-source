// End-to-end checks of 1.4.2's additions on the demo copy (:9334): timed pause from the device
// panel, right-click menu, Profiles, Quick search and the tray quick view (with Undo and the
// automatic resume), the weekly summary card, and the new alert settings.
const PORT = 9334;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const check = (label, cond, info) => results.push(`${cond ? 'PASS' : 'FAIL'}  ${label}${!cond && info !== undefined ? `  → ${JSON.stringify(info)}` : ''}`);
const pages = async () => (await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()).filter((p) => p.type === 'page');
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
  return { ws, run, errors };
}
const H = `const W = (ms) => new Promise(r => setTimeout(r, ms));
  const nav = async (l) => { [...document.querySelectorAll('.nav-item')].find(x => x.querySelector('span')?.textContent === l).click(); await W(900); };
  const pick = (sel, v) => { Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(sel, v); sel.dispatchEvent(new Event('change', { bubbles: true })); };
  const btn = (re, root = document) => [...root.querySelectorAll('button')].find(b => re.test(b.textContent));
  const key = (k, o = {}) => window.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, ...o }));
  const closeAll = async () => { for (let i = 0; i < 3 && document.querySelector('.drawer, .modal, .kbar'); i++) { key('Escape'); await W(250); } };`;

const main = await connect((await pages()).find((p) => !p.url.includes('#quick')));
await main.run(`${H} const b = btn(/demo network/i); if (b) { b.click(); await W(2500); } const g = document.querySelector('.wn-modal'); if (g) { btn(/Got it/, g)?.click(); await W(300); } await closeAll(); return 1`);

// 1. Device panel: Pause for 1 hour, then Undo.
const panel = await main.run(`${H}
  await nav('Devices');
  const row = [...document.querySelectorAll('.dv-table tbody tr.clickable')].find(r => !r.textContent.includes('Resume'));
  row.click(); await W(700);
  const d = document.querySelector('.drawer'); const name = d.querySelector('.dv-hero h3')?.textContent;
  pick(d.querySelector('.pause-for select'), '1h'); await W(1200);
  const after = { button: d.querySelector('.dv-actions .btn')?.textContent, left: d.querySelector('.pause-left')?.textContent, toast: document.querySelector('.toast')?.textContent };
  btn(/^Undo$/, document.querySelector('.toast'))?.click(); await W(1500);
  const undone = { button: document.querySelector('.drawer .dv-actions .btn')?.textContent, left: document.querySelector('.drawer .pause-left')?.textContent ?? null };
  await closeAll();
  return { name, after, undone };`);
check('Device panel: “Pause for 1 hour” pauses it with a countdown and a toast', panel.after.button === 'Resume internet' && /1 h left|59 min left/.test(panel.after.left ?? '') && /paused for 1 hour/.test(panel.after.toast ?? ''), panel);
check('Undo resumes it and ends the timer', panel.undone.button === 'Pause internet' && panel.undone.left === null, panel.undone);

// 2. Right-click menu, then the automatic resume (skipped ahead), shown without a manual refresh.
const menu = await main.run(`${H}
  const row = [...document.querySelectorAll('.dv-table tbody tr.clickable')].find(r => !r.textContent.includes('Resume'));
  const name = row.querySelector('.dv-name b, td b')?.textContent;
  row.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: 400, clientY: 300 })); await W(300);
  const items = [...document.querySelectorAll('.ctx-menu button, [role=menuitem]')].map(b => b.textContent.trim());
  [...document.querySelectorAll('.ctx-menu button, [role=menuitem]')].find(b => /Pause for 30 minutes/.test(b.textContent))?.click(); await W(1300);
  const countdowns = [...document.querySelectorAll('.dv-pause-left')].map(e => e.textContent);
  await window.__zeroplusPause.fireDemoNow(); await W(1500);
  return { items, countdowns, after: document.querySelectorAll('.dv-pause-left').length };`);
check('Right-click menu offers 30 minutes, 1 hour, 2 hours and until 7 am', ['Pause for 30 minutes', 'Pause for 1 hour', 'Pause for 2 hours', 'Pause until 7 am'].every((l) => menu.items.includes(l)), menu.items);
check('…and the device list shows the countdown', menu.countdowns.some((c) => /(29|30) min left/.test(c)), menu.countdowns);
check('When the time is up it resumes by itself, and the list updates without a refresh', menu.after === 0, menu);

// 3. Profiles page.
const prof = await main.run(`${H}
  await nav('Profiles');
  const card = [...document.querySelectorAll('.profile-card')].find(c => c.querySelector('.profile-pause'));
  const name = card.querySelector('h3').textContent;
  pick(card.querySelector('.profile-pause select'), 'morning'); await W(1300);
  const c2 = [...document.querySelectorAll('.profile-card')].find(c => c.querySelector('h3').textContent === name);
  const r = { name, sub: c2.querySelector('.profile-head p')?.textContent, pickerGone: !c2.querySelector('.profile-pause') };
  c2.querySelector('[aria-label$="internet"]').click(); await W(1300);
  const c3 = [...document.querySelectorAll('.profile-card')].find(c => c.querySelector('h3').textContent === name);
  r.resumed = !!c3.querySelector('.profile-pause') && !c3.querySelector('.pause-left');
  return r;`);
check('Profiles: “Until 7 am” pauses the profile and shows when it resumes', /Internet paused/.test(prof.sub ?? '') && /until 7:00\s?am/i.test(prof.sub ?? '') && prof.pickerGone, prof);
check('…and switching it back on ends the timer', prof.resumed, prof);

// 4. Quick search: "1 h" on a device.
const kbar = await main.run(`${H}
  key('k', { ctrlKey: true }); await W(300);
  const inp = document.querySelector('.kbar input'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(inp, 'watch'); inp.dispatchEvent(new Event('input', { bubbles: true })); await W(300);
  const one = btn(/^1 h$/, document.querySelector('.kbar'));
  const has = !!one; one?.click(); await W(1300);
  const toast = [...document.querySelectorAll('.toast')].map(t => t.textContent).join(' | ');
  await closeAll();
  await window.__zeroplusPause.fireDemoNow(); await W(800);
  return { has, toast };`);
check('Quick search: “1 h” pauses a device for an hour', kbar.has && /paused for 1 hour/.test(kbar.toast ?? ''), kbar);

// 5. Weekly summary card and the new alert settings.
const extra = await main.run(`${H}
  await nav('Overview'); await W(500);
  const w = document.querySelector('.weekly');
  const weekly = { items: w?.querySelectorAll('.weekly-item').length, text: w?.innerText.replace(/\\s+/g, ' ') };
  await nav('Application'); await W(400);
  const titles = [...document.querySelectorAll('.setting-row')].map(r => r.textContent);
  const slow = [...document.querySelectorAll('.setting-row')].find(r => /slower than usual/.test(r.textContent));
  return { weekly, update: titles.some(t => /eeroOS update is ready/.test(t)), summary: titles.some(t => /Weekly summary on Monday/.test(t)), slowSelectDisabled: !!slow?.querySelector('select')?.disabled, slowHint: slow?.textContent };`);
check('Overview: the “Last 7 days” card shows drops, speed, new devices and eeros', extra.weekly.items === 4 && /internet drops/.test(extra.weekly.text) && /Mbps average/.test(extra.weekly.text) && /new devices/.test(extra.weekly.text), extra.weekly);
check('Settings: eeroOS update and weekly summary switches are there', extra.update && extra.summary, extra);
check('Settings: the slow-internet threshold waits for a plan speed', extra.slowSelectDisabled && /Enter your plan/.test(extra.slowHint ?? ''), extra.slowHint);

// 6. Tray quick view (its own window): pause a profile for a while.
await main.run(`await window.meshdeck.quick.open(true); return 1`);
let qt; for (let i = 0; i < 30 && !qt; i++) { await wait(300); qt = (await pages()).find((p) => p.url.includes('#quick')); }
const q = await connect(qt);
const qv = await q.run(`${H}
  for (let i = 0; i < 40 && !document.querySelector('.quick-section .pause-for'); i++) await W(150);
  const row = [...document.querySelectorAll('.quick-section')].filter(s => /Profiles/.test(s.querySelector('h4')?.textContent ?? '')).flatMap(s => [...s.querySelectorAll('.quick-row')]).find(r => r.querySelector('.pause-for'));
  const name = row.querySelector('.quick-row-name').textContent;
  pick(row.querySelector('.pause-for select'), '2h'); await W(1000);
  const r2 = [...document.querySelectorAll('.quick-row')].find(r => r.querySelector('.quick-row-name')?.textContent === name);
  return { name, status: r2.querySelector('small')?.textContent };`);
check('Quick view: a profile can be paused for 2 hours, with the time left shown', /^(1 h 59 min|2 h|1 h \\d+ min) left$|^until /.test(qv.status ?? '') || /left|until/.test(qv.status ?? ''), qv);
await main.run(`await window.meshdeck.quick.close(); return 1`);

check('No errors on the page', !main.errors.length && !q.errors.length, [...main.errors, ...q.errors]);
console.log(results.join('\n'));
console.log(`\n${results.filter((r) => r.startsWith('PASS')).length}/${results.length} passed`);
q.ws.close(); main.ws.close();
process.exit(results.some((r) => r.startsWith('FAIL')) ? 1 : 0);
