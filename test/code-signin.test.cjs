'use strict';
/**
 * Email / mobile code sign-in: the requests must match the community desktop client whose
 * code sign-in is known to work (form body, honest app name, pending token only as the "s"
 * cookie), and eero's errors must come back in plain English with a reference code.
 * `fetch` is replaced with a fake that records every request.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { EeroClient } = require('../electron/eero-client.cjs');

const UA = 'ZeroPlus/9.9.9 (Windows; unofficial)';

function fakeFetch(handler) {
  const calls = [];
  global.fetch = async (url, init) => {
    const call = { path: String(url).replace('https://api-user.e2ro.com', ''), method: init?.method, headers: { ...init?.headers }, body: init?.body };
    calls.push(call);
    const { status = 200, json = { meta: { code: status }, data: {} }, cookies = [] } = (await handler(call, calls.length)) ?? {};
    return {
      status, ok: status >= 200 && status < 300,
      text: async () => JSON.stringify(json),
      headers: { get: () => null, getSetCookie: () => cookies },
    };
  };
  return calls;
}

function client() {
  const saved = { token: null };
  const c = new EeroClient({ getToken: () => saved.token, setToken: (t) => { saved.token = t; }, userAgent: 'ZeroPlus/9.9.9 (win32)', signInUserAgent: UA });
  return { c, saved };
}

test('asking for a code sends a form body, the honest app name and no token', async () => {
  const calls = fakeFetch(() => ({ json: { data: { user_token: 'pending123' } } }));
  const { c } = client();
  assert.deepEqual(await c.login('me@example.com'), { sent: true, to: 'me@example.com' });
  const [r] = calls;
  assert.equal(r.method, 'POST');
  assert.equal(r.path, '/2.2/login');
  assert.equal(r.body, 'login=me%40example.com');
  assert.equal(r.headers['Content-Type'], 'application/x-www-form-urlencoded');
  assert.equal(r.headers['User-Agent'], UA);
  assert.equal(r.headers.Accept, 'application/json');
  assert.equal(r.headers.Cookie, undefined);
  assert.equal(r.headers['X-User-Token'], undefined);
  assert.equal(r.headers['X-Accept-Language'], undefined);
});

test('mobile numbers must be in international format', async () => {
  const calls = fakeFetch(() => ({ json: { data: { user_token: 'p' } } }));
  const { c } = client();
  await assert.rejects(c.login('0412345678'), /country code/);
  await assert.rejects(c.login('+0412'), /country code/);
  assert.equal(calls.length, 0, 'nothing sent for a bad number');
  await c.login('+61412345678');
  assert.equal(calls[0].body, 'login=%2B61412345678');
});

test('verify sends the code with the pending token only as the s cookie, then saves the session', async () => {
  const calls = fakeFetch((r) => (r.path === '/2.2/login' ? { json: { data: { user_token: 'pending123' } } } : { json: { data: {} }, cookies: ['s=session456; Path=/; Secure; HttpOnly'] }));
  const { c, saved } = client();
  await c.login('me@example.com');
  assert.deepEqual(await c.verify('123 456'), { signedIn: true });
  const v = calls[1];
  assert.equal(v.path, '/2.2/login/verify');
  assert.equal(v.body, 'code=123456');
  assert.equal(v.headers.Cookie, 's=pending123');
  assert.equal(v.headers['X-User-Token'], undefined);
  assert.equal(v.headers['User-Agent'], UA);
  assert.equal(saved.token, 'session456');
});

test('codes of 4 to 10 digits are accepted; others are not sent', async () => {
  const calls = fakeFetch((r) => (r.path === '/2.2/login' ? { json: { data: { user_token: 'p' } } } : { status: 401, json: { meta: { code: 401, error: 'error.code.invalid' } } }));
  const { c } = client();
  await c.login('me@example.com');
  await assert.rejects(c.verify('123'), /Enter the code/);
  await assert.rejects(c.verify('12345678901'), /Enter the code/);
  assert.equal(calls.length, 1);
  await assert.rejects(c.verify('12345678'), /wasn’t accepted/);
  assert.equal(calls[1].body, 'code=12345678');
});

test('a wrong code explains itself, carries a reference and keeps the sign-in going', async () => {
  let n = 0;
  fakeFetch((r) => {
    if (r.path === '/2.2/login') return { json: { data: { user_token: 'pending123' } } };
    n++;
    return n === 1 ? { status: 401, json: { meta: { code: 401, error: 'error.code.invalid' } } } : { json: { data: { user_token: 'session789' } } };
  });
  const { c, saved } = client();
  await c.login('me@example.com');
  const err = await c.verify('000000').catch((e) => e);
  assert.match(err.message, /wasn’t accepted.*Resend code/);
  assert.equal(err.code, 'error.code.invalid');
  assert.equal(err.reference, 'error.code.invalid · HTTP 401');
  await c.verify('123456');
  assert.equal(saved.token, 'session789', 'second try still works with the same pending sign-in');
});

test('eero turning an address away points to the right address and to Amazon', async () => {
  fakeFetch(() => ({ status: 404, json: { meta: { code: 404, error: 'error.user.not_found' } } }));
  const { c } = client();
  const err = await c.login('who@example.com').catch((e) => e);
  assert.match(err.message, /couldn’t send a code to that email address/);
  assert.match(err.message, /Sign in with Amazon/);
  assert.equal(err.reference, 'error.user.not_found · HTTP 404');
  const phone = await c.login('+61412345678').catch((e) => e);
  assert.match(phone.message, /mobile number/);
});

test('too many attempts and eero outages get their own messages', async () => {
  const { c } = client();
  fakeFetch(() => ({ status: 429, json: { meta: { code: 429 } } }));
  assert.match((await c.login('me@example.com').catch((e) => e)).message, /too many sign-in attempts/);
  fakeFetch(() => ({ status: 503, json: {} }));
  const down = await c.login('me@example.com').catch((e) => e);
  assert.match(down.message, /having trouble/);
  assert.equal(down.reference, 'HTTP 503');
});

test('resend uses the pending token as a cookie and takes a replacement token', async () => {
  const calls = fakeFetch((r) => (r.path === '/2.2/login' ? { json: { data: { user_token: 'pending1' } } }
    : r.path === '/2.2/login/resend' ? { json: { data: { user_token: 'pending2' } } } : { json: { data: {} } }));
  const { c } = client();
  await c.login('me@example.com');
  await c.resend();
  assert.equal(calls[1].headers.Cookie, 's=pending1');
  assert.equal(calls[1].body, undefined);
  await c.verify('123456');
  assert.equal(calls[2].headers.Cookie, 's=pending2');
});

test('a token eero sends that could break the cookie header is ignored', async () => {
  fakeFetch(() => ({ json: { data: { user_token: 'bad; token' } } }));
  const { c } = client();
  await assert.rejects(c.login('me@example.com'), /didn’t start the sign-in/);
});

test('signed-in requests use the same honest app name, never the eero iPhone app', async () => {
  const calls = fakeFetch(() => ({ json: { data: { ok: 1 } } }));
  const c = new EeroClient({ getToken: () => 'sess', setToken() {}, userAgent: UA });
  await c.request('GET', '/2.2/account');
  assert.equal(calls[0].headers.Cookie, 's=sess');
  assert.equal(calls[0].headers['X-User-Token'], 'sess');
  assert.equal(calls[0].headers['User-Agent'], UA);
  const d = new EeroClient({ getToken: () => 'sess', setToken() {} });
  await d.request('GET', '/2.2/account');
  assert.doesNotMatch(calls[1].headers['User-Agent'], /eero-ios|iPhone/);
});
