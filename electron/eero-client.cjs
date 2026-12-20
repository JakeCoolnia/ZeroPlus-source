'use strict';
/**
 * eero cloud API client (runs in the Electron main process).
 *
 * eero has no official public API. This talks to the same endpoint the eero
 * mobile app uses (https://api-user.e2ro.com), as documented by community
 * projects such as 343max/eero-client and schmittx/home-assistant-eero.
 *
 * Auth flow (passwordless, same as the eero app):
 *   1. POST /2.2/login          { login: "+15551234567" | "me@example.com" } -> data.user_token
 *   2. eero texts/emails a verification code to that phone/email
 *   3. POST /2.2/login/verify   { code } with cookie s=<user_token>
 *   4. The user_token is now the session. Send it as cookie "s" on every call.
 *   5. On 401 + error.session.refresh -> POST /2.2/login/refresh for a new token.
 */

const BASE = 'https://api-user.e2ro.com';
// Zero+ identifies itself honestly (set by main.cjs, e.g. "ZeroPlus/1.4.0 (Windows; unofficial)"),
// like the community desktop client whose sign-in and API use are known to work.
const DEFAULT_USER_AGENT = 'ZeroPlus (Windows; unofficial)';
const COOKIE_TOKEN = /(?:^|,\s*)s=([^; ,]+)/;
const RETIRED_TOKEN = /^eero-web-/;
// Session tokens: printable ASCII without spaces, ; or , (they go in a cookie header).
const SESSION_RE = /^[\x21-\x2b\x2d-\x3a\x3c-\x7e]{1,8192}$/;
const REFRESH_ERRORS = new Set(['error.session.refresh', 'error.session.invalid']);
const PATH_RE = /^\/2\.\d\/[A-Za-z0-9_\-/.:%?=&+,]*$/;
const LOG_LIMIT = 150;
const CACHE_LIMIT = 60; // recent GET answers kept so the window and the background monitor can share them
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const FRIENDLY = {
  'error.login.invalid': 'That phone number or email is not linked to an eero account.',
  'error.login.code.invalid': 'That verification code is not right. Check the code and try again.',
  'error.verify.invalid': 'That verification code is not right. Check the code and try again.',
  'error.code.invalid': 'That verification code is not right. Check the code and try again.',
  'error.login.code.expired': 'That code has expired. Request a new one.',
  'error.session.invalid': 'Your eero session expired. Please sign in again.',
  'error.session.refresh': 'Your eero session expired. Please sign in again.',
  'error.throttled': 'Too many attempts. Wait a minute and try again.',
};

class EeroError extends Error {
  constructor(message, status = 0, code = null) {
    super(message);
    this.status = status;
    this.code = code;
    /** @type {string | null} what to quote when asking for help, e.g. "error.code.invalid · HTTP 401" */
    this.reference = null;
  }
}

function describe(json, status) {
  const code = json?.meta?.error || null;
  if (code && FRIENDLY[code]) return { code, message: FRIENDLY[code] };
  if (code) return { code, message: `eero returned "${code}" (HTTP ${status})` };
  if (status === 404) return { code, message: 'This feature is not available for your network (HTTP 404).' };
  if (status === 403) return { code, message: 'Your account does not have permission for this (HTTP 403).' };
  if (status === 429) return { code, message: 'eero is rate limiting requests. Try again shortly.' };
  return { code, message: `eero API error (HTTP ${status})` };
}

const validToken = (t) => (typeof t === 'string' && SESSION_RE.test(t) ? t : null);

/**
 * Plain-English errors for the email/mobile sign-in. Each keeps eero's own error code (or the
 * HTTP status) so the sign-in page can show it as a short reference people can report.
 */
function signInError(step, r, identifier) {
  const code = r.json?.meta?.error || null;
  const status = r.status;
  const what = String(identifier || '').includes('@') ? 'email address' : 'mobile number';
  const amazonHint = 'If you set up eero with Amazon, use “Sign in with Amazon” instead.';
  let message;
  if (status === 429 || /throttl|rate|too_many/i.test(code || '')) {
    message = 'eero has had too many sign-in attempts. Wait a few minutes, then try again.';
  } else if (step === 'verify' && (/code|verify/i.test(code || '') || status === 401 || status === 419)) {
    message = /expired/i.test(code || '')
      ? 'That code has expired. Tap “Resend code” for a new one.'
      : 'That code wasn’t accepted. Check it and try again, or tap “Resend code” for a new one.';
  } else if (step === 'login' && r.ok) {
    message = 'eero didn’t start the sign-in. Try again in a moment.';
  } else if (step === 'login' && status >= 400 && status < 500) {
    message = `eero couldn’t send a code to that ${what}. Use the exact ${what} shown in the eero app under Settings → Account. ${amazonHint}`;
  } else if (step === 'resend' && status >= 400 && status < 500) {
    message = 'eero couldn’t resend the code. Go back and request a new one.';
  } else if (status >= 500) {
    message = 'eero’s sign-in service is having trouble right now. Try again in a few minutes.';
  } else {
    message = describe(r.json, status).message;
  }
  const err = new EeroError(message, status, code || `http.${status}`);
  err.reference = code ? `${code} · HTTP ${status}` : `HTTP ${status}`;
  return err;
}

class EeroClient {
  /**
   * @param {{ getToken: () => string | null, setToken: (token: string | null, persist?: boolean) => void,
   *   userAgent: string, signInUserAgent?: string, baseUrl?: string }} opts
   */
  constructor({ getToken, setToken, userAgent, signInUserAgent, baseUrl }) {
    this.base = baseUrl || BASE;
    this.getToken = getToken;
    this.setToken = setToken;
    this.userAgent = userAgent || DEFAULT_USER_AGENT;
    this.signInUserAgent = signInUserAgent || this.userAgent;
    this.pendingToken = null;
    this.pendingIdentifier = null;
    this.log = [];
    this.seq = 0;
    this.refreshing = null;
    this.inflight = new Map(); // path → promise, so identical GETs at the same moment go out once
    this.cache = new Map(); // path → { data, at }
    this.generation = 0; // bumped by every change, so answers from before it are never reused
  }

  record(entry) {
    this.log.unshift({ id: ++this.seq, time: new Date().toISOString(), ...entry });
    if (this.log.length > LOG_LIMIT) this.log.length = LOG_LIMIT;
  }

  /** @param {string} method @param {string} path @param {{ body?: any, token?: string | null, form?: boolean, signin?: boolean }} [opts] */
  async raw(method, path, { body, token, form, signin } = {}) {
    // Sign-in requests are sent exactly like the community desktop client whose email/mobile
    // sign-in is known to work: an honest app name, Accept, and the pending token only as the
    // "s" cookie. Signed-in requests use the same honest name, plus the headers they always had.
    const headers = signin
      ? { Accept: 'application/json', 'User-Agent': this.signInUserAgent }
      : { Accept: 'application/json', 'X-Accept-Language': 'en-US', 'User-Agent': this.userAgent };
    if (token) {
      headers.Cookie = `s=${token}`;
      if (!signin) headers['X-User-Token'] = token;
    }
    let payload;
    if (body !== undefined && body !== null) {
      if (form) {
        headers['Content-Type'] = 'application/x-www-form-urlencoded';
        // Arrays become repeated keys (colors[]=blue&colors[]=white); null/undefined are skipped.
        const params = new URLSearchParams();
        for (const [k, v] of Object.entries(body)) {
          if (v === null || v === undefined) continue;
          for (const item of Array.isArray(v) ? v : [v]) params.append(k, String(item));
        }
        payload = params.toString();
      } else {
        headers['Content-Type'] = 'application/json';
        payload = JSON.stringify(body);
      }
    }
    const started = performance.now();
    let res;
    try {
      res = await fetch(this.base + path, { method, headers, body: payload, signal: AbortSignal.timeout(25000) });
    } catch {
      const ms = Math.round(performance.now() - started);
      this.record({ method, path, status: 0, ms, error: 'network' });
      throw new EeroError('Could not reach the eero cloud. Check your internet connection.', 0, 'network');
    }
    // The timeout can also fire while the body is still arriving; report that as a network
    // problem too, so callers (and the outage check) treat it the same way.
    let text;
    try {
      text = await res.text();
    } catch {
      this.record({ method, path, status: 0, ms: Math.round(performance.now() - started), error: 'network' });
      throw new EeroError('Could not reach the eero cloud. Check your internet connection.', 0, 'network');
    }
    let json = null;
    try { json = text ? JSON.parse(text) : null; } catch { /* non-JSON body */ }
    const ms = Math.round(performance.now() - started);
    this.record({ method, path, status: res.status, ms, error: res.ok ? null : json?.meta?.error || null });
    const cookies = typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie().join(', ') : res.headers.get('set-cookie') || '';
    const cookieToken = cookies.match(COOKIE_TOKEN)?.[1] ?? null;
    return { status: res.status, ok: res.ok, json, cookieToken, retryAfter: res.headers.get('retry-after') };
  }

  /**
   * Retry politely: when eero says "too many requests" (429) or is briefly unavailable
   * (502-504, GETs only), wait and try again; a dropped connection is retried once for GETs.
   */
  async rawRetry(method, path, opts) {
    for (let attempt = 0; ; attempt++) {
      let r;
      try {
        r = await this.raw(method, path, opts);
      } catch (e) {
        if (method !== 'GET' || e?.code !== 'network' || attempt >= 1) throw e;
        await sleep(1500);
        continue;
      }
      const retryable = r.status === 429 || (method === 'GET' && r.status >= 502 && r.status <= 504);
      if (!retryable || attempt >= 2) return r;
      const after = Number(r.retryAfter);
      await sleep(Number.isFinite(after) && after > 0 ? Math.min(after * 1000, 10_000) : [1000, 3000][attempt]);
    }
  }

  /**
   * `maxAge` (GET only): reuse an answer for the same path from the last `maxAge` ms instead
   * of asking eero again. Any change (POST/PUT/DELETE) clears these, so nothing stale is shown.
   * @param {string} method
   * @param {string} path
   * @param {{ body?: any, form?: boolean, maxAge?: number }} [opts]
   */
  async request(method, path, { body, form, maxAge = 0 } = {}) {
    method = String(method || 'GET').toUpperCase();
    if (!['GET', 'POST', 'PUT', 'DELETE', 'PATCH'].includes(method)) throw new EeroError('Unsupported method', 400, 'client');
    if (typeof path !== 'string' || !PATH_RE.test(path) || path.includes('..')) {
      throw new EeroError('Blocked request to an unexpected path', 400, 'client');
    }
    if (method !== 'GET') {
      this.forget();
      try { return await this.send(method, path, { body, form }); } finally { this.forget(); }
    }
    const hit = this.cache.get(path);
    if (hit && maxAge > 0 && Date.now() - hit.at <= Math.min(maxAge, 60_000)) return hit.data;
    if (this.inflight.has(path)) return this.inflight.get(path);
    const gen = this.generation;
    const p = this.send(method, path, {}).then((data) => {
      // Keep it only if nothing changed while it was on its way.
      if (gen === this.generation) {
        const now = Date.now();
        for (const [k, v] of this.cache) if (now - v.at > 60_000) this.cache.delete(k); // too old to reuse anyway
        this.cache.delete(path);
        this.cache.set(path, { data, at: now });
        if (this.cache.size > CACHE_LIMIT) this.cache.delete(this.cache.keys().next().value);
      }
      return data;
    }).finally(() => { if (this.inflight.get(path) === p) this.inflight.delete(path); });
    this.inflight.set(path, p);
    return p;
  }

  /** Drop shared answers and stop new reads joining ones that started before a change. */
  forget() {
    this.generation++;
    this.cache.clear();
    this.inflight.clear();
  }

  /** @param {string} method @param {string} path @param {{ body?: any, form?: boolean }} [opts] */
  async send(method, path, { body, form } = {}) {
    const token = this.getToken();
    if (!token) throw new EeroError('You are not signed in.', 401, 'auth.none');

    let r = await this.rawRetry(method, path, { body, form, token });
    if (r.status === 401 && REFRESH_ERRORS.has(r.json?.meta?.error)) {
      // Another request may already have refreshed the token while this one was in flight.
      if (this.getToken() === token) await this.refresh();
      else if (this.refreshing) await this.refreshing;
      r = await this.rawRetry(method, path, { body, form, token: this.getToken() });
    }
    if (r.status === 401) {
      this.setToken(null);
      throw new EeroError('Your eero session expired. Please sign in again.', 401, 'auth.expired');
    }
    if (!r.ok) {
      const d = describe(r.json, r.status);
      throw new EeroError(d.message, r.status, d.code);
    }
    return r.json && 'data' in r.json ? r.json.data : r.json;
  }

  /**
   * Refresh the session once, even when several requests hit an expired token at the
   * same time. (Parallel refreshes would race: the later ones send the already-rotated
   * token, fail, and sign the user out.)
   */
  refresh() {
    if (!this.refreshing) this.refreshing = this.doRefresh().finally(() => { this.refreshing = null; });
    return this.refreshing;
  }

  async doRefresh() {
    const token = this.getToken();
    const r = await this.raw('POST', '/2.2/login/refresh', { token });
    const next = r.cookieToken ?? r.json?.data?.user_token;
    if (!r.ok || !next) {
      this.setToken(null);
      throw new EeroError('Your eero session expired. Please sign in again.', 401, 'auth.expired');
    }
    this.setToken(next);
  }

  async login(identifier) {
    const login = String(identifier || '').trim();
    if (!login) throw new EeroError('Enter your phone number or email.', 400, 'client');
    if (!login.includes('@') && !/^\+[1-9]\d{6,14}$/.test(login)) {
      throw new EeroError('Enter your mobile number with its country code, like +61 412 345 678.', 400, 'client');
    }
    this.pendingToken = null;
    const r = await this.raw('POST', '/2.2/login', { body: { login }, form: true, signin: true });
    const pending = validToken(r.json?.data?.user_token) ?? validToken(r.cookieToken);
    if (!r.ok || !pending) throw signInError('login', r, login);
    this.pendingToken = pending;
    this.pendingIdentifier = login;
    return { sent: true, to: login };
  }

  async resend() {
    if (!this.pendingToken) throw new EeroError('Start sign-in again.', 400, 'client');
    const r = await this.raw('POST', '/2.2/login/resend', { token: this.pendingToken, signin: true });
    if (!r.ok) throw signInError('resend', r, this.pendingIdentifier);
    const next = validToken(r.cookieToken) ?? validToken(r.json?.data?.user_token);
    if (next) this.pendingToken = next;
    return { sent: true, to: this.pendingIdentifier };
  }

  async verify(code, remember = true) {
    if (!this.pendingToken) throw new EeroError('Request a verification code first.', 400, 'client');
    const clean = String(code || '').replace(/\D/g, '');
    if (clean.length < 4 || clean.length > 10) throw new EeroError('Enter the code eero sent you.', 400, 'client');
    const r = await this.raw('POST', '/2.2/login/verify', { body: { code: clean }, token: this.pendingToken, form: true, signin: true });
    // A wrong code keeps the pending sign-in, so the person can try again or resend.
    if (!r.ok) throw signInError('verify', r, this.pendingIdentifier);
    const session = validToken(r.cookieToken) ?? validToken(r.json?.data?.user_token) ?? validToken(r.json?.data?.session_token) ?? this.pendingToken;
    if (!session || RETIRED_TOKEN.test(session)) {
      this.pendingToken = null;
      throw new EeroError('eero returned a sign-in Zero+ can’t use. Please sign in again.', 400, 'auth.retired');
    }
    this.forget();
    this.setToken(session, remember);
    this.pendingToken = null;
    this.pendingIdentifier = null;
    return { signedIn: true };
  }

  /**
   * Sign in with an Amazon access token (from the Amazon sign-in window). eero never creates
   * an account here: an Amazon account that isn't linked to eero is turned away.
   */
  async loginAmazon(accessToken, remember = true) {
    const tok = String(accessToken || '');
    if (!SESSION_RE.test(tok)) throw new EeroError('Amazon didn’t send a usable sign-in. Try again.', 400, 'client');
    const r = await this.raw('POST', '/2.2/login/amazon', { body: { auth_token: tok, create_account: false }, form: true });
    if (!r.ok) {
      const code = r.json?.meta?.error || null;
      if (code === 'error.login.unknown') {
        throw new EeroError('That Amazon account isn’t linked to an eero account. Sign in with your eero email or mobile number instead, or link Amazon in the eero app first.', r.status, code);
      }
      const d = describe(r.json, r.status);
      throw new EeroError(d.message, r.status, d.code);
    }
    const candidate = r.cookieToken ?? r.json?.data?.user_token ?? null;
    if (!candidate) throw new EeroError('eero didn’t start a session for that Amazon account. Try again.', r.status, 'auth.none');
    return this.adoptSession(candidate, remember);
  }

  /**
   * Check a session from an outside sign-in (Amazon or eero's website) by loading the account
   * with it, and only then save it. Until then the current sign-in, if any, is left alone.
   */
  async adoptSession(candidate, remember = true) {
    const tok = String(candidate || '');
    if (!SESSION_RE.test(tok) || RETIRED_TOKEN.test(tok)) throw new EeroError('That sign-in can’t be used with Zero+. Try another way to sign in.', 400, 'auth.retired');
    const r = await this.raw('GET', '/2.2/account', { token: tok });
    const acct = r.json?.data;
    const known = acct && (acct.user_id || acct.id || acct.url || acct.email);
    if (!r.ok || !known) throw new EeroError('eero didn’t accept that sign-in. Try again.', r.status || 401, 'auth.unverified');
    this.forget();
    this.setToken(r.cookieToken ?? tok, remember);
    this.pendingToken = null;
    this.pendingIdentifier = null;
    return { signedIn: true };
  }

  async logout() {
    this.forget();
    const token = this.getToken();
    this.setToken(null);
    if (token) {
      try { await this.raw('POST', '/2.2/logout', { token }); } catch { /* best effort */ }
    }
    this.pendingToken = null;
    return { signedOut: true };
  }
}

module.exports = { EeroClient, EeroError };
