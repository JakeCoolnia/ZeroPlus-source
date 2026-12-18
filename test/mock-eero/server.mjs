// A fake eero cloud for tests: Zero+'s REAL connection code (electron/eero-client.cjs, the
// background monitor, timed pauses…) talks to this instead of api-user.e2ro.com.
//
// It serves demo mode's network (src/lib/demo.ts, loaded by stripping its TypeScript types), adds
// eero's sign-in flow and session checks, and can misbehave on request:
//   POST /__mock/fault   { mode: 'down'|'slow'|'429'|'503'|'expired'|'garbled'|'none', count?: n, ms?: n }
//   POST /__mock/scale   { devices: 500 }          grow the network
//   POST /__mock/eero    { index: 1, online: false } take an eero offline / back
//   POST /__mock/restart { durationMs?: n, stuck?: index|null } how a network restart plays out
//   GET  /__mock/log     every request seen (method, path, status)
//   POST /__mock/reset   fresh network, no faults, empty log
//
// Usage: node test/mock-eero/server.mjs [port]   (prints "listening <port>")
// Or import { startMockEero } from './server.mjs' in a test.
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { stripTypeScriptTypes } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const src = path.resolve(here, '..', '..', 'src', 'lib');
export const CODE = '123456';
const LOGIN = 'tester@example.com';

/** Load demo.ts (and the errors.ts it needs) as plain JavaScript modules. */
async function loadDemo(latencyMs) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zeroplus-mock-'));
  const strip = (f) => stripTypeScriptTypes(fs.readFileSync(path.join(src, f), 'utf8'));
  fs.writeFileSync(path.join(dir, 'errors.mjs'), strip('errors.ts'));
  let demo = strip('demo.ts').replace(/from '\.\/errors'/g, "from './errors.mjs'");
  demo = demo.replace(/await sleep\(180 \+ Math\.random\(\) \* 220\);/, `await sleep(${Number(latencyMs) || 0});`);
  fs.writeFileSync(path.join(dir, 'demo.mjs'), demo);
  const mod = await import(pathToFileURL(path.join(dir, 'demo.mjs')).href);
  return { mod, dir };
}

export async function startMockEero({ port = 0, latencyMs = 20 } = {}) {
  const { mod: demo, dir } = await loadDemo(latencyMs);
  let pending = new Set(); // sign-in tokens waiting for a code
  let sessions = new Set();
  let fault = { mode: 'none', count: 0, ms: 0 };
  const log = [];
  let n = 0;

  const send = (res, status, body, headers = {}) => {
    const text = typeof body === 'string' ? body : JSON.stringify(body);
    res.writeHead(status, { 'Content-Type': 'application/json', ...headers });
    res.end(text);
    return status;
  };
  const ok = (res, data, headers) => send(res, 200, { meta: { code: 200, server_time: new Date().toISOString() }, data }, headers);
  const err = (res, status, code) => send(res, status, { meta: { code: status, error: code } });
  const cookieToken = (req) => /(?:^|;\s*)s=([^;]+)/.exec(req.headers.cookie || '')?.[1];
  const readBody = (req) => new Promise((resolve) => {
    let b = ''; req.on('data', (c) => { b += c; }); req.on('end', () => {
      if (!b) return resolve({});
      // eero reads form fields "true"/"false" as booleans, so the fake one does too.
      if ((req.headers['content-type'] || '').includes('application/x-www-form-urlencoded')) return resolve(Object.fromEntries([...new URLSearchParams(b)].map(([k, v]) => [k, v === 'true' ? true : v === 'false' ? false : v])));
      try { resolve(JSON.parse(b)); } catch { resolve({}); }
    });
  });
  const newToken = (p) => `${p}${Date.now().toString(36)}${(++n).toString(36)}`;

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x');
    const p = url.pathname + url.search;
    const body = await readBody(req);
    const entry = { at: Date.now(), method: req.method, path: url.pathname, status: 0, ...(req.method !== 'GET' && !url.pathname.startsWith('/__mock/') ? { body } : {}) };

    // ---- test controls ----
    if (url.pathname.startsWith('/__mock/')) {
      const what = url.pathname.slice(8);
      if (what === 'fault') { fault = { mode: body.mode || 'none', count: Number(body.count) || Infinity, ms: Number(body.ms) || 0 }; return send(res, 200, { fault }); }
      if (what === 'scale') { demo.demoScale(Number(body.devices) || 500); return send(res, 200, { ok: true }); }
      if (what === 'eero') {
        demo.demoMutate((s) => { const e = s.eeros[Number(body.index) || 0]; if (e) { e.status = body.online === false ? 'red' : 'green'; e.connected = body.online !== false; } });
        return send(res, 200, { ok: true });
      }
      if (what === 'clock') { demo.advanceDemoClock(Number(body.advanceMs) || 0); return send(res, 200, { now: demo.demoClock() }); }
      if (what === 'update') { demo.demoUpdateOptions({ ...('stuck' in body ? { stuck: body.stuck === null || body.stuck === '' ? null : Number(body.stuck) } : {}), ...(body.durationMs ? { durationMs: Number(body.durationMs) } : {}), ...(body.pastSecs ? { pastSecs: Number(body.pastSecs) } : {}) }); return send(res, 200, { ok: true }); }
      if (what === 'restart') { demo.demoRestartOptions({ ...('stuck' in body ? { stuck: body.stuck === null || body.stuck === '' ? null : Number(body.stuck) } : {}), ...(body.durationMs ? { durationMs: Number(body.durationMs) } : {}) }); return send(res, 200, { ok: true }); }
      if (what === 'log') return send(res, 200, log);
      if (what === 'state') return send(res, 200, { sessions: sessions.size, pending: pending.size, fault });
      if (what === 'reset') { demo.resetDemo(); fault = { mode: 'none', count: 0, ms: 0 }; log.length = 0; pending = new Set(); sessions = new Set(); return send(res, 200, { ok: true }); }
      return send(res, 404, { error: 'unknown control' });
    }

    // eero's release notes live on a public asset host: no sign-in needed.
    if (req.method === 'GET' && url.pathname === '/__assets/eeroos-release-notes.json') return send(res, 200, demo.demoManifest());

    log.push(entry);
    if (log.length > 5000) log.splice(0, 1000);

    // ---- injected faults (sign-in requests are left alone so tests can still sign in) ----
    const signin = url.pathname.startsWith('/2.2/login');
    if (fault.mode !== 'none' && fault.count > 0 && !signin) {
      fault.count--;
      const mode = fault.mode;
      if (fault.count <= 0) fault = { mode: 'none', count: 0, ms: 0 };
      if (mode === 'down') { entry.status = -1; req.socket.destroy(); return; }
      if (mode === 'slow') await new Promise((r) => setTimeout(r, fault.ms || 3000));
      if (mode === '429') { entry.status = 429; return send(res, 429, { meta: { code: 429, error: 'error.throttled' } }, { 'Retry-After': '1' }); }
      if (mode === '503') { entry.status = 503; return send(res, 503, { meta: { code: 503 } }); }
      if (mode === 'garbled') { entry.status = 200; return send(res, 200, '{"meta":{"code":200},"data":[{"oops"'); }
      if (mode === 'expired') { const t = cookieToken(req); if (t) sessions.delete(t); entry.status = 401; return err(res, 401, 'error.session.refresh'); }
    }

    // ---- sign-in, like eero's ----
    if (req.method === 'POST' && url.pathname === '/2.2/login') {
      if (String(body.login || '').toLowerCase() !== LOGIN) { entry.status = 404; return err(res, 404, 'error.user.not_found'); }
      const t = newToken('pending-'); pending.add(t);
      entry.status = 200; return ok(res, { user_token: t });
    }
    if (req.method === 'POST' && url.pathname === '/2.2/login/resend') {
      const t = cookieToken(req);
      entry.status = pending.has(t) ? 200 : 401;
      return pending.has(t) ? ok(res, {}) : err(res, 401, 'error.session.invalid');
    }
    if (req.method === 'POST' && url.pathname === '/2.2/login/verify') {
      const t = cookieToken(req);
      if (!pending.has(t)) { entry.status = 401; return err(res, 401, 'error.session.invalid'); }
      if (String(body.code) !== CODE) { entry.status = 401; return err(res, 401, 'error.code.invalid'); }
      pending.delete(t);
      const s = newToken('session-'); sessions.add(s);
      entry.status = 200; return ok(res, {}, { 'Set-Cookie': `s=${s}; Path=/; HttpOnly` });
    }
    if (req.method === 'POST' && url.pathname === '/2.2/login/refresh') {
      const t = cookieToken(req);
      const s = newToken('session-'); sessions.add(s); sessions.delete(t);
      entry.status = 200; return ok(res, { user_token: s });
    }
    if (req.method === 'POST' && url.pathname === '/2.2/logout') {
      sessions.delete(cookieToken(req)); entry.status = 200; return ok(res, {});
    }

    // ---- everything else needs a signed-in session ----
    if (!sessions.has(cookieToken(req))) { entry.status = 401; return err(res, 401, 'error.session.invalid'); }
    try {
      const data = await demo.demoRequest(req.method, p, req.method === 'GET' ? undefined : body);
      entry.status = 200;
      return ok(res, data);
    } catch (e) {
      entry.status = e?.status || 500;
      return err(res, entry.status, e?.code || `mock.${entry.status}`);
    }
  });
  await new Promise((r) => server.listen(port, '127.0.0.1', r));
  const actual = server.address().port;
  demo.setDemoManifestUrl(`http://127.0.0.1:${actual}/__assets/eeroos-release-notes.json`);
  return {
    url: `http://127.0.0.1:${actual}`,
    port: actual,
    log,
    close: () => new Promise((r) => { server.closeAllConnections?.(); server.close(() => { fs.rmSync(dir, { recursive: true, force: true }); r(); }); }),
  };
}

// Run on its own.
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const m = await startMockEero({ port: Number(process.argv[2]) || 0 });
  console.log(`listening ${m.port}`);
}
