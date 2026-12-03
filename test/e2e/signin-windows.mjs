// Opens the Amazon and eero-website sign-in windows on the sign-in page (:9334) and checks them:
// the real page loads, other sites are blocked, closing the window cancels quietly. Types nothing.
// Usage: node signin-windows.mjs <screenshotsDir>
import { writeFileSync, mkdirSync } from 'node:fs';
const OUT = process.argv[2];
mkdirSync(OUT, { recursive: true });
const targets = async () => (await (await fetch('http://127.0.0.1:9334/json')).json()).filter((p) => p.type === 'page');
async function cdp(target) {
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((r, j) => { ws.addEventListener('open', r, { once: true }); ws.addEventListener('error', j, { once: true }); });
  let id = 0; const pending = new Map();
  ws.addEventListener('message', (e) => { const m = JSON.parse(e.data); if (pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } });
  const send = (method, params = {}) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
  const run = async (x) => (await send('Runtime.evaluate', { expression: `(async () => { ${x} })()`, awaitPromise: true, returnByValue: true })).result?.result?.value;
  return { ws, send, run };
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const out = {};
const main = await cdp((await targets()).find((p) => p.url.includes('dist/index.html')));
await main.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1.25, mobile: false });
await wait(500);
const shot = async (c, name) => { const r = await c.send('Page.captureScreenshot', { format: 'png' }); writeFileSync(`${OUT}/${name}.png`, Buffer.from(r.result.data, 'base64')); };
out.loginPage = await main.run(`return { amazonButton: [...document.querySelectorAll('button')].some(b => /Sign in with Amazon/.test(b.textContent)), websiteLink: [...document.querySelectorAll('button')].some(b => /eero’s website/.test(b.textContent)) }`);
await shot(main, 'login-page');
// Mobile number: the country picker turns a local number into the international one eero needs.
out.phone = await main.run(`const W = (ms) => new Promise(r => setTimeout(r, ms));
  const set = (el, v) => { Object.getOwnPropertyDescriptor(el.constructor.prototype, 'value').set.call(el, v); el.dispatchEvent(new Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true })); };
  [...document.querySelectorAll('button')].find(b => b.textContent.trim() === 'Mobile number').click(); await W(300);
  const hint = () => document.querySelector('.login-phone')?.closest('.field')?.textContent ?? document.querySelector('.login-form')?.textContent;
  set(document.querySelector('.login-country'), 'AU'); set(document.querySelector('input[type=tel]'), '0412 345 678'); await W(150);
  const au = /eero will text \\+61 412 345 678/.test(hint());
  set(document.querySelector('.login-country'), 'US'); set(document.querySelector('input[type=tel]'), '(555) 123-4567'); await W(150);
  const us = /eero will text \\+1 555 123 4567/.test(hint());
  set(document.querySelector('.login-country'), 'other'); set(document.querySelector('input[type=tel]'), '0412 345 678'); await W(150);
  const otherNeedsPlus = !/eero will text/.test(hint());
  set(document.querySelector('input[type=tel]'), '+44 7700 900123'); await W(150);
  const otherIntl = /eero will text \\+447700900123/.test(hint());
  const countries = document.querySelectorAll('.login-country option').length;
  [...document.querySelectorAll('button')].find(b => b.textContent.trim() === 'Email').click(); await W(200);
  return { au, us, otherNeedsPlus, otherIntl, countries };`);
// A sign-in error offers "Report this problem", which warns that GitHub is public first.
out.report = await main.run(`const W = (ms) => new Promise(r => setTimeout(r, ms));
  const set = (el, v) => { Object.getOwnPropertyDescriptor(el.constructor.prototype, 'value').set.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); };
  set(document.querySelector('input[type=email]'), 'not-an-email'); await W(100);
  // (requestSubmit would stop at the browser's own email check; send the submit Zero+ handles.)
  document.querySelector('.login-form form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); await W(300);
  const link = [...document.querySelectorAll('.login-error button')].find(b => /Report this problem/.test(b.textContent));
  const copy = [...document.querySelectorAll('.login-error button')].some(b => /Copy sign-in details/.test(b.textContent));
  link?.click(); await W(400);
  const m = document.querySelector('.modal');
  const r = { link: !!link, copy, title: m?.querySelector('h3')?.textContent, warns: /email address, phone number/.test(m?.textContent ?? '') };
  [...(m?.querySelectorAll('button') ?? [])].find(b => b.textContent.trim() === 'Cancel')?.click(); await W(300);
  r.closed = !document.querySelector('.modal');
  set(document.querySelector('input[type=email]'), ''); await W(100);
  return r;`);

for (const [kind, label, host] of [['amazon', 'Sign in with Amazon', 'amazon.com'], ['website', 'eero’s website', 'eero.com']]) {
  await main.run(`[...document.querySelectorAll('button')].find(b => b.textContent.includes(${JSON.stringify(label)})).click(); return 1`);
  let win = null;
  for (let i = 0; i < 30 && !win; i++) { await wait(500); win = (await targets()).find((p) => p.url.includes(host)); }
  const r = { opened: !!win };
  if (win) {
    await wait(3000);
    win = (await targets()).find((p) => p.url.includes(host)) ?? win;
    r.url = win.url.split('?')[0];
    const c = await cdp(win);
    r.title = await c.run(`return document.title`);
    r.hasSignInForm = await c.run(`return !!document.querySelector('input[type=email], input[name=email], input[type=password], input[name=username], input[type=text]')`);
    r.userAgentHasElectron = await c.run(`return /Electron/.test(navigator.userAgent)`);
    await shot(c, `${kind}-window`);
    // Try to leave for another site: it must be blocked.
    await c.run(`location.href = 'https://example.com/'; return 1`); await wait(2500);
    const after = (await targets()).find((p) => p.id === win.id);
    r.blockedOtherSite = !!after && !after.url.includes('example.com');
    c.ws.close();
    r.busyWhileOpen = await main.run(`return [...document.querySelectorAll('button')].some(b => b.disabled && /Sign in with Amazon|Email me a code|eero’s website|Waiting/.test(b.textContent))`);
    // Close the sign-in window the way a user would: the page should treat it as cancelled.
    await main.run(`return 1`);
    const ver = await (await fetch('http://127.0.0.1:9334/json/version')).json();
    const bws = new WebSocket(ver.webSocketDebuggerUrl);
    await new Promise((res) => bws.addEventListener('open', res, { once: true }));
    bws.send(JSON.stringify({ id: 1, method: 'Target.closeTarget', params: { targetId: win.id } }));
    await wait(2000); bws.close();
    r.afterClose = await main.run(`return { error: document.querySelector('.login-outside .notice')?.textContent ?? null, buttonsBack: ![...document.querySelectorAll('.login-outside button')].some(b => b.disabled) }`);
  }
  out[kind] = r;
}
console.log(JSON.stringify(out, null, 1));
const p = out.phone ?? {};
const rp = out.report ?? {};
const reportOk = rp.link && rp.copy && rp.title === 'Bug reports on GitHub are public' && rp.warns && rp.closed;
// On GitHub's test machines (CI) a site may refuse data-centre traffic ("403 Forbidden"). That says
// nothing about Zero+, so there the sign-in form isn't required; everything else still is. On a
// real PC a refused page is a failure.
const refused = (r) => !!process.env.CI && /\b40[0-9]\b|Forbidden|Access Denied/i.test(r?.title ?? '');
const ok = out.loginPage?.amazonButton && out.loginPage?.websiteLink && p.au && p.us && p.otherNeedsPlus && p.otherIntl && p.countries > 20 && reportOk && ['amazon', 'website'].every((k) => {
  const r = out[k];
  if (refused(r)) console.log(`NOTE  ${k}: the site refused this test machine (${r.title}); sign-in form not checked`);
  return r?.opened && (r.hasSignInForm || refused(r)) && r.blockedOtherSite && !r.userAgentHasElectron && r.afterClose?.error === null && r.afterClose?.buttonsBack;
});
console.log(ok ? 'PASS  sign-in windows' : 'FAIL  sign-in windows');
main.ws.close(); process.exit(ok ? 0 : 1);
