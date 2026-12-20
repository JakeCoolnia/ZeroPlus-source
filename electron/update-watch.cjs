'use strict';
/**
 * eeroOS update progress. eero doesn't report a percentage while an update runs, so Zero+ follows
 * what it can see: each eero stays online while it downloads and installs, drops off while it
 * restarts, then comes back on the new version. The time estimate comes from this network's own
 * past updates (eero keeps how long each one took).
 *
 * A run starts when you press "Install now" in Zero+, or when the background monitor notices eero
 * started one (an automatic overnight update). It's saved (update-run.json), so it carries on
 * after the window closes, the PC sleeps or Zero+ restarts. When every eero is on the new version
 * (or it's clearly stuck), Zero+ says so once and keeps the result on screen until dismissed.
 */

const FILE = 'update-run.json';
const POLL_MS = 10_000; // while an update runs
const DEFAULT_SECS = 600; // eero says "about 10 minutes"
const DETECT_WINDOW_MS = 30 * 60_000; // an update eero started in the last half hour
const KEEP_FINISHED_MS = 12 * 3600_000; // a finished result stays until dismissed, or half a day
const MIN_TIMEOUT_MS = 25 * 60_000;
const SETTLE_MS = 5 * 60_000; // devices take a few minutes to rejoin Wi‑Fi after the last eero is back

const shortVer = (v) => (v ? String(v).replace(/^v/, '').split('-')[0] : '');
const idOf = (e) => String(e?.url ?? '').split('/').filter(Boolean).pop() || String(e?.serial ?? '');
const online = (e) => e && e.heartbeat_ok !== false && e.status !== 'red' && (!e.state || /^online$/i.test(String(e.state)));
const median = (xs) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : null; };
const list = (r) => (Array.isArray(r) ? r : Array.isArray(r?.data) ? r.data : []);

/** How long this network's recent updates took: { typical, min, max } in seconds, or null. */
function pastDurations(history) {
  const secs = list(history)
    .filter((h) => (h.status ?? h.update_status) === 'completed' && Number(h.duration_seconds) > 60 && Number(h.duration_seconds) < 4 * 3600)
    .map((h) => Number(h.duration_seconds)).slice(0, 10);
  if (!secs.length) return null;
  return { typical: median(secs), min: Math.min(...secs), max: Math.max(...secs) };
}

/**
 * One eero's step: 'installing' (still online on the old version: downloading and installing),
 * 'restarting' (offline), 'updated' (online on the new version) or 'stuck' (decided at the end).
 */
function phaseOf(e, target) {
  if (!e) return 'restarting';
  if (!online(e)) return 'restarting';
  return shortVer(e.os_version ?? e.os) === shortVer(target) ? 'updated' : 'installing';
}

const rowsFor = (all, target, now) => all.slice(0, 50).map((e) => ({ id: idOf(e), name: String(e.location || e.model || 'eero').slice(0, 80), model: String(e.model ?? '').slice(0, 60), gateway: !!e.gateway, from: e.os_version ?? null, phase: phaseOf(e, target), since: now }));

class UpdateWatch {
  /** client: request(method, path, opts); store: readJson/writeJson; notify(kind, title, body, page); onChange(state). */
  constructor({ client, store, notify, onChange, now = () => Date.now(), pollMs = POLL_MS }) {
    this.client = client;
    this.store = store;
    this.notify = notify;
    this.onChange = onChange;
    this.now = now;
    this.pollMs = pollMs;
    this.timer = null;
    this.busy = false;
    this.settledAt = 0;
    this.run = this.load();
  }

  load() {
    const r = this.store.readJson(FILE, null);
    if (!r || typeof r !== 'object' || !r.nid || !Array.isArray(r.eeros)) return null;
    if (r.finishedAt && this.now() - r.finishedAt > KEEP_FINISHED_MS) return null;
    return r;
  }

  save() {
    this.store.writeJson(FILE, this.run);
    try { this.onChange?.(this.state()); } catch { /* a window closing mid-send */ }
  }

  /** What the page shows (a copy), or null when nothing is running or waiting to be seen. */
  state() {
    return this.run ? JSON.parse(JSON.stringify(this.run)) : null;
  }

  /** Zero+ started (or noticed) an update on this network: follow it. */
  /** @param {{ nid?: string | number, source?: string, startedAt?: number }} [opts] */
  async begin({ nid, source = 'zeroplus', startedAt } = {}) {
    nid = String(nid ?? '').replace(/\D/g, '');
    if (!nid) return this.state();
    if (this.run && !this.run.finishedAt && this.run.nid === nid) return this.state();
    const N = `/2.2/networks/${nid}`;
    const [u, eeros] = await Promise.all([
      this.client.request('GET', `${N}/updates`).catch(() => null),
      this.client.request('GET', `${N}/eeros`).catch(() => null),
    ]);
    const all = list(eeros);
    const target = u?.target_firmware ?? u?.update_to_firmware ?? null;
    const gw = all.find((e) => e.gateway) ?? all[0];
    const past = gw?.url ? pastDurations(await this.client.request('GET', `${String(gw.url).replace(/^https?:\/\/[^/]+/, '')}/firmware_update/history?limit=10&offset=0`).catch(() => null)) : null;
    const start = Number(startedAt) || Date.parse(u?.last_update_started ?? '') || this.now();
    const rows = rowsFor(all, target, this.now());
    this.run = {
      nid, source, target, startedAt: Math.min(start, this.now()),
      expectedSecs: past?.typical ?? DEFAULT_SECS, past,
      eeros: rows, sawWork: rows.some((e) => e.phase !== 'updated'),
      unreachable: false, polledAt: this.now(), finishedAt: null, result: null, tookSecs: null,
    };
    this.save();
    this.arm(2_000);
    return this.state();
  }

  /** The background monitor's view of /updates: start following an update eero began by itself. */
  observe(nid, updates, { first = false } = {}) {
    const seen = this.store.readJson('update-seen.json', {});
    const started = updates?.last_update_started ?? updates?.last_user_update?.last_update_started ?? null;
    if (!started || seen[nid] === started) return false;
    seen[nid] = started;
    this.store.writeJson('update-seen.json', seen);
    if (first || this.now() - Date.parse(started) > DETECT_WINDOW_MS) return false; // learn it quietly
    if (this.run && !this.run.finishedAt) return false;
    if (this.run?.nid === String(nid) && this.run.startedAt >= Date.parse(started) - 60_000) return false; // already followed this one
    this.begin({ nid, source: 'eero', startedAt: Date.parse(started) }).catch(() => {});
    return true;
  }

  /** An update is running right now. */
  active() { return !!this.run && !this.run.finishedAt; }

  /** Alerts about eeros, the internet and devices coming and going wait until an update is over and devices have rejoined. */
  holdsAlerts() { return this.active() || this.now() < (this.run?.finishedAt ?? this.settledAt ?? 0) + SETTLE_MS; }

  /** Hide a finished result. */
  dismiss() {
    if (this.run && !this.run.finishedAt) return this.state();
    this.settledAt = this.run?.finishedAt ?? this.settledAt;
    this.run = null;
    this.save();
    return null;
  }

  arm(ms = this.pollMs) {
    clearTimeout(this.timer);
    if (!this.run || this.run.finishedAt) return;
    this.timer = setTimeout(() => { this.poll().catch(() => {}); }, ms);
    this.timer.unref?.();
  }

  /** Zero+ started, or the PC woke: pick up where it left off. */
  resume() { if (this.run && !this.run.finishedAt) this.arm(3_000); }

  stop() { clearTimeout(this.timer); this.timer = null; }

  async poll() {
    const r = this.run;
    if (!r || r.finishedAt || this.busy) return;
    // Signed out: nothing to follow it with, and no reason to say it failed.
    if (this.store.getToken && !this.store.getToken()) { this.run = null; this.save(); return; }
    this.busy = true;
    try {
      const N = `/2.2/networks/${r.nid}`;
      let u = null, eeros = null;
      try {
        [u, eeros] = await Promise.all([this.client.request('GET', `${N}/updates`), this.client.request('GET', `${N}/eeros`)]);
      } catch { /* eero unreachable: usually the gateway restarting */ }
      const now = this.now();
      r.polledAt = now;
      const all = list(eeros);
      if (!eeros) {
        r.unreachable = true;
        for (const e of r.eeros) if (e.phase !== 'updated' && e.phase !== 'restarting') { e.phase = 'restarting'; e.since = now; }
      } else {
        r.unreachable = false;
        r.target = r.target ?? u?.target_firmware ?? u?.update_to_firmware ?? null;
        if (!r.eeros.length) r.eeros = rowsFor(all, r.target, now); // eero couldn't list them when it started
        for (const e of r.eeros) {
          const live = all.find((x) => idOf(x) === e.id);
          const p = phaseOf(live, r.target);
          if (p !== e.phase) { e.phase = p; e.since = now; }
          if (live?.os_version) e.version = live.os_version;
        }
      }
      if (r.eeros.some((e) => e.phase !== 'updated')) r.sawWork = true;
      const elapsed = now - r.startedAt;
      const done = r.eeros.length > 0 && r.eeros.every((e) => e.phase === 'updated');
      // eero lists eeros that didn't finish under last_user_update; only a list for this update counts.
      const lu = u?.last_user_update;
      const incomplete = Date.parse(lu?.last_update_started ?? '') >= r.startedAt - 60_000 ? list(lu?.incomplete_eeros).length + list(lu?.unresponsive_eeros).length : 0;
      const timedOut = elapsed > Math.max(MIN_TIMEOUT_MS, r.expectedSecs * 2500);
      const eeroGaveUp = incomplete > 0 && elapsed > r.expectedSecs * 1000 && !r.eeros.some((e) => e.phase === 'restarting');
      // An update eero started by itself that was already over (or never needed doing): nothing to say.
      if (done && r.source === 'eero' && !r.sawWork) { this.run = null; this.save(); return; }
      if (done) this.finish('done', now);
      else if (timedOut || eeroGaveUp) this.finish('partial', now);
      else { this.save(); this.arm(); }
    } finally { this.busy = false; }
  }

  finish(result, now) {
    const r = this.run;
    r.finishedAt = now;
    r.result = result;
    r.tookSecs = Math.max(1, Math.round((now - r.startedAt) / 1000));
    const ver = shortVer(r.target) || 'the new version';
    const n = r.eeros.length;
    if (result === 'done') {
      const mins = Math.max(1, Math.round(r.tookSecs / 60));
      this.notify('update', 'eeroOS update finished', `${n === 1 ? 'Your eero is' : n === 2 ? 'Both eeros are' : `All ${n} eeros are`} on ${ver}. It took ${mins} min.`, 'updates');
    } else {
      for (const e of r.eeros) if (e.phase !== 'updated') e.phase = 'stuck';
      const left = r.eeros.filter((e) => e.phase === 'stuck').map((e) => e.name);
      const who = left.length === 1 ? left[0] : left.length === 2 ? `${left[0]} and ${left[1]}` : `${left.length} eeros`;
      this.notify('update', 'eeroOS update didn’t finish', `${who} didn’t update to ${ver}. Restart ${left.length === 1 ? 'it' : 'them'} from the eeros page and eero will try again.`, 'eeros');
    }
    this.save();
  }
}

module.exports = { UpdateWatch, phaseOf, pastDurations, shortVer, FILE };
