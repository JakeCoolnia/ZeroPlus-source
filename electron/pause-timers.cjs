'use strict';
/**
 * Timed pause: "pause this device / profile for an hour". The page pauses it with eero as usual,
 * then hands Zero+'s background process a timer holding the exact request that resumes it.
 * The guest Wi-Fi timer ("guest network on for 4 hours") works the same way: its timer turns the
 * guest network off again.
 * Timers are saved (pauses.json), so they survive the window closing, Zero+ restarting and the
 * PC sleeping: anything overdue is resumed as soon as Zero+ can reach eero again.
 *
 * Resuming tries each address in turn and moves on only when eero says it doesn't exist
 * (404/405), the same way the page makes changes.
 */

const FILE = 'pauses.json';
const MAX_TIMERS = 100;
const MAX_AHEAD_MS = 7 * 24 * 3600_000; // a timed pause is at most a week
const RETRY_MS = 60_000; // eero or the internet unreachable: try again in a minute
const MAX_ARM_MS = 60 * 60_000; // re-check at least hourly (clock changes, long sleeps)
const PATH_RE = /^\/2\.\d\/networks\/\d+\/(devices|profiles)\/[^/?#\s]{1,120}$/;
const GUEST_RE = /^\/2\.\d\/networks\/\d+\/guestnetwork$/;
const KINDS = new Set(['device', 'profile', 'guest']);
/** Each kind may only ever touch its own kind of address. */
const pathFits = (kind, p) => typeof p === 'string' && (kind === 'guest' ? GUEST_RE.test(p) : PATH_RE.test(p) && p.includes(kind === 'device' ? '/devices/' : '/profiles/'));
// A device list fetched just before the pause can still say "not paused": ignore it for a while.
const OBSERVE_GRACE_MS = 3 * 60_000;

function clean(t, now) {
  if (!t || typeof t !== 'object') return null;
  const kind = KINDS.has(t.kind) ? t.kind : null;
  const key = typeof t.key === 'string' && t.key.length <= 200 ? t.key : null;
  const name = typeof t.name === 'string' ? t.name.slice(0, 120) : '';
  const until = Number(t.until);
  const paths = Array.isArray(t.paths) ? t.paths.filter((p) => pathFits(kind, p)).slice(0, 3) : [];
  if (!kind || !key || !paths.length || !Number.isFinite(until) || until > now + MAX_AHEAD_MS) return null;
  return { kind, key, name, until, paths, setAt: Number(t.setAt) || now };
}

class PauseTimers {
  /**
   * client: the eero client (request(method, path, { body })); store: readJson/writeJson/getToken;
   * notify(title, body, page): a desktop notification; onChange(list): tell open windows.
   */
  constructor({ client, store, notify, onChange, now = () => Date.now() }) {
    this.client = client;
    this.store = store;
    this.notify = notify;
    this.onChange = onChange;
    this.now = now;
    this.timer = null;
    this.firing = null;
    this.cache = null; // this process is the only writer, so the file is read once
  }

  list() {
    if (!this.cache) {
      const raw = this.store.readJson(FILE, []);
      this.cache = (Array.isArray(raw) ? raw : []).map((t) => clean(t, this.now())).filter(Boolean);
    }
    return this.cache.map((t) => ({ ...t, paths: [...t.paths] }));
  }

  save(list) {
    this.cache = list.map((t) => ({ ...t, paths: [...t.paths] }));
    this.store.writeJson(FILE, list);
    try { this.onChange?.(list); } catch { /* a window closing mid-send */ }
    this.arm();
  }

  /** Add or replace the timer for a device or profile. Returns the saved timer. */
  set(timer) {
    const now = this.now();
    const t = clean({ ...timer, setAt: now }, now);
    if (!t) throw new Error('That pause timer isn’t valid.');
    if (t.until <= now) throw new Error('Pick a time in the future.');
    const list = this.list().filter((x) => x.key !== t.key);
    list.push(t);
    list.sort((a, b) => a.until - b.until);
    this.save(list.slice(0, MAX_TIMERS));
    return t;
  }

  /** Forget a timer (resumed early, paused indefinitely, or undone). */
  cancel(key) {
    const list = this.list();
    const next = list.filter((x) => x.key !== key);
    if (next.length !== list.length) this.save(next);
    return true;
  }

  /** Devices eero says aren't paused any more (resumed elsewhere) drop their timers. */
  observeDevices(devices, keyOf) {
    const list = this.list();
    if (!list.length) return;
    const running = new Set((devices ?? []).filter((d) => !d.paused).map(keyOf));
    const settled = this.now() - OBSERVE_GRACE_MS;
    const next = list.filter((t) => !(t.kind === 'device' && running.has(t.key) && t.setAt < settled));
    if (next.length !== list.length) this.save(next);
  }

  /** The guest network was turned off elsewhere (the eero app, or by hand): its timer has nothing left to do. */
  observeGuest(nid, enabled) {
    if (enabled !== false) return;
    const key = `guest:${nid}`;
    const list = this.list();
    const settled = this.now() - OBSERVE_GRACE_MS;
    const next = list.filter((t) => !(t.key === key && t.setAt < settled));
    if (next.length !== list.length) this.save(next);
  }

  /** Wake at the next due time (or within the hour). */
  arm(afterMs) {
    clearTimeout(this.timer);
    const list = this.list();
    if (!list.length) return;
    const wait = afterMs ?? Math.max(0, Math.min(list[0].until - this.now(), MAX_ARM_MS));
    this.timer = setTimeout(() => this.fire().catch(() => {}), wait);
    this.timer.unref?.();
  }

  /** Resume everything that's due. Safe to call any time (after sleep, at startup). */
  fire() {
    if (!this.firing) this.firing = this.doFire().finally(() => { this.firing = null; });
    return this.firing;
  }

  async doFire() {
    const now = this.now();
    const due = this.list().filter((t) => t.until <= now);
    if (!due.length) return this.arm();
    if (!this.store.getToken()) return this.arm(RETRY_MS * 2); // signed out: keep them for later
    let retry = false;
    const done = new Set();
    const resumed = [];
    for (const t of due) {
      const result = await this.resume(t);
      if (result === 'retry') { retry = true; continue; }
      done.add(t.key);
      if (t.kind === 'guest') {
        if (result === 'ok') this.notify?.('Guest network is off', `Its timer ended, so guests can’t join ${t.name || 'it'} until you turn it on again.`, 'guest');
        else this.notify?.('Couldn’t turn off the guest network', 'eero didn’t accept it. Turn it off in Zero+ or the eero app.', 'guest');
      } else if (result === 'ok') resumed.push(t);
      else this.notify?.(`Couldn’t resume ${t.name || 'a paused device'}`, 'eero didn’t accept it. Resume it in Zero+ or the eero app.', t.kind === 'profile' ? 'profiles' : 'devices');
    }
    if (done.size) {
      const list = this.list().filter((x) => !done.has(x.key) || x.until > now); // a newer timer set meanwhile stays
      this.cache = list;
      this.store.writeJson(FILE, list);
      try { this.onChange?.(list); } catch { /* ignore */ }
    }
    if (resumed.length === 1) this.notify?.(`${resumed[0].name || 'A paused device'} is back online`, 'Its timed pause ended, so its internet is on again.', resumed[0].kind === 'profile' ? 'profiles' : 'devices');
    else if (resumed.length > 1) this.notify?.(`${resumed.length} timed pauses ended`, resumed.map((t) => t.name).filter(Boolean).slice(0, 4).join(', '), 'devices');
    this.arm(retry ? RETRY_MS : undefined);
  }

  /** 'ok', 'retry' (couldn't reach eero) or 'failed' (eero refused). */
  async resume(t) {
    // A guest timer turns the guest network off (a form body, as the page sends it); the rest resume.
    const change = t.kind === 'guest' ? { body: { enabled: false }, form: true } : { body: { paused: false } };
    for (const path of t.paths) {
      try {
        await this.client.request('PUT', path, change);
        return 'ok';
      } catch (e) {
        if (e?.status === 404 || e?.status === 405) continue;
        if (e?.code === 'network' || e?.status === 0 || e?.status >= 500 || e?.status === 429 || e?.status === 401) return 'retry';
        return 'failed';
      }
    }
    return 'failed';
  }

  stop() { clearTimeout(this.timer); }
}

module.exports = { PauseTimers, clean, PATH_RE, GUEST_RE };
