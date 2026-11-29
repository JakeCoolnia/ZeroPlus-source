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
 */
const { execFile } = require('child_process');

const POLL_MS = 2 * 60 * 1000;
const FAST_POLL_MS = 30 * 1000;
const CAP_EVERY_MS = 60 * 60 * 1000;
const STALE_MS = 10 * 60 * 1000;

const list = (x) => (Array.isArray(x) ? x : Array.isArray(x?.data) ? x.data : []);
const macKey = (m) => String(m ?? '').replace(/[:-]/g, '').toLowerCase();
const nameOf = (d) => d?.nickname || d?.display_name || d?.hostname || d?.manufacturer || d?.mac || 'A device';
const online = (s) => ['green', 'online', 'connected', 'up', 'ok'].includes(String(s ?? '').toLowerCase());
const IPV4 = /^(25[0-5]|2[0-4]\d|1?\d?\d)(\.(25[0-5]|2[0-4]\d|1?\d?\d)){3}$/;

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

class Monitor {
  constructor({ client, store, notify }) {
    this.client = client;
    this.store = store;
    this.notify = notify; // (title, body, page?) => void
    this.timer = null;
    this.fastTimer = null;
    this.lastCap = 0;
    this.running = false;
  }

  start() {
    if (this.timer) return;
    const run = () => this.tick().catch((e) => console.warn('[monitor]', e?.message));
    setTimeout(run, 20_000);
    this.timer = setInterval(run, POLL_MS);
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

    if (!quiet && prefs.alertsEnabled && prefs.alertInternet && up !== state.internetUp) {
      this.notify(up ? 'Internet is back' : 'Internet is down', up ? `${netName} is online again.` : `${netName} lost its internet connection.`, 'internet');
    }
    state.internetUp = up;

    clearTimeout(this.fastTimer);
    if (!up) this.fastTimer = setTimeout(() => this.tick().catch(() => {}), FAST_POLL_MS);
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
    if (this.running || !this.store.getToken()) return;
    const prefs = this.store.getPrefs();
    const watched = Array.isArray(prefs.watched) ? prefs.watched : [];
    this.running = true;
    let state = this.store.getMonitorState();
    try {
      // Inside the try: if anything here throws, `running` must still be reset below,
      // or the monitor would stop for good.
      this.closeStaleOutage(state);
      const nid = await this.networkId(prefs);
      if (!nid) return;
      const N = `/2.2/networks/${nid}`;
      const [net, eeros, devices] = await Promise.all([
        this.client.request('GET', N),
        this.client.request('GET', `${N}/eeros`).then(list),
        this.client.request('GET', `${N}/devices`).then(list),
      ]);
      const first = state.nid !== nid || !state.seeded;
      if (first) state = { nid, seeded: true, known: [], eeros: {}, internetUp: true, presence: {}, cap: {} };
      const alerts = prefs.alertsEnabled && !first;
      const netName = net?.nickname_label || net?.name || 'your network';
      if (net?.gateway_ip) state.gatewayIp = net.gateway_ip;

      // Internet (eero answered, so its own view is the most reliable)
      this.setInternet(state, net?.health?.internet?.isp_up !== false, 'eero', { prefs, netName, quiet: first });

      // eeros
      for (const e of eeros) {
        const id = String(e.url ?? e.serial);
        const isUp = online(e.status);
        const was = state.eeros[id];
        if (alerts && prefs.alertEeroOffline && was !== undefined && was !== isUp) {
          this.notify(isUp ? `${e.location} eero is back online` : `${e.location} eero is offline`, isUp ? 'Devices can use it again.' : 'Devices nearby may lose Wi‑Fi until it reconnects.', 'eeros');
        }
        state.eeros[id] = isUp;
      }

      // New devices
      const known = new Set(state.known);
      const fresh = devices.filter((d) => d.mac && !known.has(macKey(d.mac)));
      if (alerts && prefs.alertNewDevice && fresh.length) {
        if (fresh.length <= 3) for (const d of fresh) this.notify('New device joined', `${nameOf(d)}${d.manufacturer && d.manufacturer !== nameOf(d) ? ` (${d.manufacturer})` : ''} joined ${netName}.`, 'devices');
        else this.notify(`${fresh.length} new devices joined`, fresh.slice(0, 4).map(nameOf).join(', ') + '…', 'devices');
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
          if (!first && prefs.alertPresence) this.notify(home ? `${w.name || nameOf(d)} is home` : `${w.name || nameOf(d)} left`, home ? `Connected to ${d?.source?.location ?? 'your network'}.` : `Disconnected from ${netName}.`, 'devices');
        } else p.pending = home;
        state.presence[k] = p;
      }
      for (const k of Object.keys(state.presence)) if (!watched.some((w) => macKey(w.mac) === k)) delete state.presence[k];

      // Data cap (hourly)
      if (prefs.capGB > 0 && prefs.alertDataCap && Date.now() - this.lastCap > CAP_EVERY_MS) {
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
            this.notify(level >= 100 ? 'Monthly data allowance used up' : 'Data allowance 80% used', `${(bytes / 1e9).toFixed(1)} GB of ${prefs.capGB} GB used this month.`, 'internet');
            state.cap.level = level;
          }
        }
      }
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
    }
  }
}

module.exports = { Monitor, cycleStart };
