// End-to-end checks of 1.4.4's additions on the demo copy (:9334): eeroOS release notes (download
// size, earlier versions), this network's update history, the install estimate, and the update
// progress card, Overview banner and finish/didn't-finish messages, acted out by the demo network.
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

const U = `const card = () => document.querySelector('.up-run');
  const rows = () => [...document.querySelectorAll('.up-run-eero')].map(e => e.dataset.phase);
  const adv = async (ms) => { await window.__zeroplusUpdate.advance(ms); await W(1200); };`;

// ---------- 1. Release notes and update history ----------
const info = await main.run(`${H}
  await nav('Updates & admins');
  await until(() => document.querySelector('.up-hist-row') && document.querySelector('.up-notes li'), 5000);
  const notesCard = [...document.querySelectorAll('.card')].find(c => /Released /.test(c.textContent) && c.querySelector('.up-notes'));
  const r = {};
  r.notes = [...notesCard.querySelector('.up-notes').querySelectorAll('li')].map(l => l.textContent);
  r.size = notesCard.querySelector('.up-size')?.textContent;
  r.earlier = [...notesCard.querySelectorAll('.up-earlier summary')].map(s => s.textContent);
  const d = notesCard.querySelector('.up-earlier details'); d.querySelector('summary').click(); await W(200);
  r.earlierOpen = d.open; r.earlierLines = [...d.querySelectorAll('li')].map(l => l.textContent);
  const hist = [...document.querySelectorAll('.card')].find(c => /Update history/.test(c.textContent));
  r.histSub = hist.querySelector('.card-head')?.textContent;
  r.hist = [...hist.querySelectorAll('.up-hist-row')].map(x => x.textContent);
  return r;`);
check('What’s new: eero’s changes without the size and memory lines', info.notes.length === 3 && info.notes.every((l) => !/file size|Impact to memory/i.test(l)) && /Faster roaming/.test(info.notes[0]), info);
check('…the download size on its own line', /^ ?Download: up to 175 MB compressed \(600 MB installed\)/.test(info.size ?? ''), info);
check('…earlier versions listed (not the current one), each opening to its notes', info.earlier.length === 3 && /7\.6\.1/.test(info.earlier[0]) && !info.earlier.some((e) => /7\.7\.0/.test(e)) && info.earlierOpen && info.earlierLines.some((l) => /2\.4 GHz/.test(l)) && info.earlierLines.every((l) => !/file size/i.test(l)), info);
check('Update history: one row per update with date, how it was installed, time taken', info.hist.length === 5 && /eeroOS 7\.6\.1 from 7\.6\.0/.test(info.hist[0]) && /Automatic/.test(info.hist[0]) && info.hist.some((h) => /Installed by hand/.test(h)) && info.hist.every((h) => /\d+ min/.test(h) && /Done/.test(h)), info);
check('…and how long updates usually take here', /usually take about \d+ min/.test(info.histSub ?? ''), info);

// ---------- 2. Install, with one eero that doesn't come back on the new version ----------
const stuck = await main.run(`${H} ${U}
  await window.__zeroplusUpdate.setStuck(1);
  btn(/^Install now$/).click();
  const m = await until(() => document.querySelector('.modal'), 2000);
  const r = { confirm: m?.textContent };
  btn(/^Install now$/, m).click();
  await until(() => card(), 4000);
  r.title = card()?.querySelector('h2')?.textContent; r.start = rows(); r.sub = card()?.querySelector('.up-head p')?.textContent;
  r.pct0 = card()?.querySelector('.up-run-meta')?.textContent;
  await adv(50000);
  r.mid = rows(); r.pctMid = card()?.querySelector('.up-run-meta b')?.textContent;
  await nav('Overview');
  const bn = document.querySelector('.up-banner'); r.banner = bn?.textContent; r.bannerMeter = !!bn?.querySelector('.meter');
  await nav('Updates & admins');
  await adv(100000);
  await until(() => card()?.dataset.updateRun === 'partial', 4000);
  r.end = card()?.textContent; r.endRows = rows(); r.toast = toasts();
  r.goEeros = !!btn(/^Go to eeros$/, card());
  btn(/^Dismiss$/, card()).click(); await W(1500);
  r.afterDismiss = document.querySelector('.up-status h2')?.textContent;
  r.notice = document.querySelector('.up-status .notice')?.textContent;
  r.histTop = document.querySelector('.up-hist-row')?.textContent;
  return r;`);
check('Install now: the confirm gives this network’s usual time', /usually takes about \d+ min on your network \(past updates took \d+ to \d+ min\)/.test(stuck.confirm ?? ''), stuck);
check('Progress card: “Updating to eeroOS 7.7.0”, every eero downloading', stuck.title === 'Updating to eeroOS 7.7.0' && stuck.start.length === 3 && stuck.start.every((p) => p === 'installing') && /Started .* expected to take about/.test(stuck.sub ?? '') && /%/.test(stuck.pct0 ?? ''), stuck);
check('…eeros restarting part way through, the bar moving on', stuck.mid.includes('restarting') && parseInt(stuck.pctMid, 10) > 30, stuck);
check('Overview: a banner with the update’s progress', /Updating to eeroOS 7\.7\.0/.test(stuck.banner ?? '') && stuck.bannerMeter, stuck);
check('An eero that didn’t update: “didn’t finish”, naming it, with a way to the eeros page', /eeroOS update didn’t finish/.test(stuck.end ?? '') && /Office didn’t update to 7\.7\.0/.test(stuck.end ?? '') && stuck.endRows.join() === 'updated,stuck,updated' && stuck.goEeros && /didn’t finish/.test(stuck.toast), stuck);
check('…dismissed: the update is still offered, with eero’s “didn’t finish” notice and a history row', /7\.7\.0 is available/.test(stuck.afterDismiss ?? '') && /didn’t finish the last update/.test(stuck.notice ?? '') && /1 of 3 didn’t update/.test(stuck.histTop ?? ''), stuck);

// ---------- 3. Install again: every eero updates ----------
const done = await main.run(`${H} ${U}
  await window.__zeroplusUpdate.setStuck(null);
  btn(/^Install now$/).click();
  const m = await until(() => document.querySelector('.modal'), 2000);
  btn(/^Install now$/, m).click();
  await until(() => card(), 4000);
  await W(4500); // a few real polls: the last update's "didn’t finish" list mustn't end this one
  const early = card()?.dataset.updateRun;
  await adv(100000);
  await until(() => card()?.dataset.updateRun === 'done', 4000);
  const r = { early, end: card()?.textContent, rows: rows(), toast: toasts() };
  await nav('Overview');
  r.banner = document.querySelector('.up-banner')?.textContent;
  btn(/^Dismiss$/, document.querySelector('.up-banner')).click(); await W(800);
  r.bannerGone = !document.querySelector('.up-banner');
  await nav('Updates & admins');
  r.status = document.querySelector('.up-status h2')?.textContent;
  r.versions = [...document.querySelectorAll('.up-eero .up-ver')].map(v => v.textContent);
  return r;`);
check('Every eero updated: “eeroOS update finished”, all on 7.7.0, with the time it took', done.early === 'running' && /eeroOS update finished/.test(done.end ?? '') && /All 3 eeros are on 7\.7\.0\. It took \d+ min/.test(done.end ?? '') && done.rows.every((p) => p === 'updated') && /update finished/.test(done.toast), done);
check('…the Overview banner says so until dismissed', /eeroOS update finished/.test(done.banner ?? '') && done.bannerGone, done);
check('…and the Updates page is back to “up to date” on 7.7.0', done.status === 'Your eeros are up to date' && done.versions.length === 3 && done.versions.every((v) => v === '7.7.0'), done);

check('No errors on the page', !main.errors.length, main.errors);
console.log(results.join('\n'));
console.log(`\n${results.filter((r) => r.startsWith('PASS')).length}/${results.length} passed`);
main.ws.close();
process.exit(results.some((r) => r.startsWith('FAIL')) ? 1 : 0);
