// End-to-end checks of 1.4.6's additions on the demo copy (:9334): the note icon in the device
// list, and the Scheduled restart card on the eeros page (in the demo it's only on screen: the
// real schedule in your settings is never touched). The background parts (alert buttons, the
// restart itself) are tested against the fake eero server in run-mock.mjs.
const PORT = 9334;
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


// --- A note icon in the device list (the demo's HP Printer has a note)
const notes = await main.run(`${H} await closeAll(); await nav('Devices');
  const sel = document.querySelector('.segmented'); [...(sel?.querySelectorAll('button') ?? [])].find(b => /^All/.test(b.textContent))?.click(); await W(500);
  const row = [...document.querySelectorAll('.dv-table tbody tr.clickable')].find(r => r.textContent.includes('HP Printer'));
  const icon = row?.querySelector('.dv-note-icon');
  return { found: !!row, label: icon?.getAttribute('aria-label'), title: icon?.getAttribute('title'), others: document.querySelectorAll('.dv-table .dv-note-icon').length };`);
check('Device list: a device with a note shows a note icon, read out by screen readers', notes.label === 'Note: In the study. Shared with the whole family.' && notes.title === 'In the study. Shared with the whole family.', notes);
check('…and only devices with a note have one', notes.others === 1, notes);
const added = await main.run(`${H}
  const row = [...document.querySelectorAll('.dv-table tbody tr.clickable')].find(r => r.textContent.includes('Kitchen Echo'));
  row.click(); await W(700);
  const ta = await until(() => document.querySelector('.drawer textarea[aria-label="Note about this device"]'), 3000);
  Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(ta, 'On the fridge'); ta.dispatchEvent(new Event('input', { bubbles: true }));
  ta.dispatchEvent(new Event('change', { bubbles: true })); ta.blur(); ta.dispatchEvent(new FocusEvent('focusout', { bubbles: true })); await W(800);
  await closeAll(); await W(400);
  const r2 = [...document.querySelectorAll('.dv-table tbody tr.clickable')].find(r => r.textContent.includes('Kitchen Echo'));
  return r2?.querySelector('.dv-note-icon')?.getAttribute('title') ?? null;`);
check('…adding a note in the device panel adds the icon straight away', added === 'On the fridge', added);

// --- Scheduled restart card (demo: on screen only)
const prefsBefore = await main.run(`return (await window.meshdeck.app.getPrefs()).data.restartDay`);
const sr = await main.run(`${H} await closeAll(); await nav('eeros');
  const card = () => [...document.querySelectorAll('.card')].find(x => x.querySelector('.card-title, h3, h2')?.textContent?.includes('Scheduled restart'));
  await until(() => card(), 4000);
  const daySel = () => card().querySelector('select[aria-label="Restart day"]');
  const timeSel = () => card().querySelector('select[aria-label="Restart time"]');
  const r = { off: { day: daySel()?.value, timeDisabled: timeSel()?.disabled, next: !!card().querySelector('.restart-next') } };
  pick(daySel(), '0'); await W(300);
  pick(timeSel(), '03:30'); await W(300);
  r.on = { next: card().querySelector('.restart-next')?.textContent, rules: card().querySelector('.restart-rules')?.textContent };
  btn(/^Skip next restart$/, card())?.click(); await W(300);
  r.skipped = card().querySelector('.restart-next')?.textContent;
  btn(/^Don’t skip it$/, card())?.click(); await W(300);
  r.unskipped = card().querySelector('.restart-next')?.textContent;
  pick(daySel(), 'daily'); await W(300);
  r.daily = card().querySelector('.restart-next')?.textContent;
  pick(daySel(), 'off'); await W(300);
  r.offAgain = !card().querySelector('.restart-next');
  return r;`);
const prefsAfter = await main.run(`return (await window.meshdeck.app.getPrefs()).data.restartDay`);
check('eeros page: Scheduled restart is off to start with, the time picker waits', sr.off.day === 'off' && sr.off.timeDisabled === true && !sr.off.next, sr.off);
check('…Every Sunday at 3:30 am shows the next restart', /^Next restart: Sunday.*3:30/.test(sr.on.next ?? ''), sr.on);
check('…says it can be skipped, what it leaves alone, and that the demo schedules nothing', /Five minutes before/.test(sr.on.rules ?? '') && /eeroOS update/.test(sr.on.rules ?? '') && /nothing is scheduled/.test(sr.on.rules ?? ''), sr.on);
check('…Skip next restart marks it skipped, and Don’t skip it undoes that', /Skipped/.test(sr.skipped ?? '') && !/Skipped/.test(sr.unskipped ?? ''), sr);
check('…Every day picks the next day at that time, and Off hides it', (sr.daily ?? '').startsWith('Next restart:') && sr.offAgain, sr);
check('…and the demo never changes your real schedule', prefsBefore === 'off' && prefsAfter === 'off', { prefsBefore, prefsAfter });

check('No errors on the page', !main.errors.length, main.errors);
console.log(results.join('\n'));
console.log(`\n${results.filter((r) => r.startsWith('PASS')).length}/${results.length} passed`);
main.ws.close();
process.exit(results.some((r) => r.startsWith('FAIL')) ? 1 : 0);
