'use strict';
/**
 * Scheduled eero restart: "restart my eeros every Sunday at 4 am". Runs in Zero+'s background, so
 * it works with the window closed (Zero+ in the tray).
 *
 * Five minutes before, an alert says it's coming, with a "Skip this time" button. At the time it
 * restarts the whole network (the same request as the eeros page's Restart network), then follows
 * the eeros until every one is back online, and says how long it took, or which eero didn't come
 * back. While that runs, "eero offline", "internet down" and arrive/leave alerts wait.
 *
 * It never restarts when it shouldn't: not while an eeroOS update is installing, not more than
 * 30 minutes late (the PC was asleep or Zero+ wasn't running), and never twice in one day.
 * Its state (restart-schedule.json) survives Zero+ restarting, so a restart it's following
 * carries on.
 */

const FILE = 'restart-schedule.json';
const WARN_MS = 5 * 60_000; // the heads-up alert, this long before
const LATE_MS = 30 * 60_000; // later than this (PC asleep, Zero+ closed) and that restart is skipped
const POLL_MS = 15_000; // following the eeros while they restart
const QUIET_DOWN_MS = 2 * 60_000; // no eero seen offline after this long: eero restarted them quickly
const GIVE_UP_MS = 15 * 60_000; // an eero still offline after this didn't come back
const SETTLE_MS = 5 * 60_000; // devices take a few minutes to rejoin Wi‑Fi after the last eero is back
const RETRY_MS = 60_000; // couldn't reach eero to start it: try again in a minute (while not late)
const MAX_ARM_MS = 60 * 60_000; // re-check at least hourly (clock changes, long sleeps)
const MAX_HISTORY = 10;
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

const list = (r) => (Array.isArray(r) ? r : Array.isArray(r?.data) ? r.data : []);
const idOf = (e) => String(e?.url ?? '').split('/').filter(Boolean).pop() || String(e?.serial ?? '');
const online = (e) => e && e.heartbeat_ok !== false && e.status !== 'red' && (!e.state || /^online$/i.test(String(e.state)));
const dayKey = (t) => { const d = new Date(t); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; };
const unreachable = (e) => e?.code === 'network' || e?.status === 0 || e?.status >= 500 || e?.status === 429 || e?.status === 401;

/** The schedule from prefs: { day: 'off' | 'daily' | 0–6 (Sunday = 0), time: 'HH:MM' }. */
function scheduleOf(prefs) {
  const raw = String(prefs?.restartDay ?? 'off');
  const day = raw === 'daily' ? 'daily' : /^[0-6]$/.test(raw) ? Number(raw) : 'off';
  const time = TIME_RE.test(String(prefs?.restartTime)) ? String(prefs.restartTime) : '04:00';
  return { day, time };
}

/**
 * The next restart time (ms) at or after `from`, for a schedule, or null when it's off. Uses the
 * PC's local time, so "4 am" stays 4 am across daylight-saving changes.
 */
function nextTime(schedule, from) {
  if (schedule.day === 'off') return null;
  const [h, m] = schedule.time.split(':').map(Number);
  const base = new Date(from);
  for (let i = 0; i <= 8; i++) {
    const d = new Date(base.getFullYear(), base.getMonth(), base.getDate() + i, h, m, 0, 0);
    if (d.getTime() < from) continue;
    if (schedule.day === 'daily' || d.getDay() === schedule.day) return d.getTime();
  }
  return null;
}

/** "Sunday at 4:00 am" (or "every day at 4:00 am"), for alerts and the card. */
function describe(schedule) {
  if (schedule.day === 'off') return 'Off';
  const [h, m] = schedule.time.split(':').map(Number);
  const clock = `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`;
  return schedule.day === 'daily' ? `Every day at ${clock}` : `Every ${DAYS[schedule.day]} at ${clock}`;
}
const clockOf = (t) => { const d = new Date(t); const h = d.getHours(); return `${h % 12 || 12}:${String(d.getMinutes()).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`; };
const took = (ms) => { const s = Math.max(1, Math.round(ms / 1000)); return s < 90 ? `${s} seconds` : `${Math.round(s / 60)} min`; };

class RestartSchedule {
  /**
   * client: the eero client; store: readJson/writeJson/getPrefs/getToken; getNid(): the network id;
   * notify(title, body, page, extra): an alert (extra.buttons adds buttons; the caller handles
   * quiet hours and the alert history); updateBusy(): true while an eeroOS update runs;
   * onChange(status): tell open windows; onNetworkChanged(): the network changed.
   */
  constructor({ client, store, getNid, notify, updateBusy, onChange, onNetworkChanged, now = () => Date.now() }) {
    this.client = client;
    this.store = store;
    this.getNid = getNid;
    this.notify = notify;
    this.updateBusy = updateBusy;
    this.onChange = onChange;
    this.onNetworkChanged = onNetworkChanged;
    this.now = now;
    this.timer = null;
    this.ticking = null;
    this.state = null;
  }

  load() {
    if (!this.state) {
      const raw = this.store.readJson(FILE, {});
      const s = raw && typeof raw === 'object' ? raw : {};
      this.state = {
        handled: Number(s.handled) || 0, // the last scheduled time dealt with (done, skipped or failed)
        warned: Number(s.warned) || 0,
        skip: Number(s.skip) || 0, // a scheduled time you said to skip
        lastDay: typeof s.lastDay === 'string' ? s.lastDay : '', // the day of the last restart
        run: s.run && typeof s.run === 'object' && Number(s.run.startedAt) ? s.run : null,
        history: Array.isArray(s.history) ? s.history.filter((h) => h && typeof h === 'object').slice(0, MAX_HISTORY) : [],
      };
    }
    return this.state;
  }
  save() {
    this.store.writeJson(FILE, this.state);
    try { this.onChange?.(this.status()); } catch { /* ignore */ }
  }
  log(entry) {
    const s = this.load();
    s.history = [{ at: new Date(this.now()).toISOString(), ...entry }, ...s.history].slice(0, MAX_HISTORY);
  }
  say(title, body, extra) {
    try { this.notify?.(title, body, 'eeros', extra); } catch (e) { console.warn('[restart] alert:', e?.message); }
  }

  schedule() { return scheduleOf(this.store.getPrefs()); }
  /** The next scheduled time that hasn't been dealt with yet (a missed one up to 30 minutes late still counts). */
  due() {
    const s = this.load();
    if (this.forced && this.forced > s.handled) return this.forced;
    const from = Math.max(this.now() - LATE_MS, s.handled + 1);
    return nextTime(this.schedule(), from);
  }

  /** For the eeros page: the schedule, when it next runs, whether a restart is running, and the last few. */
  status() {
    const s = this.load();
    const sch = this.schedule();
    const next = this.due();
    return {
      day: sch.day, time: sch.time, describe: describe(sch),
      next: next ? new Date(next).toISOString() : null,
      skipNext: !!next && s.skip === next,
      running: !!s.run && !s.run.finishedAt,
      startedAt: s.run?.startedAt ? new Date(s.run.startedAt).toISOString() : null,
      history: s.history,
    };
  }

  /** While a restart runs, and for a few minutes after: eero / internet / arrive-leave alerts wait. */
  holdsAlerts() {
    const run = this.load().run;
    return !!run && (!run.finishedAt || this.now() < run.finishedAt + SETTLE_MS);
  }

  /** Skip the next scheduled restart (or stop skipping it). */
  skipNext(on = true) {
    const s = this.load();
    const next = this.due();
    if (!next) return this.status();
    s.skip = on ? next : 0;
    this.save();
    return this.status();
  }

  /** Wake at the next thing to do (or within the hour). */
  arm(afterMs) {
    clearTimeout(this.timer);
    let wait = afterMs;
    if (wait == null) {
      const s = this.load();
      const due = this.due();
      if (s.run && !s.run.finishedAt) wait = POLL_MS;
      else if (!due) wait = MAX_ARM_MS;
      else if (this.now() < due - WARN_MS) wait = due - WARN_MS - this.now();
      else if (s.warned !== due && s.skip !== due) wait = 0; // set less than 5 minutes ahead: warn now
      else wait = Math.max(0, due - this.now());
    }
    this.timer = setTimeout(() => this.tick().catch(() => {}), Math.max(0, Math.min(wait, MAX_ARM_MS)));
    this.timer.unref?.();
  }

  /** Do whatever is due now. Safe to call any time (startup, after sleep, after the schedule changes). */
  tick() {
    if (!this.ticking) this.ticking = this.doTick().catch((e) => console.warn('[restart]', e?.message)).finally(() => { this.ticking = null; this.arm(this.nextWait); this.nextWait = undefined; });
    return this.ticking;
  }

  async doTick() {
    const s = this.load();
    if (s.run && !s.run.finishedAt) return this.follow();
    const due = this.due();
    if (!due) return;
    const now = this.now();
    if (now < due - WARN_MS) return;
    if (now < due) {
      if (s.warned !== due && s.skip !== due && this.store.getToken()) {
        s.warned = due;
        this.save();
        this.say(`Restarting your eeros at ${clockOf(due)}`, 'Your Wi‑Fi and internet will drop for a few minutes while they restart.', {
          buttons: [{ text: 'Skip this time', run: () => { this.skipNext(true); this.say('Scheduled restart skipped', 'Your eeros won’t restart this time. The next one is still on.'); } }],
        });
      }
      return;
    }
    // It's time.
    const skip = (reason, tell) => {
      s.handled = due;
      this.log({ result: 'skipped', reason });
      this.save();
      if (tell) this.say('Skipped the scheduled restart', tell);
    };
    if (s.skip === due) return skip('You skipped it');
    if (!this.store.getToken()) return skip('Signed out of Zero+');
    if (this.updateBusy?.()) return skip('An eeroOS update was installing', 'An eeroOS update is installing, so Zero+ left your eeros alone. It’ll restart them at the next scheduled time.');
    if (s.lastDay === dayKey(now)) return skip('Already restarted today');
    const nid = await this.getNid().catch(() => null);
    if (!nid) return skip('Couldn’t find your network');
    try {
      const eeros = list(await this.client.request('GET', `/2.2/networks/${nid}/eeros`).catch(() => []));
      await this.client.request('POST', `/2.2/networks/${nid}/reboot`);
      s.run = { due, nid: String(nid), startedAt: now, sawDown: false, eeros: eeros.map((e) => ({ id: idOf(e), name: String(e.location || 'An eero').slice(0, 60) })) };
      s.handled = due;
      s.lastDay = dayKey(now);
      this.save();
      this.onNetworkChanged?.();
      this.nextWait = POLL_MS;
    } catch (e) {
      if (unreachable(e) && now < due + LATE_MS - RETRY_MS) { this.nextWait = RETRY_MS; return; }
      s.handled = due;
      this.log({ result: 'failed', reason: unreachable(e) ? 'Couldn’t reach eero' : 'eero didn’t accept it' });
      this.save();
      this.say('Couldn’t restart your eeros', unreachable(e) ? 'Zero+ couldn’t reach eero at the scheduled time. It’ll try again at the next one.' : 'eero didn’t accept the restart. You can restart them on the eeros page.');
    }
  }

  /** Follow a running restart until every eero is back (or one clearly isn't coming back). */
  async follow() {
    const s = this.load();
    const run = s.run;
    const now = this.now();
    let eeros = null;
    try { eeros = list(await this.client.request('GET', `/2.2/networks/${run.nid}/eeros`)); } catch { /* the gateway restarting takes the internet with it */ }
    const byId = new Map((eeros ?? []).map((e) => [idOf(e), e]));
    const down = eeros ? run.eeros.filter((x) => !online(byId.get(x.id))) : run.eeros;
    if (!eeros || down.length) run.sawDown = true;
    const elapsed = now - run.startedAt;
    const allBack = !!eeros && !down.length && (run.sawDown || elapsed >= QUIET_DOWN_MS);
    if (allBack) {
      run.finishedAt = now;
      this.log({ result: 'ok', secs: Math.round(elapsed / 1000) });
      this.save();
      this.say('All eeros are back online', `The scheduled restart took ${took(elapsed)}.`);
      this.onNetworkChanged?.();
      return;
    }
    if (elapsed >= GIVE_UP_MS) {
      run.finishedAt = now;
      const names = down.map((x) => x.name);
      this.log({ result: eeros ? 'partial' : 'failed', secs: Math.round(elapsed / 1000), missing: names.slice(0, 6) });
      this.save();
      if (!eeros) this.say('Your network didn’t come back', 'Zero+ still can’t reach eero 15 minutes after the scheduled restart. Check your eeros and modem.');
      else this.say(names.length === 1 ? `${names[0]} eero didn’t come back` : `${names.length} eeros didn’t come back`, `${names.length === 1 ? 'It’s' : `${names.slice(0, 3).join(', ')} are`} still offline 15 minutes after the scheduled restart. Check the power and cables, or restart it on the eeros page.`);
      this.onNetworkChanged?.();
      return;
    }
    this.save();
    this.nextWait = POLL_MS;
  }

  /** Tests only (test copies, see main.cjs): a scheduled restart at `t` instead of the schedule. */
  testDueAt(t) {
    this.forced = Number(t) || 0;
    this.arm();
    try { this.onChange?.(this.status()); } catch { /* ignore */ }
  }

  stop() { clearTimeout(this.timer); }
}

module.exports = { RestartSchedule, scheduleOf, nextTime, describe };
