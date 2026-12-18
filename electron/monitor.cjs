'use strict';
/**
 * Background monitor (main process). Every 2 minutes, while signed in, it reads the selected
 * network and raises Windows notifications for:
 *   - internet down / back up
 *   - an eero going offline / coming back
 *   - a device joining for the first time
 *   - watched devices arriving home / leaving (two reads in a row, to avoid flapping)
 *   - the monthly data allowance passing 80% and 100% (checked hourly)
 * It also keeps a log of internet outages (outages.json). When the internet is down, eero's
 * cloud can't be reached either, so an outage is recorded when eero's servers AND two public
 * sites are unreachable while the gateway eero still answers on the local network. That last
 * check keeps problems with this PC's own connection out of the log. During an outage it checks
 * every 30 seconds for a more precise end time.
 * Its memory lives in monitor.json so a restart doesn't re-announce everything, and the first
 * read only learns the network (no alerts).
 *
 * Each check also:
 *   - logs every new eero speed test result (speedlog.json), whoever started it, and starts a
 *     speed test itself when automatic tests are on and none has run for that long
 *   - records when each device is online (timeline.json, last 30 days)
 *   - reports a one-line status ("Internet is down", "1 eero offline") for the tray icon
 * Alerts respect the master switch, each alert's own switch, and quiet hours.
 */
const { execFile } = require('child_process');
const { highlights } = require('./eero-notes.cjs');
const { weeklySummary, summaryLine, weekKey } = require('./summary.cjs');

const POLL_MS = 2 * 60 * 1000;
const BATTERY_POLL_MS = 5 * 60 * 1000; // slower on a laptop running on battery
const SHARE_MS = 55 * 1000; // reuse eero/device lists the window fetched in the last minute (and the window reuses ours)
const FAST_POLL_MS = 30 * 1000;
const CAP_EVERY_MS = 60 * 60 * 1000;
const STALE_MS = 10 * 60 * 1000;
const DAY = 24 * 60 * 60 * 1000;
const TIMELINE_DAYS = 30;
const MAX_SPANS = 800; // per device; plenty for 30 days of comings and goings
const MAX_SPEED_LOG = 3000;
const UPDATE_EVERY_MS = 6 * 60 * 60 * 1000; // look for eeroOS updates four times a day
const MAX_EERO_LOG = 500;
const USAGE_EVERY_MS = 30 * 60 * 1000; // per-device daily data alerts

const list = (x) => (Array.isArray(x) ? x : Array.isArray(x?.data) ? x.data : []);
const macKey = (m) => String(m ?? '').replace(/[:-]/g, '').toLowerCase();
const nameOf = (d) => d?.nickname || d?.display_name || d?.hostname || d?.manufacturer || d?.mac || 'A device';
const online = (s) => ['green', 'online', 'connected', 'up', 'ok'].includes(String(s ?? '').toLowerCase());
const IPV4 = /^(25[0-5]|2[0-4]\d|1?\d?\d)(\.(25[0-5]|2[0-4]\d|1?\d?\d)){3}$/;

/** A speed from eero ({ value, units } or a number) in Mbps. */
function mbps(v) {
  const value = typeof v === 'number' ? v : Number(v?.value);
  if (!Number.isFinite(value)) return null;
  const units = String(v?.units ?? 'Mbps');
  return Math.round((/^g/i.test(units) ? value * 1000 : /^k/i.test(units) ? value / 1000 : value) * 10) / 10;
}

const toMinutes = (s) => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(s ?? ''));
  return m ? Math.min(23, Number(m[1])) * 60 + Math.min(59, Number(m[2])) : null;
};
/** True during quiet hours (which may run past midnight, e.g. 22:00 to 07:00). */
function inQuietHours(prefs, now = new Date()) {
  if (!prefs?.quietHours) return false;
  const a = toMinutes(prefs.quietStart), b = toMinutes(prefs.quietEnd);
  if (a === null || b === null || a === b) return false;
  const t = now.getHours() * 60 + now.getMinutes();
  return a < b ? t >= a && t < b : t >= a || t < b;
}

/** Start of the current billing month in local time, given the day it resets. */
function cycleStart(resetDay, now = new Date()) {
  const day = Math.min(Math.max(1, resetDay || 1), 28);
  const start = new Date(now.getFullYear(), now.getMonth(), day);
  if (start > now) start.setMonth(start.getMonth() - 1);
  return start;
}

/** True if any of the URLs answers within the timeout. */
async function anyReachable(urls, ms = 5000) {
  const tries = urls.map((u) => fetch(u, { method: 'GET', signal: AbortSignal.timeout(ms) }).then(() => true, () => false));
  return (await Promise.all(tries)).some(Boolean);
}

/** One ping to a local address (Windows ping). */
function ping(ip) {
  if (!IPV4.test(String(ip ?? ''))) return Promise.resolve(false);
  return new Promise((resolve) => {
    execFile('ping', process.platform === 'win32' ? ['-n', '1', '-w', '1500', ip] : ['-c', '1', '-W', '2', ip], { windowsHide: true, timeout: 5000 },
      (err, stdout) => resolve(!err && /ttl=/i.test(String(stdout))));
  });
}

/** The data alerts you set, cleaned: [{ mac (no separators, lower case), name, gb }]. */
function dataAlertRules(saved) {
  if (!Array.isArray(saved)) return [];
  const out = [];
  for (const r of saved.slice(0, 50)) {
    const mac = macKey(r?.mac);
    const gb = Number(r?.gb);
    if (mac.length === 12 && Number.isFinite(gb) && gb > 0 && gb <= 10000) out.push({ mac, name: String(r.name || 'A device').slice(0, 80), gb });
  }
  return out;
}

/** eero's per-device data breakdown → Map(mac key → bytes down + up). */
function deviceBytes(raw) {
  const num = (v) => (typeof v === 'number' ? v : typeof v?.value === 'number' ? v.value : Number(v) || 0);
  const map = new Map();
  for (const r of list(raw?.devices ?? raw)) {
    const k = macKey(r?.mac);
    if (!k) continue;
    let bytes = 0;
    if (r.download !== undefined || r.upload !== undefined) bytes = num(r.download) + num(r.upload);
    else for (const s of r.series ?? []) for (const v of s.values ?? []) bytes += num(v.value);
    map.set(k, (map.get(k) ?? 0) + bytes);
  }
  return map;
}

class Monitor {
  constructor({ client, store, notify, onStatus, onBattery, onDevices, onNetwork, record, holdAlert, releaseNotes }) {
    this.client = client;
    this.store = store;
    this.notify = notify; // (title, body, page?, extra?) => void; extra.device asks for the device buttons
    this.record = record; // ({ kind, title, body, page, quiet }) => void: the alert history
    this.releaseNotes = releaseNotes; // (manifestUrl) => eero's release notes, for the update alert
    this.holdAlert = holdAlert; // (kind) => true while an alert is expected, e.g. eeros restarting for an update
    this.onStatus = onStatus; // (problem: string | null) => void, for the tray icon
    this.onBattery = onBattery ?? (() => false); // () => boolean
    this.onDevices = onDevices; // (devices) => void, e.g. timed pauses that were resumed elsewhere
    this.onNetwork = onNetwork; // (nid, network) => void, e.g. a guest timer whose network was turned off elsewhere
    this.pendingAlerts = [];
    this.paused = false;
    this.lastPrune = 0;
    this.timer = null;
    this.fastTimer = null;
    this.lastCap = 0;
    this.running = false;
  }

  /** Checks every 2 minutes (5 on battery), starting 20 seconds after launch. */
  start() {
    if (this.started) return;
    this.started = true;
    this.schedule(20_000);
  }

  schedule(ms) {
    clearTimeout(this.timer);
    this.timer = setTimeout(async () => {
      if (!this.paused) await this.tick().catch((e) => console.warn('[monitor]', e?.message));
      if (!this.paused) this.schedule(this.interval()); // asleep: resume() picks it up again
    }, ms);
  }

  interval() {
    try { return this.onBattery() ? BATTERY_POLL_MS : POLL_MS; } catch { return POLL_MS; }
  }

  /** Battery or mains power changed: use the new rhythm from now. */
  reschedule() { if (this.started && !this.paused) this.schedule(this.interval()); }

  /** The PC is going to sleep: no checks until it wakes. */
  pause() { this.paused = true; clearTimeout(this.timer); clearTimeout(this.fastTimer); }

  /** The PC woke up: check soon (once the network is back), then carry on as usual. */
  resume(afterMs = 15_000) { this.paused = false; if (this.started) this.schedule(afterMs); }

  /**
   * Raise a network alert, unless alerts are off or it's quiet hours. `kind` is the alert's own
   * setting: internet, eero, device, presence, cap, slow, update or usage. Every alert that's switched
   * on goes into the alert history, including ones quiet hours held back (marked as such).
   * `extra` travels with the notification, e.g. { device } for a new device's Pause / Show buttons.
   */
  alert(kind, prefs, title, body, page, extra) {
    const own = { internet: 'alertInternet', eero: 'alertEeroOffline', device: 'alertNewDevice', presence: 'alertPresence', cap: 'alertDataCap', slow: 'alertSlowSpeed', update: 'alertEeroUpdate', usage: 'alertDeviceData' }[kind];
    if (!prefs.alertsEnabled || (own && !prefs[own])) return false;
    if (this.holdAlert?.(kind)) return false;
    const quiet = inQuietHours(prefs) && !(kind === 'internet' && prefs.quietAllowInternet);
    this.remember(kind, title, body, page, quiet);
    if (quiet) return false;
    if (kind === 'internet') this.notify(title, body, page, extra);
    else this.pendingAlerts.push({ title, body, page, extra });
    return true;
  }

  /** Add an alert to the history (never lets a problem there stop a check). */
  remember(kind, title, body, page, quiet = false) {
    try { this.record?.({ kind, title, body, page, quiet }); } catch (e) { console.warn('[monitor] alert history:', e?.message); }
  }

  /**
   * Send the alerts collected during a check. A burst (e.g. everything reconnecting after a
   * power cut) becomes one notification instead of a pile of them.
   */
  flushAlerts(netName = 'your network') {
    const batch = this.pendingAlerts.splice(0);
    if (batch.length <= 2) { for (const a of batch) this.notify(a.title, a.body, a.page, a.extra); return; }
    const titles = batch.map((a) => a.title);
    this.notify(`${batch.length} changes on ${netName}`, titles.slice(0, 4).join(' · ') + (titles.length > 4 ? ' …' : ''), batch.every((a) => a.page === batch[0].page) ? batch[0].page : 'overview');
  }

  async networkId(prefs) {
    if (prefs.lastNetworkId) return String(prefs.lastNetworkId);
    const acct = await this.client.request('GET', '/2.2/account');
    const url = list(acct?.networks)[0]?.url;
    return url ? url.split('/').filter(Boolean).pop() : null;
  }

  /**
   * Internet up/down bookkeeping shared by both detection paths: the outage log, the
   * "internet down / back" alert, and faster checks while an outage is open.
   */
  setInternet(state, up, detectedBy, { prefs, netName, quiet }) {
    const outages = this.store.getOutages();
    const open = outages.length && !outages[outages.length - 1].end ? outages[outages.length - 1] : null;
    const now = new Date().toISOString();
    if (!up && !open) outages.push({ start: now, end: null, detectedBy });
    if (up && open) open.end = now;
    if ((!up && !open) || (up && open)) this.store.setOutages(outages);

    if (!quiet && up !== state.internetUp) {
      this.alert('internet', prefs, up ? 'Internet is back' : 'Internet is down', up ? `${netName} is online again.` : `${netName} lost its internet connection.`, 'internet');
    }
    state.internetUp = up;

    clearTimeout(this.fastTimer);
    if (!up) this.fastTimer = setTimeout(() => { if (!this.paused) this.tick().catch(() => {}); }, FAST_POLL_MS);
  }

  /** An outage left open while Zero+ wasn't running is closed at the last time it checked. */
  closeStaleOutage(state) {
    const outages = this.store.getOutages();
    const last = outages[outages.length - 1];
    if (last && !last.end && state.lastCheck && Date.now() - state.lastCheck > STALE_MS) {
      last.end = new Date(state.lastCheck).toISOString();
      last.approx = true;
      this.store.setOutages(outages);
    }
  }

  async tick() {
    if (this.running) return;
    if (!this.store.getToken()) { this.onStatus?.(null); return; }
    const prefs = this.store.getPrefs();
    const watched = Array.isArray(prefs.watched) ? prefs.watched : [];
    this.running = true;
    let state = this.store.getMonitorState();
    const prevCheck = state.lastCheck;
    try {
      // Inside the try: if anything here throws, `running` must still be reset below,
      // or the monitor would stop for good.
      this.closeStaleOutage(state);
      const nid = await this.networkId(prefs);
      if (!nid) return;
      const N = `/2.2/networks/${nid}`;
      const share = { maxAge: SHARE_MS };
      const [net, eeros, devices] = await Promise.all([
        this.client.request('GET', N), // always fresh: this is how outages are noticed
        this.client.request('GET', `${N}/eeros`, share).then(list),
        this.client.request('GET', `${N}/devices`, share).then(list),
      ]);
      const first = state.nid !== nid || !state.seeded;
      if (first) state = { nid, seeded: true, known: [], eeros: {}, internetUp: true, presence: {}, cap: {} };
      const alerts = prefs.alertsEnabled && !first;
      const netName = net?.nickname_label || net?.name || 'your network';
      this.netName = netName;
      if (net?.gateway_ip) state.gatewayIp = net.gateway_ip;

      // Internet (eero answered, so its own view is the most reliable)
      this.setInternet(state, net?.health?.internet?.isp_up !== false, 'eero', { prefs, netName, quiet: first });

      // eeros
      for (const e of eeros) {
        const id = String(e.url ?? e.serial);
        const isUp = online(e.status);
        const was = state.eeros[id];
        if (alerts && was !== undefined && was !== isUp) {
          this.alert('eero', prefs, isUp ? `${e.location} eero is back online` : `${e.location} eero is offline`, isUp ? 'Devices can use it again.' : 'Devices nearby may lose Wi‑Fi until it reconnects.', 'eeros');
        }
        if (!first && was !== undefined && was !== isUp) this.logEero(id, e.location, isUp);
        state.eeros[id] = isUp;
      }

      // New devices
      const known = new Set(state.known);
      const fresh = devices.filter((d) => d.mac && !known.has(macKey(d.mac)));
      if (alerts && fresh.length) {
        if (fresh.length <= 3) for (const d of fresh) this.alert('device', prefs, 'New device joined', `${nameOf(d)}${d.manufacturer && d.manufacturer !== nameOf(d) ? ` (${d.manufacturer})` : ''} joined ${netName}.`, 'devices', { device: { nid, mac: d.mac, url: d.url, name: nameOf(d) } });
        else this.alert('device', prefs, `${fresh.length} new devices joined`, fresh.slice(0, 4).map(nameOf).join(', ') + '…', 'devices');
      }
      for (const d of fresh) known.add(macKey(d.mac));
      state.known = [...known];

      // Presence: change only after two reads agree, so brief drops don't alert.
      const byMac = new Map(devices.map((d) => [macKey(d.mac), d]));
      for (const w of watched) {
        const k = macKey(w.mac);
        const d = byMac.get(k);
        const home = !!d?.connected;
        const p = state.presence[k] ?? { home, pending: null };
        if (home === p.home) p.pending = null;
        else if (p.pending === home) {
          p.home = home;
          p.pending = null;
          if (!first) this.alert('presence', prefs, home ? `${w.name || nameOf(d)} is home` : `${w.name || nameOf(d)} left`, home ? `Connected to ${d?.source?.location ?? 'your network'}.` : `Disconnected from ${netName}.`, 'devices');
        } else p.pending = home;
        state.presence[k] = p;
      }
      for (const k of Object.keys(state.presence)) if (!watched.some((w) => macKey(w.mac) === k)) delete state.presence[k];

      try { this.onDevices?.(devices); } catch (err) { console.warn('[monitor] onDevices:', err?.message); }
      try { this.onNetwork?.(nid, net); } catch (err) { console.warn('[monitor] onNetwork:', err?.message); }

      // History kept on this PC: device timeline and speed results; then maybe a scheduled test.
      this.recordTimeline(devices, prevCheck);
      const result = this.recordSpeed(net, state);
      if (result && !first) this.checkSlow(result, prefs);
      await this.checkFirmware(N, state, prefs, netName, first);
      this.maybeWeeklySummary(state, prefs);
      await this.maybeSpeedTest(N, net, state, prefs);
      // Trim old outages and speed results once a day.
      if (Date.now() - this.lastPrune > 24 * 3600_000) { this.lastPrune = Date.now(); this.store.pruneHistory?.(prefs.historyDays); }

      // Data cap (hourly)
      if (prefs.capGB > 0 && prefs.alertsEnabled && prefs.alertDataCap && Date.now() - this.lastCap > CAP_EVERY_MS) {
        this.lastCap = Date.now();
        const start = cycleStart(prefs.capResetDay);
        const q = `start=${encodeURIComponent(start.toISOString())}&end=${encodeURIComponent(new Date().toISOString())}&cadence=hourly&timezone=${encodeURIComponent(net?.timezone?.value ?? '')}`;
        const usage = await this.client.request('GET', `${N}/data_usage?${q}`).catch(() => null);
        if (usage) {
          let bytes = 0;
          for (const s of usage.series ?? []) bytes += typeof s.sum === 'number' ? s.sum : (s.values ?? []).reduce((a, v) => a + (Number(v.value) || 0), 0);
          const pct = (bytes / (prefs.capGB * 1e9)) * 100;
          const cycle = start.toISOString().slice(0, 10);
          if (state.cap.cycle !== cycle) state.cap = { cycle, level: 0 };
          const level = pct >= 100 ? 100 : pct >= 80 ? 80 : 0;
          if (level > state.cap.level) {
            this.alert('cap', prefs, level >= 100 ? 'Monthly data allowance used up' : 'Data allowance 80% used', `${(bytes / 1e9).toFixed(1)} GB of ${prefs.capGB} GB used this month.`, 'internet');
            state.cap.level = level;
          }
        }
      }

      // Per-device daily data alerts (every half hour)
      await this.checkDeviceData(N, state, prefs);
    } catch (e) {
      // eero's cloud didn't answer. Work out whether the internet is down or just this PC.
      if (e?.code === 'network' || e?.status === 0) {
        const internet = await anyReachable(['https://www.google.com/generate_204', 'https://one.one.one.one/']);
        if (!internet && (await ping(state.gatewayIp))) {
          this.setInternet(state, false, 'local', { prefs, netName: 'Your network', quiet: !state.seeded });
        }
      } else {
        console.warn('[monitor]', e?.message);
      }
    } finally {
      state.lastCheck = Date.now();
      try { this.store.setMonitorState(state); } catch (e) { console.warn('[monitor] could not save state:', e?.message); }
      this.running = false;
      this.flushAlerts(this.netName);
      this.reportStatus(state);
    }
  }

  /** When each eero went offline and came back (for the weekly summary). */
  logEero(id, location, up) {
    const log = this.store.readJson('eerolog.json', []);
    const rows = Array.isArray(log) ? log : [];
    const now = new Date().toISOString();
    const open = [...rows].reverse().find((r) => r.id === id && !r.end);
    if (!up && !open) rows.push({ id, location: location || 'eero', start: now, end: null });
    else if (up && open) open.end = now;
    else return;
    this.store.writeJson('eerolog.json', rows.slice(-MAX_EERO_LOG));
  }

  /** Monday from 9 am: one short summary of the past week (once a week, not in quiet hours). */
  maybeWeeklySummary(state, prefs, now = new Date()) {
    if (!prefs.alertsEnabled || prefs.weeklySummary === false) return false;
    if (now.getDay() !== 1 || now.getHours() < 9) return false;
    const week = weekKey(now);
    if (state.summaryWeek === week || inQuietHours(prefs, now)) return false;
    const s = this.summary(prefs, now.getTime());
    state.summaryWeek = week; // also when there's too little history: try again next week
    if (!s.enoughData) return false;
    const line = summaryLine(s);
    this.remember('summary', 'Your network last week', line, 'overview');
    this.notify('Your network last week', line, 'overview');
    return true;
  }

  summary(prefs, now = Date.now()) {
    return weeklySummary({
      outages: this.store.getOutages(),
      speedlog: this.store.readJson('speedlog.json', []),
      timeline: this.store.readJson('timeline.json', { devices: {} }),
      eerolog: this.store.readJson('eerolog.json', []),
      planDown: prefs.planDown,
      now,
    });
  }

  /** One line for the tray tooltip and badge, or null when all is well. */
  reportStatus(state) {
    if (!this.onStatus) return;
    const problems = [];
    if (state.internetUp === false) problems.push('Internet is down');
    const down = Object.values(state.eeros ?? {}).filter((v) => v === false).length;
    if (down) problems.push(`${down} eero${down === 1 ? '' : 's'} offline`);
    try { this.onStatus(problems.length ? problems.join(' · ') : null); } catch { /* ignore */ }
  }

  /**
   * When each device was online: { devices: { mac: { name, first, last, spans: [[start, end|null]] } } }.
   * A gap while Zero+ wasn't running closes open spans at the last check, so it isn't shown as online.
   */
  recordTimeline(devices, prevCheck) {
    const tl = this.store.readJson('timeline.json', null) ?? { devices: {} };
    if (!tl.devices || typeof tl.devices !== 'object') tl.devices = {};
    const now = Date.now();
    const stale = !!prevCheck && now - prevCheck > STALE_MS;
    const openSpan = (e) => (e.spans.length && e.spans[e.spans.length - 1][1] === null ? e.spans[e.spans.length - 1] : null);
    const seen = new Set();
    let changed = false;
    for (const d of devices) {
      const k = macKey(d.mac);
      if (!k) continue;
      seen.add(k);
      if (!tl.devices[k]) { tl.devices[k] = { first: now, last: null, spans: [] }; changed = true; }
      const e = tl.devices[k];
      const name = nameOf(d);
      if (e.name !== name) { e.name = name; changed = true; }
      let open = openSpan(e);
      if (open && stale) { open[1] = prevCheck; e.last = prevCheck; open = null; changed = true; }
      // `last` = when it was last seen leaving; an open span means "online now".
      if (d.connected) {
        if (!open) { e.spans.push([now, null]); changed = true; }
      } else if (open) { open[1] = now; e.last = now; changed = true; }
    }
    const cutoff = now - TIMELINE_DAYS * DAY;
    for (const [k, e] of Object.entries(tl.devices)) {
      // Devices missing from eero's list: close their open span (devices in the list were handled above).
      const open = openSpan(e);
      if (open && !seen.has(k)) { open[1] = stale ? prevCheck : now; e.last = open[1]; changed = true; }
      const before = e.spans.length;
      e.spans = e.spans.filter(([, end]) => end === null || end >= cutoff).slice(-MAX_SPANS);
      if (e.spans.length !== before) changed = true;
      if (!e.spans.length && (e.last ?? e.first) < now - 3 * TIMELINE_DAYS * DAY) { delete tl.devices[k]; changed = true; }
    }
    if (changed) this.store.writeJson('timeline.json', tl);
    return changed;
  }

  /** Log eero's latest speed result once (eero's own history is short). Returns the new row, if any. */
  recordSpeed(net, state) {
    const sp = net?.speed;
    const at = sp?.date;
    if (!at || !Number.isFinite(Date.parse(at))) return null;
    const log = this.store.readJson('speedlog.json', []);
    const rows = Array.isArray(log) ? log : [];
    if (rows.slice(-20).some((r) => r.at === at)) return null;
    const scheduled = !!state.speedPendingAt && Date.parse(at) >= state.speedPendingAt - 60_000;
    if (scheduled) state.speedPendingAt = null;
    const row = { at, down: mbps(sp.down), up: mbps(sp.up), scheduled };
    rows.push(row);
    this.store.writeJson('speedlog.json', rows.slice(-MAX_SPEED_LOG));
    return row;
  }

  /** A new speed result well below the plan the user entered: say so (once per result). */
  checkSlow(row, prefs) {
    const plan = Number(prefs.planDown) || 0;
    const pct = Math.min(95, Math.max(10, Number(prefs.slowSpeedPct) || 50));
    if (plan <= 0 || row.down == null || Date.now() - Date.parse(row.at) > 6 * 3600_000) return false;
    if (row.down >= (plan * pct) / 100) return false;
    const share = Math.round((row.down / plan) * 100);
    return this.alert('slow', prefs, 'Internet is slower than usual',
      `A speed test got ${Math.round(row.down)} Mbps down, ${share}% of your ${plan} Mbps plan.`, 'internet');
  }

  /** eeroOS update ready to install: say so once per new version (checked every few hours). */
  async checkFirmware(N, state, prefs, netName, first) {
    if (Date.now() - (state.updateCheckedAt || 0) < UPDATE_EVERY_MS) return false;
    state.updateCheckedAt = Date.now();
    const u = await this.client.request('GET', `${N}/updates`, { maxAge: SHARE_MS }).catch(() => null);
    if (!u) return false;
    const ver = String(u.target_firmware ?? u.update_to_firmware ?? '').replace(/^v/, '').split('-')[0];
    if (!u.has_update || !ver) return false;
    if (state.updateSeen === ver) return false;
    state.updateSeen = ver;
    if (first) return false; // a fresh install learns what's pending without an alert
    // One line of what's new from eero's release notes, when there's more than "stability improvements".
    const notes = u.manifest_resource && this.releaseNotes ? await this.releaseNotes(u.manifest_resource).catch(() => null) : null;
    const news = highlights(notes?.target).find((l) => !/^(security, )?(performance|stability)/i.test(l));
    return this.alert('update', prefs, 'eeroOS update ready', `eeroOS ${ver} is ready to install on ${netName}.${news ? ` New: ${news.replace(/\.?$/, '.')}` : ''} Install it now or let eero do it overnight.`, 'updates');
  }

  /**
   * "Tell me when the Gaming PC uses more than 50 GB in a day" (eero Plus). Every half hour, reads
   * today's data per device (since local midnight) and alerts once per device per day when one of
   * the devices you chose passes its limit. Networks without eero Plus just get no answer: skipped.
   */
  async checkDeviceData(N, state, prefs, now = new Date()) {
    const rules = dataAlertRules(prefs.dataAlerts);
    if (!rules.length || !prefs.alertsEnabled || prefs.alertDeviceData === false) return false;
    if (now.getTime() - (state.usageCheckedAt || 0) < USAGE_EVERY_MS) return false;
    state.usageCheckedAt = now.getTime();
    const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const day = `${midnight.getFullYear()}-${String(midnight.getMonth() + 1).padStart(2, '0')}-${String(midnight.getDate()).padStart(2, '0')}`;
    if (state.usageDay !== day) { state.usageDay = day; state.usageSent = []; }
    const q = `start=${encodeURIComponent(midnight.toISOString())}&end=${encodeURIComponent(now.toISOString())}`;
    const raw = await this.client.request('GET', `${N}/data_usage/breakdown?${q}`).catch(() => null);
    if (!raw) return false;
    const used = deviceBytes(raw);
    const sent = new Set(Array.isArray(state.usageSent) ? state.usageSent : []);
    let raised = 0;
    for (const r of rules) {
      const bytes = used.get(r.mac) ?? 0;
      if (sent.has(r.mac) || bytes < r.gb * 1e9) continue;
      sent.add(r.mac);
      this.alert('usage', prefs, `${r.name} used over ${r.gb} GB today`, `${(bytes / 1e9).toFixed(1)} GB since midnight. You asked to hear when it passes ${r.gb} GB in a day.`, 'devices');
      raised++;
    }
    state.usageSent = [...sent];
    return raised > 0;
  }

  /** Start a speed test when automatic tests are on and the last result (from anyone) is old enough. */
  async maybeSpeedTest(N, net, state, prefs) {
    const hours = Number(prefs.speedSchedule) || 0;
    if (hours <= 0 || state.internetUp === false) return;
    const last = Math.max(state.speedRunAt || 0, Date.parse(net?.speed?.date) || 0);
    if (Date.now() - last < hours * 3600_000) return;
    state.speedRunAt = Date.now();
    state.speedPendingAt = Date.now();
    await this.client.request('POST', `${N}/speedtest`).catch((e) => console.warn('[monitor] speed test:', e?.message));
  }
}

module.exports = { Monitor, cycleStart, inQuietHours, mbps, anyReachable, ping, dataAlertRules, deviceBytes };
