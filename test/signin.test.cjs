'use strict';
/**
 * Outside sign-in tests (Amazon and eero's website): the Amazon address and PKCE values, every
 * check on Amazon's return address, the one-time token exchange, and how the resulting eero
 * session is checked before it's saved. Amazon and eero are replaced with fakes.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const { createAmazonAttempt, parseAmazonReturn, exchangeAmazonCode, allowedUrl, isAmazonReturn, AMAZON_HOSTS } = require('../electron/external-signin.cjs');
const { EeroClient } = require('../electron/eero-client.cjs');

const ret = (a, extra = {}) => 'https://www.amazon.com/ap/maplanding?' + new URLSearchParams({ state: a.state, 'openid.oa2.authorization_code': 'ANcodeXYZ', ...extra });

test('the Amazon sign-in address carries PKCE, the eero app identity and a fresh state', () => {
  const a = createAmazonAttempt(), b = createAmazonAttempt();
  const u = new URL(a.url);
  assert.equal(u.origin + u.pathname, 'https://www.amazon.com/ap/signin');
  const q = u.searchParams;
  assert.equal(q.get('openid.assoc_handle'), 'amzn_eero_mobile_android_us');
  assert.equal(q.get('openid.oa2.scope'), 'device_auth_access');
  assert.equal(q.get('openid.oa2.code_challenge_method'), 'S256');
  const expected = crypto.createHash('sha256').update(a.verifier).digest('base64').replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
  assert.equal(q.get('openid.oa2.code_challenge'), expected);
  assert.equal(q.get('openid.return_to'), `https://www.amazon.com/ap/maplanding?state=${a.state}`);
  assert.match(Buffer.from(a.client, 'hex').toString(), /^[0-9A-F]{32}#A2W01JEFAJFTXI$/);
  assert.equal(q.get('openid.oa2.client_id'), `device:${a.client}`);
  assert.notEqual(a.state, b.state);
  assert.notEqual(a.verifier, b.verifier);
  assert.equal(a.verifier.length, 43);
});

test('only Amazon (and eero for the website flow) can load in the sign-in window', () => {
  assert.equal(allowedUrl('https://www.amazon.com/ap/signin', AMAZON_HOSTS), true);
  assert.equal(allowedUrl('https://www.amazon.com.au/ap/mfa', AMAZON_HOSTS), true);
  assert.equal(allowedUrl('https://evil-amazon.com/', AMAZON_HOSTS), false);
  assert.equal(allowedUrl('http://www.amazon.com/', AMAZON_HOSTS), false);
  assert.equal(allowedUrl('https://www.amazon.com:8443/', AMAZON_HOSTS), false);
  assert.equal(allowedUrl('https://user@www.amazon.com/', AMAZON_HOSTS), false);
  assert.equal(allowedUrl('javascript:alert(1)', AMAZON_HOSTS), false);
  assert.equal(isAmazonReturn('https://www.amazon.com/ap/maplanding?x=1'), true);
  assert.equal(isAmazonReturn('https://www.amazon.com/ap/maplanding#frag'), false);
  assert.equal(isAmazonReturn('https://amazon.com/ap/maplanding'), false);
});

test('Amazon’s return is checked before anything is exchanged', () => {
  const a = createAmazonAttempt();
  assert.equal(parseAmazonReturn(a, ret(a)), 'ANcodeXYZ');
  assert.throws(() => parseAmazonReturn(a, ret({ state: 'forged' })), /didn’t match/);
  assert.throws(() => parseAmazonReturn(a, ret(a, { error: 'access_denied' })), /cancelled/);
  assert.throws(() => parseAmazonReturn(a, ret(a, { 'openid.oa2.scope': 'profile' })), /scope/);
  assert.throws(() => parseAmazonReturn(a, `${ret(a)}&state=${a.state}`), /malformed/);
  assert.throws(() => parseAmazonReturn(a, 'https://www.amazon.com/ap/maplanding?state=' + a.state), /valid sign-in code/);
  assert.throws(() => parseAmazonReturn(a, ret(a).replace('www.amazon.com', 'www.amazon.de')), /unexpected address/);
});

test('the code is exchanged once, with the PKCE verifier, for a bearer token', async () => {
  const a = createAmazonAttempt();
  let sent;
  const fakeFetch = async (url, init) => { sent = { url, init, body: JSON.parse(init.body) }; return { status: 200, text: async () => JSON.stringify({ token_type: 'bearer', access_token: 'Atza|token123' }) }; };
  assert.equal(await exchangeAmazonCode(a, 'ANcodeXYZ', { version: '1.3.0', fetchImpl: fakeFetch }), 'Atza|token123');
  assert.equal(sent.url, 'https://api.amazon.com/auth/token');
  assert.equal(sent.init.redirect, 'manual');
  assert.equal(sent.init.headers['x-amzn-identity-auth-domain'], 'api.amazon.com');
  assert.deepEqual({ ...sent.body }, { app_name: 'ZeroPlus', app_version: '1.3.0', source_token_type: 'authorization_code', source_token: 'ANcodeXYZ', requested_token_type: 'access_token', code_verifier: a.verifier, code_algorithm: 'SHA-256', client_id: a.client, client_domain: 'DeviceLegacy' });
  await assert.rejects(exchangeAmazonCode(a, 'ANcodeXYZ', { fetchImpl: fakeFetch }), /already used/);
});

test('a refused exchange or a bad token is reported, not used', async () => {
  const refused = async () => ({ status: 400, text: async () => JSON.stringify({ error: 'invalid_grant', error_description: 'secret details' }) });
  await assert.rejects(exchangeAmazonCode(createAmazonAttempt(), 'c', { fetchImpl: refused }), (e) => /invalid_grant/.test(e.message) && !/secret details/.test(e.message));
  const notBearer = async () => ({ status: 200, text: async () => JSON.stringify({ token_type: 'mac', access_token: 'x' }) });
  await assert.rejects(exchangeAmazonCode(createAmazonAttempt(), 'c', { fetchImpl: notBearer }), /valid access token/);
  const badChars = async () => ({ status: 200, text: async () => JSON.stringify({ token_type: 'bearer', access_token: 'a;b' }) });
  await assert.rejects(exchangeAmazonCode(createAmazonAttempt(), 'c', { fetchImpl: badChars }), /valid access token/);
});

/** A fake eero API for the session swap. */
function eeroFake(routes) {
  const calls = [];
  global.fetch = async (url, init) => {
    const path = String(url).replace('https://api-user.e2ro.com', '');
    calls.push({ path, method: init.method, cookie: init.headers.Cookie, body: init.body });
    const r = routes[`${init.method} ${path}`] ?? { status: 404, json: {} };
    const out = typeof r === 'function' ? r(init) : r;
    return { status: out.status ?? 200, ok: (out.status ?? 200) < 300, text: async () => JSON.stringify(out.json ?? {}), headers: { get: () => null, getSetCookie: () => out.cookie ? [`s=${out.cookie}; Path=/; Secure`] : [] } };
  };
  return calls;
}

test('Amazon token → eero session, checked against the account before it’s saved', async () => {
  let saved = null;
  const calls = eeroFake({
    'POST /2.2/login/amazon': { json: { data: { user_token: 'candidate1' } } },
    'GET /2.2/account': (init) => (init.headers.Cookie === 's=candidate1' ? { json: { data: { url: '/2.2/account', name: 'Jo' } }, cookie: 'rotated2' } : { status: 401, json: {} }),
  });
  const c = new EeroClient({ getToken: () => saved, setToken: (t) => { saved = t; }, userAgent: 'test' });
  assert.deepEqual(await c.loginAmazon('Atza|token123', true), { signedIn: true });
  assert.equal(saved, 'rotated2', 'the rotated session from the check is the one kept');
  const login = calls.find((x) => x.path === '/2.2/login/amazon');
  assert.equal(login.cookie, undefined, 'no old session is sent with the Amazon sign-in');
  assert.match(login.body, /auth_token=Atza%7Ctoken123/);
  assert.match(login.body, /create_account=false/);
});

test('an Amazon account that isn’t linked to eero is turned away; nothing is saved', async () => {
  let saved = 'old-session';
  eeroFake({ 'POST /2.2/login/amazon': { status: 401, json: { meta: { error: 'error.login.unknown' } } } });
  const c = new EeroClient({ getToken: () => saved, setToken: (t) => { saved = t; }, userAgent: 'test' });
  await assert.rejects(c.loginAmazon('Atza|t', true), /isn’t linked to an eero account/);
  assert.equal(saved, 'old-session');
});

test('a session eero won’t confirm (or a retired one) is never saved', async () => {
  let saved = 'old-session';
  eeroFake({ 'GET /2.2/account': { status: 401, json: {} } });
  const c = new EeroClient({ getToken: () => saved, setToken: (t) => { saved = t; }, userAgent: 'test' });
  await assert.rejects(c.adoptSession('candidate', true), /didn’t accept/);
  await assert.rejects(c.adoptSession('eero-web-abc', true), /can’t be used/);
  await assert.rejects(c.adoptSession('has space', true), /can’t be used/);
  assert.equal(saved, 'old-session');
});
