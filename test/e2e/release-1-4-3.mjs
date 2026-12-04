// End-to-end checks of 1.4.3's additions on the demo copy (:9334): the guest Wi-Fi timer (Guest
// network page, Overview tile, tray quick view), the alert history in the bell, bedtime presets on
// Profiles, and per-device daily data alerts.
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
    if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push(m.params.args.map((a) => a.value ?? a.description).join(' ').slice(0, 200));
  });
  const send = (method, params = {}) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
  const run = async (x) => { const r = await send('Runtime.evaluate', { expression: `(async () => { ${x} })()`, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description); return r.result?.result?.value; };
  await send('Runtime.enable');
  return { ws, run, errors };
}
const H = `const W = (ms) => new Promise(r => setTimeout(r, ms));
  const nav = async (l) => { [...document.querySelectorAll('.nav-item')].find(x => x.querySelector('span')?.textContent === l).click(); await W(900); };
  const pick = (sel, v) => { if (!sel) throw new Error('No picker for ' + v + ' on ' + (document.querySelector('.crumbs')?.textContent ?? '?') + ': ' + JSON.stringify({ sub: document.querySelector('.page-header p')?.textContent, selects: [...document.querySelectorAll('select')].map(x => x.getAttribute('aria-label')), modal: document.querySelector('.modal')?.textContent ?? null, toasts: [...document.querySelectorAll('.toast')].map(t => t.textContent) })); Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(sel, v); sel.dispatchEvent(new Event('change', { bubbles: true })); };
  const btn = (re, root = document) => [...root.querySelectorAll('button')].find(b => re.test(b.textContent));
  const key = (k, o = {}) => window.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, ...o }));
  const closeAll = async () => { for (let i = 0; i < 3 && document.querySelector('.drawer, .modal, .kbar'); i++) { key('Escape'); await W(250); } };
  const toasts = () => [...document.querySelectorAll('.toast')].map(t => t.textContent).join(' | ');
  const undo = (re) => btn(/^Undo$/, [...document.querySelectorAll('.toast')].find(t => re.test(t.textContent)) ?? document.createElement('div'))?.click();
  const sub = () => document.querySelector('.page-header p')?.textContent ?? '';
  const until = async (f, ms = 3000) => { for (let t = 0; t < ms && !f(); t += 100) await W(100); return f(); };
  const confirmIf = async (re) => { const m = await until(() => document.querySelector('.modal'), 1500); if (m) { btn(re, m)?.click(); await until(() => !document.querySelector('.modal')); await W(300); } };`;

const main = await connect((await pages()).find((p) => !p.url.includes('#quick')));
await main.run(`${H} const b = btn(/demo network/i); if (b) { b.click(); await W(2500); } const g = document.querySelector('.wn-modal'); if (g) { btn(/Got it/, g)?.click(); await W(300); } await closeAll(); return 1`);

// ---------- 1. Guest Wi-Fi timer on the Guest network page ----------
const guest = await main.run(`${H}
  await window.__zeroplusPause.fireDemoNow(); await W(800); // start with no timers left by earlier suites
  await nav('Guest network');
  const r = {};
  // Start from "off".
  const sw = document.querySelector('[aria-label="Guest network"]');
  if (sw.getAttribute('aria-checked') === 'true') { sw.click(); await confirmIf(/^Turn off$/); }
  const onFor = await until(() => document.querySelector('select[aria-label="Turn the guest network on for a while"]'));
  if (!onFor) return { stuck: true, sub: sub(), switch: document.querySelector('[aria-label="Guest network"]')?.outerHTML, selects: [...document.querySelectorAll('select')].map(x => x.getAttribute('aria-label')), modal: document.querySelector('.modal')?.textContent ?? null, crumbs: document.querySelector('.crumbs')?.textContent, toasts: toasts() };
  r.offSub = sub();
  r.choices = onFor ? [...onFor.options].map(o => o.textContent) : null;
  pick(onFor, '2h'); await W(1400);
  r.onSub = sub(); r.left = document.querySelector('.page .pause-left')?.textContent; r.toast = toasts();
  undo(/on for 2 hours/); await W(1500);
  r.undoneSub = sub(); r.undoneLeft = document.querySelector('.page .pause-left')?.textContent ?? null;
  // On for an hour, then skip ahead: Zero+ turns it off by itself.
  pick(await until(() => document.querySelector('select[aria-label="Turn the guest network on for a while"]')), '1h'); await W(1400);
  r.hourLeft = document.querySelector('.page .pause-left')?.textContent;
  await window.__zeroplusPause.fireDemoNow(); await W(1600);
  r.afterTimerSub = sub();
  // On by hand, then "Off after 4 hours", then "Keep it on".
  document.querySelector('[aria-label="Guest network"]').click(); await W(1400);
  const offAfter = document.querySelector('select[aria-label="Turn the guest network off after a while"]');
  r.offAfterFirst = offAfter?.options[0]?.textContent;
  pick(offAfter, '4h'); await W(1400);
  r.offAfterToast = toasts();
  r.keepBtn = !!btn(/^Keep it on$/);
  btn(/^Keep it on$/)?.click(); await W(1400);
  r.keptSub = sub(); r.keptLeft = document.querySelector('.page .pause-left')?.textContent ?? null;
  await closeAll();
  return r;`);
check('Guest page: off, it offers “On for…” 1, 2, 4, 8 hours or until 10 am', /Off, so guests/.test(guest.offSub) && JSON.stringify(guest.choices) === JSON.stringify(['On for…', '1 hour', '2 hours', '4 hours', '8 hours', 'Until 10 am']), guest);
check('…“2 hours” turns it on with a countdown and a toast', /is on/.test(guest.onSub) && /^Off (in|at) /.test(guest.left ?? '') && /Guest network is on for 2 hours/.test(guest.toast), guest);
check('…Undo turns it off again and ends the timer', /Off, so guests/.test(guest.undoneSub) && guest.undoneLeft === null, guest);
check('…when the time is up Zero+ turns it off by itself, shown without a refresh', /Off in (59|60) min|Off in 1 h/.test(guest.hourLeft ?? '') && /Off, so guests/.test(guest.afterTimerSub), guest);
check('…already on: “Off after…” sets just the timer, and “Keep it on” cancels it', guest.offAfterFirst === 'Off after…' && /turns off in 4 hours/.test(guest.offAfterToast) && guest.keepBtn && /is on/.test(guest.keptSub) && !/ off /.test(guest.keptSub) && guest.keptLeft === null, guest);

// ---------- 2. The Overview tile ----------
const tile = await main.run(`${H}
  await nav('Overview'); await W(500);
  const t = [...document.querySelectorAll('.ov-tile')].find(x => /Guest network/.test(x.textContent));
  const r = { picker: !!t.querySelector('.ov-guest-sub select') };
  pick(t.querySelector('.ov-guest-sub select'), '8h'); await W(1500);
  const t2 = [...document.querySelectorAll('.ov-tile')].find(x => /Guest network/.test(x.textContent));
  r.left = t2.querySelector('.pause-left')?.textContent; r.pickerHidden = !t2.querySelector('.ov-guest-sub select');
  // Switching it off by hand ends the timer.
  t2.querySelector('[aria-label="Guest network"]').click(); await confirmIf(/^Turn off$/); await W(900);
  const t3 = [...document.querySelectorAll('.ov-tile')].find(x => /Guest network/.test(x.textContent));
  r.offValue = t3.querySelector('.stat-value')?.textContent; r.offLeft = t3.querySelector('.pause-left')?.textContent ?? null;
  r.offPicker = t3.querySelector('.ov-guest-sub select')?.getAttribute('aria-label');
  // Back on (no timer) for the suites after this one.
  t3.querySelector('[aria-label="Guest network"]').click(); await W(1200);
  return r;`);
check('Overview tile: the guest timer picker sets a countdown on the tile', tile.picker && (tile.left ?? '').startsWith('Off at ') && tile.pickerHidden, tile);
check('…switching the guest network off by hand ends its timer', tile.offValue === 'Off' && tile.offLeft === null && tile.offPicker === 'Turn the guest network on for a while', tile);

// ---------- 3. Alert history in the bell ----------
const bell = await main.run(`${H}
  const bellBtn = () => document.querySelector('.topbar button[title^="Notifications"]');
  const r = { dotBefore: !!bellBtn()?.querySelector('.bell-dot'), titleBefore: bellBtn()?.title };
  bellBtn().click(); await W(500);
  const d = document.querySelector('.drawer');
  r.tabs = [...d.querySelectorAll('[role=tab]')].map(t => t.textContent);
  btn(/^From Zero\\+/, d).click(); await W(700);
  r.items = d.querySelectorAll('.zero-alert').length;
  r.fresh = d.querySelectorAll('.zero-alert.fresh').length;
  r.quiet = [...d.querySelectorAll('.zero-alert')].some(a => /During quiet hours/.test(a.textContent));
  r.firstTitle = d.querySelector('.zero-alert-title')?.textContent;
  await W(600);
  r.countAfter = d.querySelector('[role=tab] .seg-count')?.textContent ?? null;
  r.titleAfter = bellBtn()?.title;
  // Clicking an alert opens its page.
  [...d.querySelectorAll('.zero-alert')].find(a => /used over 25 GB/.test(a.textContent))?.click(); await W(900);
  r.page = document.querySelector('.crumbs b')?.textContent; r.drawerClosed = !document.querySelector('.drawer');
  // Reopens on the same tab; Clear history empties it.
  bellBtn().click(); await W(500);
  const d2 = document.querySelector('.drawer');
  r.reopenTab = d2.querySelector('[role=tab][aria-selected=true]')?.textContent;
  btn(/^Clear history$/, d2)?.click(); await W(900);
  r.empty = document.querySelector('.drawer .empty, .drawer [class*=empty]')?.textContent ?? '';
  // Leave the bell on eero's tab, as before.
  btn(/^From eero$/, document.querySelector('.drawer'))?.click(); await W(300);
  await closeAll();
  return r;`);
check('Bell: three tabs, From eero, From Zero+ (with a count) and Alert settings', bell.tabs?.[0] === 'From eero' && /^From Zero\+2$/.test(bell.tabs?.[1] ?? '') && bell.tabs?.[2] === 'Alert settings' && bell.dotBefore && /2 new from Zero\+/.test(bell.titleBefore ?? ''), bell);
check('…From Zero+ lists every alert, the new ones marked, quiet-hours ones labelled', bell.items === 7 && bell.fresh === 2 && bell.quiet && /is home/.test(bell.firstTitle ?? ''), bell);
check('…opening it marks them seen (the count goes)', bell.countAfter === null && bell.titleAfter === 'Notifications', bell);
check('…clicking an alert opens its page', bell.page === 'Devices' && bell.drawerClosed, bell);
check('…reopens on the same tab, and Clear history empties it', bell.reopenTab === 'From Zero+' && /No alerts yet/.test(bell.empty), bell);

// ---------- 4. Bedtime presets ----------
const bed = await main.run(`${H}
  await nav('Profiles'); await W(400);
  const card = [...document.querySelectorAll('.profile-card')].find(c => c.querySelector('.bedtime-quick'));
  const name = card.querySelector('h3').textContent;
  const r = { name, link: card.querySelector('.bedtime-quick').textContent };
  card.querySelector('.bedtime-quick').click(); await W(1500);
  const c2 = () => [...document.querySelectorAll('.profile-card')].find(c => c.querySelector('h3').textContent === name);
  r.after = c2().querySelector('.muted')?.textContent ?? ''; r.count = c2().querySelector('.btn-count')?.textContent; r.toast = toasts();
  undo(/bedtime added/i); await W(1600);
  r.undone = !!c2().querySelector('.bedtime-quick') && !c2().querySelector('.btn-count');
  // The Schedules window: three presets; one click adds one, and it then shows as added.
  btn(/^Schedules/, c2()).click(); await W(500);
  const m = document.querySelector('.modal');
  r.presets = [...m.querySelectorAll('.bedtime-preset b')].map(b => b.textContent);
  [...m.querySelectorAll('.bedtime-preset')].find(b => /Weekend nights/.test(b.textContent)).click(); await W(1500);
  const m2 = document.querySelector('.modal');
  r.weekend = [...m2.querySelectorAll('.bedtime-preset')].find(b => /Weekend nights/.test(b.textContent));
  r.weekendAdded = r.weekend?.disabled && /Already added/.test(r.weekend.textContent); delete r.weekend;
  r.listed = [...m2.querySelectorAll('.feed-item')].map(f => f.textContent).join(' | ');
  // Remove it again, so later runs start from the same place.
  [...m2.querySelectorAll('.feed-item')].find(f => /Weekend bedtime/.test(f.textContent))?.querySelector('button')?.click(); await W(1200);
  await closeAll();
  return r;`);
check('Profiles: a card without schedules offers a one-click school-night bedtime', /school-night bedtime \(Sun–Thu, 9 pm – 7 am\)/.test(bed.link ?? ''), bed);
check('…one click adds it (Sun–Thu 21:00–07:00) with a toast', /Bedtime 21:00–07:00/.test(bed.after) && bed.count === '1' && /school nights bedtime added/i.test(bed.toast), bed);
check('…and Undo removes it again', bed.undone, bed);
check('Schedules window: School nights, Weekend nights and Every night presets; one click adds one', JSON.stringify(bed.presets) === JSON.stringify(['School nights', 'Weekend nights', 'Every night']) && bed.weekendAdded && /Weekend bedtime/.test(bed.listed) && /Fri, Sat/.test(bed.listed) && /23:00 – 08:00/.test(bed.listed), bed);

// ---------- 5. Per-device daily data alert ----------
const data = await main.run(`${H}
  await nav('Devices');
  const row = [...document.querySelectorAll('.dv-table tbody tr.clickable')][0];
  row.click(); await W(700);
  const d = document.querySelector('.drawer'); const name = d.querySelector('.dv-hero h3')?.textContent;
  const sel = d.querySelector('select[aria-label="Daily data alert"]');
  const r = { name, options: [...sel.options].map(o => o.textContent), disabled: sel.disabled };
  pick(sel, '25'); await W(900);
  r.toast = toasts();
  r.saved = (await window.meshdeck.app.getPrefs()).data.dataAlerts;
  await closeAll();
  await nav('Application'); await W(400);
  const row2 = [...document.querySelectorAll('.setting-row')].find(x => /daily data limit/.test(x.textContent));
  r.settings = row2?.textContent; r.switchOn = row2?.querySelector('[role=switch]')?.getAttribute('aria-checked');
  // Off again.
  await nav('Devices');
  [...document.querySelectorAll('.dv-table tbody tr.clickable')].find(x => x.textContent.includes(name))?.click(); await W(700);
  pick(document.querySelector('.drawer select[aria-label="Daily data alert"]'), '0'); await W(900);
  r.removed = (await window.meshdeck.app.getPrefs()).data.dataAlerts.length;
  await closeAll();
  return r;`);
check('Device panel: a daily data alert from 1 to 250 GB (eero Plus network)', !data.disabled && data.options[0] === 'Off' && data.options.includes('Over 50 GB') && data.options.at(-1) === 'Over 250 GB', data);
check('…choosing 25 GB saves it with a toast', /uses more than 25 GB in a day/.test(data.toast) && data.saved?.length === 1 && data.saved[0].gb === 25 && data.saved[0].name === data.name, data);
check('Settings: the data alert switch lists the devices it’s set on', /Set on 1 device/.test(data.settings ?? '') && new RegExp(`${data.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} \\(25 GB\\)`).test(data.settings ?? '') && data.switchOn === 'true', data);
check('…and “Off” removes it', data.removed === 0, data);

// ---------- 6. Tray quick view: guest row ----------
await main.run(`await window.meshdeck.quick.open(true); return 1`);
let qt; for (let i = 0; i < 30 && !qt; i++) { await wait(300); qt = (await pages()).find((p) => p.url.includes('#quick')); }
const q = await connect(qt);
const qv = await q.run(`${H}
  for (let i = 0; i < 40 && !document.querySelector('.quick-section'); i++) await W(150);
  const sec = [...document.querySelectorAll('.quick-section')].find(s => /Guest Wi/.test(s.textContent));
  const r = { has: !!sec, status: sec?.querySelector('small')?.textContent, label: sec?.querySelector('select')?.getAttribute('aria-label') };
  pick(sec.querySelector('select'), '2h'); await W(1200);
  const sec2 = [...document.querySelectorAll('.quick-section')].find(s => /Guest Wi/.test(s.textContent));
  r.after = sec2.querySelector('small')?.textContent; r.pickerHidden = !sec2.querySelector('select');
  sec2.querySelector('[aria-label="Guest network"]').click(); await W(1200);
  const sec3 = [...document.querySelectorAll('.quick-section')].find(s => /Guest Wi/.test(s.textContent));
  r.off = sec3.querySelector('small')?.textContent; r.offLabel = sec3.querySelector('select')?.getAttribute('aria-label');
  return r;`);
check('Quick view: a Guest Wi‑Fi row, on with an “Off after…” timer', qv.has && qv.status === 'On' && qv.label === 'Turn the guest network off after a while' && /^Off (in|at) /.test(qv.after ?? '') && qv.pickerHidden, qv);
check('…switching it off ends the timer and offers “On for…”', qv.off === 'Off' && qv.offLabel === 'Turn the guest network on for a while', qv);
await main.run(`await window.meshdeck.quick.close(); return 1`);

check('No errors on the page', !main.errors.length && !q.errors.length, [...main.errors, ...q.errors]);
console.log(results.join('\n'));
console.log(`\n${results.filter((r) => r.startsWith('PASS')).length}/${results.length} passed`);
q.ws.close(); main.ws.close();
process.exit(results.some((r) => r.startsWith('FAIL')) ? 1 : 0);
