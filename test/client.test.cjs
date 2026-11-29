'use strict';
/**
 * eero client tests: path checks, sharing recent answers, merging identical requests, polite
 * retries and clearing shared answers after a change. `fetch` is replaced with a fake.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { EeroClient } = require('../electron/eero-client.cjs');

function fakeFetch(handler) {
  const calls = [];
  global.fetch = async (url, init) => {
    calls.push({ url: String(url), method: init?.method });
    const r = await handler(String(url), init, calls.length);
    if (r instanceof Error) throw r;
    const { status = 200, json = { data: { ok: true } }, headers = {} } = r ?? {};
    return {
      status, ok: status >= 200 && status < 300,
      text: async () => JSON.stringify(json),
      headers: { get: (k) => headers[k.toLowerCase()] ?? null, getSetCookie: () => [] },
    };
  };
  return calls;
}
const client = () => new EeroClient({ getToken: () => 'tok', setToken() {}, userAgent: 'test' });

test('blocks unexpected paths and methods', async () => {
  const c = client();
  await assert.rejects(c.request('GET', '/../etc'), /unexpected path/);
  await assert.rejects(c.request('GET', 'https://evil.example/2.2/x'), /unexpected path/);
  await assert.rejects(c.request('TRACE', '/2.2/account'), /Unsupported method/);
});

test('identical requests at the same moment go out once', async () => {
  const calls = fakeFetch(async () => { await new Promise((r) => setTimeout(r, 30)); return { json: { data: [1, 2] } }; });
  const c = client();
  const [a, b] = await Promise.all([c.request('GET', '/2.2/networks/1/devices'), c.request('GET', '/2.2/networks/1/devices')]);
  assert.deepEqual(a, [1, 2]); assert.deepEqual(b, [1, 2]);
  assert.equal(calls.length, 1);
});

test('maxAge reuses a recent answer; a change clears it', async () => {
  const calls = fakeFetch(async () => ({ json: { data: { n: calls.length } } }));
  const c = client();
  await c.request('GET', '/2.2/networks/1');
  const again = await c.request('GET', '/2.2/networks/1', { maxAge: 55_000 });
  assert.equal(calls.length, 1, 'reused');
  assert.deepEqual(again, { n: 1 });
  await c.request('GET', '/2.2/networks/1');
  assert.equal(calls.length, 2, 'no maxAge → asks eero');
  await c.request('PUT', '/2.2/networks/1', { body: { upnp: true } });
  await c.request('GET', '/2.2/networks/1', { maxAge: 55_000 });
  assert.equal(calls.length, 4, 'after a change, nothing is reused');
});

test('retries politely after "too many requests" and brief outages', async () => {
  const calls = fakeFetch(async (_u, _i, n) => (n === 1 ? { status: 429, json: {}, headers: { 'retry-after': '0.05' } } : n === 2 ? { status: 503, json: {} } : { json: { data: 'ok' } }));
  const c = client();
  assert.equal(await c.request('GET', '/2.2/account'), 'ok');
  assert.equal(calls.length, 3);
});

test('a dropped connection is retried once for reads, never for changes', async () => {
  let calls = fakeFetch(async (_u, _i, n) => (n === 1 ? new TypeError('fetch failed') : { json: { data: 'ok' } }));
  assert.equal(await client().request('GET', '/2.2/account'), 'ok');
  assert.equal(calls.length, 2);
  calls = fakeFetch(async () => new TypeError('fetch failed'));
  await assert.rejects(client().request('POST', '/2.2/networks/1/reboot'), /Could not reach the eero cloud/);
  assert.equal(calls.length, 1);
});

test('an expired session signs out', async () => {
  let token = 'tok';
  fakeFetch(async () => ({ status: 401, json: { meta: { error: 'error.unknown' } } }));
  const c = new EeroClient({ getToken: () => token, setToken: (t) => { token = t; }, userAgent: 'test' });
  await assert.rejects(c.request('GET', '/2.2/account'), /session expired/);
  assert.equal(token, null);
});

test('a read that started before a change is never reused after it', async () => {
  let version = 1;
  const calls = fakeFetch(async (_u, init) => {
    if (init?.method === 'GET') { const v = version; await new Promise((r) => setTimeout(r, 40)); return { json: { data: { paused: v === 2 } } }; }
    version = 2; return { json: { data: {} } };
  });
  const c = client();
  const before = c.request('GET', '/2.2/networks/1/devices'); // slow read, started before the change
  await new Promise((r) => setTimeout(r, 5));
  await c.request('PUT', '/2.2/networks/1/devices/x', { body: { paused: true } });
  const after = await c.request('GET', '/2.2/networks/1/devices');
  assert.equal((await before).paused, false, 'the old read still answers its own caller');
  assert.equal(after.paused, true, 'the read after the change asks eero again');
  const shared = await c.request('GET', '/2.2/networks/1/devices', { maxAge: 55_000 });
  assert.equal(shared.paused, true, 'what gets reused is the post-change answer');
  assert.equal(calls.filter((x) => x.method === 'GET').length, 2);
});
