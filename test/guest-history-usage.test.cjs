'use strict';
/**
 * 1.4.3's background parts: the guest Wi-Fi timer (electron/pause-timers.cjs), the alert history
 * (electron/alert-log.cjs), and per-device daily data alerts plus recording alerts
 * (electron/monitor.cjs). Fake client, store and clock: nothing touches the network or disk.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { PauseTimers, clean } = require('../electron/pause-timers.cjs');
const { AlertLog, MAX } = require('../electron/alert-log.cjs');
const { Monitor, dataAlertRules, deviceBytes } = require('../electron/monitor.cjs');

const MIN = 60_000;
const DAY = 24 * 60 * MIN;
const GUEST = '/2.2/networks/1/guestnetwork';

function memStore(extra = {}) {
  const files = {};
  return {
    files,
    readJson: (n, f) => (n in files ? JSON.parse(JSON.stringify(files[n])) : f),
    writeJson: (n, v) => { files[n] = JSON.parse(JSON.stringify(v)); },
    getToken: () => 't',
    ...extra,
  };
}

// ---------- Guest Wi-Fi timer ----------

function timers({ respond } = {}) {
  let clock = Date.parse('2026-12-04T10:00:00Z');
  const store = memStore();
  const calls = []; const notes = [];
  const client = { request: async (method, path, opts) => { calls.push({ method, path, opts }); if (respond) return respond(path); return {}; } };
  const pt = new PauseTimers({ client, store, notify: (t, b, page) => notes.push({ t, b, page }), now: () => clock });
  return { pt, calls, notes, store, now: () => clock, advance: (ms) => { clock += ms; } };
}

test('a guest timer may only touch the guest network, and a device timer never can', () => {
  const now = Date.now();
  const ok = clean({ kind: 'guest', key: 'guest:1', name: 'Home Guest', paths: [GUEST], until: now + 60 * MIN }, now);
  assert.equal(ok.kind, 'guest');
  assert.deepEqual(ok.paths, [GUEST]);
  assert.equal(clean({ kind: 'guest', key: 'guest:1', paths: ['/2.2/networks/1/devices/aabbcc000001'], until: now + MIN }, now), null, 'guest kind with a device address');
  assert.equal(clean({ kind: 'device', key: 'device:x', paths: [GUEST], until: now + MIN }, now), null, 'device kind with the guest address');
  assert.equal(clean({ kind: 'profile', key: 'profile:1', paths: ['/2.2/networks/1/devices/abc'], until: now + MIN }, now), null, 'profile kind with a device address');
  assert.equal(clean({ kind: 'guest', key: 'guest:1', paths: ['/2.2/networks/1/guestnetwork/password'], until: now + MIN }, now), null, 'not the password address');
  assert.equal(clean({ kind: 'guest', key: 'guest:1', paths: [GUEST], until: now + 8 * DAY }, now), null, 'at most a week ahead');
});

test('when its time is up, the guest network is turned off with the form eero expects', async () => {
  const { pt, calls, notes, advance, now } = timers();
  pt.set({ kind: 'guest', key: 'guest:1', name: 'Home Guest', paths: [GUEST], until: now() + 2 * 60 * MIN });
  advance(2 * 60 * MIN + 1000);
  await pt.fire();
  assert.equal(calls.length, 1);
  assert.equal(calls[0].method, 'PUT');
  assert.equal(calls[0].path, GUEST);
  assert.deepEqual(calls[0].opts, { body: { enabled: false }, form: true });
  assert.equal(notes.length, 1);
  assert.equal(notes[0].t, 'Guest network is off');
  assert.match(notes[0].b, /Home Guest/);
  assert.equal(notes[0].page, 'guest');
  assert.equal(pt.list().length, 0);
  pt.stop();
});

test('a guest timer is kept for later when eero can’t be reached, and reported when eero refuses', async () => {
  const down = timers({ respond: () => { throw Object.assign(new Error('x'), { code: 'network' }); } });
  down.pt.set({ kind: 'guest', key: 'guest:1', name: 'G', paths: [GUEST], until: down.now() + MIN });
  down.advance(2 * MIN);
  await down.pt.fire();
  assert.equal(down.pt.list().length, 1, 'kept');
  assert.equal(down.notes.length, 0);
  down.pt.stop();

  const refused = timers({ respond: () => { throw Object.assign(new Error('x'), { status: 400 }); } });
  refused.pt.set({ kind: 'guest', key: 'guest:1', name: 'G', paths: [GUEST], until: refused.now() + MIN });
  refused.advance(2 * MIN);
  await refused.pt.fire();
  assert.equal(refused.pt.list().length, 0);
  assert.equal(refused.notes[0].t, 'Couldn’t turn off the guest network');
  refused.pt.stop();
});

test('a guest network turned off elsewhere drops its timer (after the grace period)', () => {
  const { pt, now, advance } = timers();
  pt.set({ kind: 'guest', key: 'guest:1', name: 'G', paths: [GUEST], until: now() + 4 * 60 * MIN });
  pt.observeGuest('1', false);
  assert.equal(pt.list().length, 1, 'a reading from just before it was turned on is ignored');
  advance(4 * MIN);
  pt.observeGuest('1', true);
  assert.equal(pt.list().length, 1, 'still on: keep the timer');
  pt.observeGuest('2', false);
  assert.equal(pt.list().length, 1, 'another network: keep');
  pt.observeGuest('1', false);
  assert.equal(pt.list().length, 0);
  pt.stop();
});

test('device and profile timers still resume as before alongside a guest timer', async () => {
  const { pt, calls, notes, advance, now } = timers();
  pt.set({ kind: 'device', key: 'device:aabbcc000001', name: 'Phone', paths: ['/2.3/networks/1/devices/aa:bb:cc:00:00:01'], until: now() + MIN });
  pt.set({ kind: 'guest', key: 'guest:1', name: 'G', paths: [GUEST], until: now() + MIN });
  advance(2 * MIN);
  await pt.fire();
  const dev = calls.find((c) => c.path.includes('/devices/'));
  assert.deepEqual(dev.opts, { body: { paused: false } });
  assert.deepEqual(notes.map((n) => n.t).sort(), ['Guest network is off', 'Phone is back online']);
  pt.stop();
});

// ---------- Alert history ----------

function log() {
  let clock = Date.parse('2026-12-04T10:00:00Z');
  const store = memStore();
  const changes = [];
  const al = new AlertLog({ store, onChange: (s) => changes.push(s.items.length), now: () => clock });
  return { al, store, changes, advance: (ms) => { clock += ms; }, now: () => clock };
}

test('alerts are kept newest first, cleaned, and saved', () => {
  const { al, store, changes } = log();
  al.add({ kind: 'internet', title: 'Internet is down', body: 'Home lost its internet connection.', page: 'internet' });
  al.add({ kind: 'device', title: 'New device joined', body: 'x'.repeat(1000), page: 'javascript:alert(1)', quiet: true });
  assert.equal(al.add({ kind: 'x' }), null, 'no title, nothing recorded');
  const s = al.state();
  assert.equal(s.items.length, 2);
  assert.equal(s.items[0].title, 'New device joined');
  assert.equal(s.items[0].body.length, 400);
  assert.equal(s.items[0].page, '', 'only page names, never addresses');
  assert.equal(s.items[0].quiet, true);
  assert.equal(s.items[1].quiet, undefined);
  assert.equal(store.files['alerts.json'].items.length, 2);
  assert.deepEqual(changes, [1, 2]);
  assert.notEqual(s.items[0].id, s.items[1].id);
});

test('the history keeps at most 300 alerts and 30 days', () => {
  const { al, advance } = log();
  for (let i = 0; i < MAX + 20; i++) al.add({ kind: 'device', title: `A${i}`, page: 'devices' });
  assert.equal(al.state().items.length, MAX);
  assert.equal(al.state().items[0].title, `A${MAX + 19}`);
  advance(31 * DAY);
  al.add({ kind: 'eero', title: 'Later', page: 'eeros' });
  assert.deepEqual(al.state().items.map((a) => a.title), ['Later'], 'older than 30 days dropped');
});

test('seen and clear', () => {
  const { al, advance } = log();
  al.add({ kind: 'device', title: 'One', page: 'devices' });
  advance(1000);
  al.add({ kind: 'device', title: 'Two', page: 'devices' });
  const unseen = (s) => s.items.filter((a) => a.at > s.seenAt).length;
  assert.equal(unseen(al.state()), 2);
  advance(1000);
  assert.equal(unseen(al.markSeen()), 0);
  advance(1000);
  al.add({ kind: 'device', title: 'Three', page: 'devices' });
  assert.equal(unseen(al.state()), 1);
  advance(1000);
  const cleared = al.clear();
  assert.equal(cleared.items.length, 0);
});

test('a damaged alerts.json is read as empty, not as an error', () => {
  const store = memStore();
  store.files['alerts.json'] = { seenAt: 'x', items: [null, { title: 5 }, { title: 'ok', at: Date.now() }] };
  const al = new AlertLog({ store });
  assert.deepEqual(al.state().items.map((a) => a.title), ['ok']);
  assert.equal(al.state().seenAt, 0);
});

// ---------- Monitor: recording alerts, daily data alerts ----------

function monitor(prefs = {}, usage) {
  const recorded = []; const notes = []; const requests = [];
  const store = memStore({ getPrefs: () => ({ alertsEnabled: true, alertNewDevice: true, alertDeviceData: true, quietHours: false, ...prefs }), getMonitorState: () => ({}), setMonitorState: () => {} });
  const client = { request: async (m, p) => { requests.push(p); if (usage instanceof Error) throw usage; return usage; } };
  const mon = new Monitor({ client, store, notify: (t) => notes.push(t), record: (e) => recorded.push(e) });
  return { mon, recorded, notes, requests, prefs: store.getPrefs() };
}

test('every alert that’s switched on is recorded, including ones quiet hours held back', () => {
  // Quiet hours from an hour ago to an hour from now, whatever time the test runs.
  const hm = (d) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  const allDay = { quietHours: true, quietStart: hm(new Date(Date.now() - 60 * MIN)), quietEnd: hm(new Date(Date.now() + 60 * MIN)) };
  const { mon, recorded, notes } = monitor(allDay);
  const p = { alertsEnabled: true, alertNewDevice: true, alertInternet: true, quietAllowInternet: false, ...allDay };
  mon.alert('device', p, 'New device joined', 'x', 'devices');
  mon.alert('device', { ...p, alertNewDevice: false }, 'Switched off', 'x', 'devices');
  mon.alert('device', { ...p, alertsEnabled: false }, 'All off', 'x', 'devices');
  mon.flushAlerts();
  assert.deepEqual(recorded.map((r) => [r.title, r.quiet]), [['New device joined', true]]);
  assert.equal(notes.length, 0, 'quiet hours: no desktop notification');
  const loud = monitor({});
  loud.mon.alert('device', { alertsEnabled: true, alertNewDevice: true }, 'New device joined', 'x', 'devices');
  loud.mon.flushAlerts();
  assert.deepEqual(loud.recorded.map((r) => r.quiet), [false]);
  assert.equal(loud.notes.length, 1);
});

test('data alert rules are cleaned', () => {
  const rules = dataAlertRules([
    { mac: 'AA:BB:CC:00:00:01', name: 'Gaming PC', gb: 50 },
    { mac: 'bad', name: 'x', gb: 5 },
    { mac: 'aa:bb:cc:00:00:02', gb: 0 },
    { mac: 'aa:bb:cc:00:00:03', gb: 'lots' },
    { mac: 'aa-bb-cc-00-00-04', gb: 2.5 },
  ]);
  assert.deepEqual(rules, [{ mac: 'aabbcc000001', name: 'Gaming PC', gb: 50 }, { mac: 'aabbcc000004', name: 'A device', gb: 2.5 }]);
  assert.deepEqual(dataAlertRules(null), []);
});

test('per-device bytes come from totals or from a series', () => {
  const m = deviceBytes({ devices: [
    { mac: 'aa:bb:cc:00:00:01', download: 4e9, upload: 1e9 },
    { mac: 'aa:bb:cc:00:00:02', series: [{ type: 'download', values: [{ value: 1e9 }, { value: 2e9 }] }, { type: 'upload', values: [{ value: { value: 5e8 } }] }] },
    { nomac: true },
  ] });
  assert.equal(m.get('aabbcc000001'), 5e9);
  assert.equal(m.get('aabbcc000002'), 3.5e9);
  assert.equal(m.size, 2);
});

test('a device over its daily limit alerts once that day, again the next day', async () => {
  const usage = { devices: [{ mac: 'aa:bb:cc:00:00:01', download: 52e9, upload: 1e9 }, { mac: 'aa:bb:cc:00:00:02', download: 1e9, upload: 0 }] };
  const rules = [{ mac: 'aa:bb:cc:00:00:01', name: 'Gaming PC', gb: 50 }, { mac: 'aa:bb:cc:00:00:02', name: 'Laptop', gb: 10 }];
  const { mon, recorded, notes, requests, prefs } = monitor({ dataAlerts: rules }, usage);
  const state = {};
  const day = new Date(2026, 11, 4, 15, 0);
  assert.equal(await mon.checkDeviceData('/2.2/networks/1', state, prefs, day), true);
  mon.flushAlerts();
  assert.match(requests[0], /^\/2\.2\/networks\/1\/data_usage\/breakdown\?start=/);
  assert.equal(new Date(decodeURIComponent(/start=([^&]+)/.exec(requests[0])[1])).getHours(), 0, 'from local midnight');
  assert.deepEqual(recorded.map((r) => r.title), ['Gaming PC used over 50 GB today']);
  assert.match(recorded[0].body, /53\.0 GB since midnight/);
  assert.equal(notes.length, 1);
  // Half an hour later, same day: no repeat (and no new request before the half hour is up).
  assert.equal(await mon.checkDeviceData('/2.2/networks/1', state, prefs, new Date(day.getTime() + 10 * MIN)), false);
  assert.equal(requests.length, 1);
  assert.equal(await mon.checkDeviceData('/2.2/networks/1', state, prefs, new Date(day.getTime() + 31 * MIN)), false);
  assert.equal(requests.length, 2);
  // Next day: it can alert again.
  assert.equal(await mon.checkDeviceData('/2.2/networks/1', state, prefs, new Date(2026, 11, 5, 15, 0)), true);
  assert.equal(recorded.length, 2);
});

test('data alerts: switched off, no rules, or no eero Plus answer means no alert', async () => {
  const usage = { devices: [{ mac: 'aa:bb:cc:00:00:01', download: 99e9 }] };
  const rule = [{ mac: 'aa:bb:cc:00:00:01', name: 'PC', gb: 1 }];
  const off = monitor({ dataAlerts: rule, alertDeviceData: false }, usage);
  assert.equal(await off.mon.checkDeviceData('/n', {}, off.prefs), false);
  assert.equal(off.requests.length, 0);
  const none = monitor({ dataAlerts: [] }, usage);
  assert.equal(await none.mon.checkDeviceData('/n', {}, none.prefs), false);
  assert.equal(none.requests.length, 0);
  const noPlus = monitor({ dataAlerts: rule }, Object.assign(new Error('forbidden'), { status: 403 }));
  assert.equal(await noPlus.mon.checkDeviceData('/n', {}, noPlus.prefs), false);
  assert.equal(noPlus.recorded.length, 0);
});

test('the weekly summary goes into the history too', () => {
  const { mon, recorded, notes } = monitor({});
  mon.summary = () => ({ enoughData: true, outages: { count: 0, downtimeMs: 0, longestMs: 0 }, speed: { tests: 0, avgDown: null, pctOfPlan: null, belowHalf: 0 }, newDevices: [], newDeviceCount: 0, eeros: [] });
  const monday = new Date(2026, 11, 7, 9, 30);
  assert.equal(mon.maybeWeeklySummary({}, { alertsEnabled: true }, monday), true);
  assert.equal(recorded[0].kind, 'summary');
  assert.equal(notes.length, 1);
});
