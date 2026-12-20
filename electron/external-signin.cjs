'use strict';
/**
 * Sign-in through outside services, for eero accounts that don't (only) use an emailed or texted
 * code: accounts linked to Amazon, including ones protected by Amazon two-step verification
 * (codes from an authenticator app, SMS or email).
 *
 * 1. Sign in with Amazon. Amazon's own sign-in page opens in a private window (an in-memory
 *    profile, gone when the window closes). Amazon asks for the password and any two-step code
 *    itself, so Zero+ never sees either. When Amazon returns to its landing address, Zero+
 *    exchanges the one-time code for an Amazon access token (PKCE, so a stolen code is useless),
 *    then swaps that for an eero session with POST /2.2/login/amazon.
 * 2. Sign in on eero's website. account.eero.com opens in the same kind of private window; once
 *    signed in there, Zero+ picks up eero's session cookie.
 *
 * Either way the new session is checked with GET /2.2/account before it's saved.
 * Protocol details follow the community reference at github.com/Los33c/unofficial_eero_desktop_native.
 */
const crypto = require('crypto');

const AMAZON_DEVICE_TYPE = 'A2W01JEFAJFTXI'; // the eero Android app's Amazon device type
const AMAZON_TOKEN_URL = 'https://api.amazon.com/auth/token';
const AMAZON_RETURN = 'https://www.amazon.com/ap/maplanding';
const AMAZON_HOSTS = ['amazon.com', 'amazon.co.uk', 'amazon.ca', 'amazon.de', 'amazon.fr', 'amazon.it', 'amazon.es', 'amazon.co.jp', 'amazon.com.au', 'amazon.in', 'amazon.com.mx', 'amazon.com.br'];
const EERO_HOSTS = ['eero.com', 'e2ro.com'];
const TOKEN_RE = /^[\x21-\x7e]{1,8192}$/;

const b64url = (buf) => buf.toString('base64').replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');

/** A one-off sign-in attempt: PKCE verifier, anti-forgery state and a throwaway device id. */
function createAmazonAttempt() {
  const verifier = b64url(crypto.randomBytes(32));
  const state = b64url(crypto.randomBytes(32));
  const serial = crypto.randomBytes(16).toString('hex').toUpperCase();
  const client = Buffer.from(`${serial}#${AMAZON_DEVICE_TYPE}`, 'utf8').toString('hex');
  const challenge = b64url(crypto.createHash('sha256').update(verifier, 'ascii').digest());
  const params = {
    'openid.assoc_handle': 'amzn_eero_mobile_android_us',
    pageId: 'eero_mobile_accounts',
    language: 'en_US',
    'openid.ns': 'http://specs.openid.net/auth/2.0',
    'openid.mode': 'checkid_setup',
    'openid.claimed_id': 'http://specs.openid.net/auth/2.0/identifier_select',
    'openid.identity': 'http://specs.openid.net/auth/2.0/identifier_select',
    'openid.ns.pape': 'http://specs.openid.net/extensions/pape/1.0',
    'openid.pape.max_auth_age': '0',
    'openid.ns.oa2': 'http://www.amazon.com/ap/ext/oauth/2',
    'openid.oa2.response_type': 'code',
    'openid.oa2.scope': 'device_auth_access',
    'openid.oa2.client_id': `device:${client}`,
    'openid.oa2.code_challenge': challenge,
    'openid.oa2.code_challenge_method': 'S256',
    'openid.return_to': `${AMAZON_RETURN}?state=${state}`,
    accountStatusPolicy: 'P1',
  };
  const url = 'https://www.amazon.com/ap/signin?' + Object.entries(params).map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&');
  return { verifier, state, client, url, used: false };
}

/** Only https on the normal port, no user name in the address, and a host on the list. */
function allowedUrl(value, hosts) {
  let u;
  try { u = new URL(value); } catch { return false; }
  if (u.protocol !== 'https:' || (u.port && u.port !== '443') || u.username || u.password) return false;
  const host = u.hostname.toLowerCase();
  return hosts.some((h) => host === h || host.endsWith(`.${h}`));
}

function isAmazonReturn(value) {
  try {
    const u = new URL(value);
    return u.protocol === 'https:' && u.hostname === 'www.amazon.com' && (!u.port || u.port === '443') && !u.username && u.pathname === '/ap/maplanding' && !u.hash;
  } catch { return false; }
}

/** Reads Amazon's return address and gives back the one-time code, after every check. */
function parseAmazonReturn(attempt, value) {
  if (!isAmazonReturn(value)) throw new Error('Amazon returned to an unexpected address.');
  const q = new URL(value).searchParams;
  for (const k of new Set(q.keys())) if (q.getAll(k).length > 1) throw new Error('Amazon’s response was malformed. Close the window and try again.');
  if (q.get('state') !== attempt.state) throw new Error('Amazon’s response didn’t match this sign-in. Close the window and try again.');
  if (q.has('error') || q.has('openid.error')) throw Object.assign(new Error('Amazon sign-in was cancelled or turned down.'), { code: 'amazon.cancelled' });
  const code = q.get('openid.oa2.authorization_code') ?? '';
  if (!TOKEN_RE.test(code)) throw new Error('Amazon didn’t send a valid sign-in code.');
  if (q.has('openid.oa2.scope') && q.get('openid.oa2.scope') !== 'device_auth_access') throw new Error('Amazon returned an unexpected sign-in scope.');
  return code;
}

/** Swaps Amazon's one-time code for an access token. Each attempt can be used once. */
async function exchangeAmazonCode(attempt, code, { version = '0', fetchImpl = fetch } = {}) {
  if (attempt.used) throw new Error('This sign-in attempt was already used. Close the window and start again.');
  attempt.used = true;
  const res = await fetchImpl(AMAZON_TOKEN_URL, {
    method: 'POST',
    redirect: 'manual',
    signal: AbortSignal.timeout(30_000),
    headers: { 'Content-Type': 'application/json; charset=utf-8', Accept: 'application/json', 'x-amzn-identity-auth-domain': 'api.amazon.com', 'User-Agent': `ZeroPlus/${version} (Windows; unofficial)` },
    body: JSON.stringify({
      app_name: 'ZeroPlus', app_version: version, source_token_type: 'authorization_code', source_token: code,
      requested_token_type: 'access_token', code_verifier: attempt.verifier, code_algorithm: 'SHA-256',
      client_id: attempt.client, client_domain: 'DeviceLegacy',
    }),
  });
  const text = await res.text();
  if (text.length > 65_536) throw new Error('Amazon sent an unexpected sign-in response.');
  let json = null;
  try { json = JSON.parse(text); } catch { /* handled below */ }
  if (res.status < 200 || res.status >= 300) {
    const known = ['invalid_request', 'invalid_grant', 'invalid_client', 'invalid_token', 'unauthorized_client', 'access_denied', 'invalid_scope'];
    const why = known.includes(String(json?.error ?? '').toLowerCase()) ? ` (${String(json.error).toLowerCase()})` : '';
    throw Object.assign(new Error(`Amazon didn’t accept the sign-in${why}. Close the window and try again.`), { status: res.status, code: 'amazon.token' });
  }
  const token = String(json?.access_token ?? '');
  if (String(json?.token_type ?? '').toLowerCase() !== 'bearer' || !TOKEN_RE.test(token) || /[;,]/.test(token)) throw new Error('Amazon didn’t send a valid access token.');
  return token;
}

/**
 * A private browser window for an outside sign-in. `onUrl(url)` sees every navigation; it can
 * return true to stop it (Zero+ handles that address itself). Navigations outside `hosts` are
 * blocked. Resolves with what `finish` is called with, rejects on error, and treats closing the
 * window as cancelling.
 */
/**
 * @param {{ BrowserWindow: any, session: any, parent: any, title: string, url: string, hosts: string[], userAgent: string,
 *   intercept?: { patterns: string[], matches: (url: string) => boolean, handle: (url: string) => Promise<any> },
 *   onPageLoaded?: (ses: any) => Promise<any> }} opts
 */
function openSignInWindow({ BrowserWindow, session, parent, title, url, hosts, intercept, onPageLoaded, userAgent }) {
  return new Promise((resolve, reject) => {
    const partition = `signin-${crypto.randomUUID()}`; // no "persist:" prefix → kept in memory only
    const ses = session.fromPartition(partition, { cache: false });
    ses.setPermissionRequestHandler((_wc, _perm, cb) => cb(false));
    if (userAgent) ses.setUserAgent(userAgent);
    let done = false;
    const w = new BrowserWindow({
      width: 520, height: 760, minWidth: 420, minHeight: 560, title, parent: parent || undefined, modal: false,
      autoHideMenuBar: true, backgroundColor: '#ffffff', show: false,
      webPreferences: { partition, sandbox: true, contextIsolation: true, nodeIntegration: false, spellcheck: false, devTools: false },
    });
    w.setMenu(null);
    const finish = (err, value) => {
      if (done) return;
      done = true;
      if (err) reject(err); else resolve(value);
      setImmediate(() => { if (!w.isDestroyed()) w.destroy(); ses.clearStorageData().catch(() => {}); });
    };
    // The return address is stopped before it loads, whichever way Amazon sends the browser there.
    if (intercept) {
      ses.webRequest.onBeforeRequest({ urls: intercept.patterns }, (details, cb) => {
        cb({ cancel: true });
        Promise.resolve().then(() => intercept.handle(details.url)).then((v) => finish(null, v), (e) => finish(e));
      });
    }
    const guard = (e, target) => { if (!allowedUrl(target, hosts) && !(intercept && intercept.matches(target))) e.preventDefault(); };
    w.webContents.on('will-navigate', guard);
    w.webContents.on('will-redirect', guard);
    w.webContents.on('will-attach-webview', (e) => e.preventDefault());
    w.webContents.setWindowOpenHandler(({ url: target }) => {
      if (allowedUrl(target, hosts)) w.webContents.loadURL(target); // pop-ups open in the same window
      return { action: 'deny' };
    });
    if (onPageLoaded) {
      w.webContents.on('did-finish-load', () => {
        if (done) return;
        Promise.resolve().then(() => onPageLoaded(ses)).then((v) => { if (v !== undefined) finish(null, v); }, (e) => finish(e));
      });
    }
    w.once('ready-to-show', () => w.show());
    w.on('closed', () => finish(Object.assign(new Error('Sign-in cancelled.'), { code: 'signin.cancelled' })));
    w.loadURL(url).catch((e) => { if (!done && !/ERR_ABORTED/.test(String(e?.message))) finish(new Error('Couldn’t open the sign-in page. Check your internet connection.')); });
  });
}

/** A plain Chrome user agent (without "Electron/…" and the app name), like the reference's Edge window. */
function browserUserAgent(app) {
  return String(app.userAgentFallback || '').replace(/\s(Electron|ZeroPlus|Zero\+|meshdeck)\/\S+/gi, '').trim();
}

async function signInWithAmazon({ BrowserWindow, session, app, parent, client, remember }) {
  const attempt = createAmazonAttempt();
  const accessToken = await openSignInWindow({
    BrowserWindow, session, parent, title: 'Sign in with Amazon · Zero+', url: attempt.url, hosts: AMAZON_HOSTS,
    userAgent: browserUserAgent(app),
    intercept: {
      patterns: [`${AMAZON_RETURN}*`],
      matches: isAmazonReturn,
      handle: (url) => exchangeAmazonCode(attempt, parseAmazonReturn(attempt, url), { version: app.getVersion() }),
    },
  });
  return client.loginAmazon(accessToken, remember);
}

async function signInWithEeroWebsite({ BrowserWindow, session, app, parent, client, remember }) {
  return openSignInWindow({
    BrowserWindow, session, parent, title: 'Sign in on eero’s website · Zero+', url: 'https://account.eero.com/', hosts: [...EERO_HOSTS, ...AMAZON_HOSTS],
    userAgent: browserUserAgent(app),
    // After each page, look for eero's session cookie; once it's there and checks out, sign in.
    onPageLoaded: async (ses) => {
      const cookies = await ses.cookies.get({ url: 'https://api-user.e2ro.com', name: 's' });
      const c = cookies.find((x) => x.secure && ['api-user.e2ro.com', 'e2ro.com'].includes(String(x.domain).replace(/^\./, '')));
      if (!c || !TOKEN_RE.test(c.value)) return undefined;
      try { return await client.adoptSession(c.value, remember); } catch { return undefined; } // not signed in yet
    },
  });
}

module.exports = { signInWithAmazon, signInWithEeroWebsite, createAmazonAttempt, parseAmazonReturn, exchangeAmazonCode, allowedUrl, isAmazonReturn, AMAZON_HOSTS };
