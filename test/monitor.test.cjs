'use strict';
/**
 * Background monitor tests: alerts, quiet hours, outages, the device timeline, the speed log,
 * automatic speed tests, grouped alerts, sleep/battery scheduling. Run with `npm test`.
 * Uses a fake eero client and an in-memory store, so nothing touches the network or disk.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { Monitor, inQuietHours, mbps, cycleStart } = require('../electron/monitor.cjs');

// Every monitor made in a test is stopped afterwards (an outage test leaves a 30-second recheck timer).
const monitors = [];
test.afterEach(() => { for (const m of monitors.splice(0)) m.pause(); });

function setup(over = {}) {
  const files = {}; const writes = {}; let mstate = {};
  const env = {
    prefs: { lastNetworkId: '1', alertsEnabled: true, alertInternet: true, alertEeroOffline: true, alertNewDevice: true, alertPresence: true, alertDataCap: true, watched: [], capGB: 0, quietHours: false, quietStart: '22:00', quietEnd: '07:00', quietAllowInternet: true, speedSchedule: 0, historyDays: 90, ...over },
    devices: [{ mac: 'aa:bb:cc:00:00:01', nickname: 'Phone', connected: true }, { mac: 'aa:bb:cc:00:00:02', nickname: 'Laptop', connected: false }],
    eeros: [{ url: '/e/1', location: 'Living', status: 'green' }],
    speed: { date: '2026-11-01T00:00:00Z', down: { value: 900, units: 'Mbps' }, up: { value: 40, units: 'Mbps' } },
    ispUp: true, notes: [], statuses: [], posts: [], files, writes,
  };
  const store = {
    getToken: () => 't', getPrefs: () => ({ ...env.prefs }),
    getMonitorState: () => JSON.parse(JSON.stringify(mstate)), setMonitorState: (s) => { mstate = s; },
    getOutages: () => JSON.parse(JSON.stringify(files['outages.json'] ?? [])), setOutages: (l) => { files['outages.json'] = l; },
    readJson: (n, f) => (n in files ? JSON.parse(JSON.stringify(files[n])) : f),
    writeJson: (n, v) => { files[n] = JSON.parse(JSON.stringify(v)); writes[n] = (writes[n] ?? 0) + 1; },
    pruneHistory: () => {},
  };
  const client = { request: async (m, p) => {
    if (m === 'POST') { env.posts.push(p); return {}; }
    if (p.endsWith('/eeros')) return env.eeros;
    if (p.endsWith('/devices')) return env.devices;
    return { name: 'Home', health: { internet: { isp_up: env.ispUp } }, speed: env.speed };
  } };
  env.mon = new Monitor({ client, store, notify: (t, b) => env.notes.push({ t, b }), onStatus: (s) => env.statuses.push(s) });
  monitors.push(env.mon);
  env.state = () => mstate;
  env.setState = (patch) => { mstate = { ...mstate, ...patch }; };
  return env;
}
const titles = (env) => env.notes.map((n) => n.t);

test('quiet hours, including across midnight', () => {
  const at = (h, m) => { const d = new Date(); d.setHours(h, m, 0, 0); return d; };
  const night = { quietHours: true, quietStart: '22:00', quietEnd: '07:00' };
  assert.equal(inQuietHours(night, at(23, 0)), true);
  assert.equal(inQuietHours(night, at(3, 0)), true);
  assert.equal(inQuietHours(night, at(7, 0)), false);
  assert.equal(inQuietHours(night, at(12, 0)), false);
  assert.equal(inQuietHours({ ...night, quietHours: false }, at(23, 0)), false);
  assert.equal(inQuietHours({ quietHours: true, quietStart: '09:00', quietEnd: '17:00' }, at(10, 0)), true);
});

test('speeds are converted to Mbps', () => {
  assert.equal(mbps({ value: 1.2, units: 'Gbps' }), 1200);
  assert.equal(mbps({ value: 950, units: 'Mbps' }), 950);
  assert.equal(mbps(36), 36);
  assert.equal(mbps(null), null);
});

test('billing month starts on the chosen day', () => {
  assert.equal(cycleStart(15, new Date(2026, 10, 20)).getDate(), 15);
  assert.equal(cycleStart(15, new Date(2026, 10, 10)).getMonth(), 9);
});

test('timeline records comings and goings, and writes only when something changes', async () => {
  const env = setup();
  await env.mon.tick();
  const tl = () => env.files['timeline.json'].devices;
  assert.equal(tl().aabbcc000001.spans[0][1], null, 'phone online → open span');
  assert.equal(tl().aabbcc000002.spans.length, 0, 'laptop offline → no span');
  const w = env.writes['timeline.json'];
  await env.mon.tick();
  assert.equal(env.writes['timeline.json'], w, 'nothing changed → no write');
  env.devices = [{ ...env.devices[0], connected: false }, { ...env.devices[1], connected: true }];
  await env.mon.tick();
  assert.notEqual(tl().aabbcc000001.spans[0][1], null, 'phone left → span closed');
  assert.ok(tl().aabbcc000001.last, 'last online recorded when it left');
  assert.equal(tl().aabbcc000002.spans[0][1], null, 'laptop joined → span opened');
});

test('a gap while Zero+ was closed is not shown as online', async () => {
  const env = setup();
  env.devices = [{ mac: 'aa:bb:cc:00:00:02', nickname: 'Laptop', connected: true }];
  await env.mon.tick();
  const lastCheck = Date.now() - 3600e3;
  env.setState({ lastCheck });
  await env.mon.tick();
  const spans = env.files['timeline.json'].devices.aabbcc000002.spans;
  assert.equal(spans.length, 2);
  assert.equal(spans[0][1], lastCheck);
  assert.equal(spans[1][1], null);
});

test('speed log and automatic speed tests', async () => {
  const env = setup();
  await env.mon.tick();
  assert.equal(env.files['speedlog.json'].length, 1);
  await env.mon.tick();
  assert.equal(env.files['speedlog.json'].length, 1, 'same result not logged twice');
  env.prefs.speedSchedule = 6;
  await env.mon.tick();
  assert.ok(env.posts.some((p) => p.endsWith('/speedtest')), 'test started when due');
  const n = env.posts.length;
  await env.mon.tick();
  assert.equal(env.posts.length, n, 'not started again straight away');
  env.speed = { date: new Date().toISOString(), down: { value: 1.1, units: 'Gbps' }, up: { value: 38, units: 'Mbps' } };
  await env.mon.tick();
  const last = env.files['speedlog.json'].at(-1);
  assert.equal(last.scheduled, true);
  assert.equal(last.down, 1100);
  env.setState({ speedRunAt: 0 });
  const n2 = env.posts.length;
  await env.mon.tick();
  assert.equal(env.posts.length, n2, 'skipped because eero tested recently');
});

test('tray status and internet/eero alerts', async () => {
  const env = setup();
  await env.mon.tick();
  assert.equal(env.statuses.at(-1), null);
  env.eeros = [{ url: '/e/1', location: 'Living', status: 'red' }]; env.ispUp = false;
  await env.mon.tick();
  assert.equal(env.statuses.at(-1), 'Internet is down · 1 eero offline');
  assert.ok(titles(env).includes('Internet is down'));
  assert.ok(titles(env).includes('Living eero is offline'));
});

test('quiet hours hold back alerts but can let "internet down" through', async () => {
  const now = new Date(); const hh = (d) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  const env = setup({ quietHours: true, quietStart: hh(new Date(+now - 3600e3)), quietEnd: hh(new Date(+now + 3600e3)) });
  await env.mon.tick();
  env.eeros = [{ url: '/e/1', location: 'Living', status: 'red' }]; env.ispUp = false;
  await env.mon.tick();
  assert.deepEqual(titles(env), ['Internet is down']);
  env.prefs.quietAllowInternet = false; env.ispUp = true;
  await env.mon.tick();
  assert.deepEqual(titles(env), ['Internet is down'], 'nothing new during quiet hours');
});

test('the master switch silences every alert', async () => {
  const env = setup({ alertsEnabled: false, watched: [{ mac: 'aa:bb:cc:00:00:01', name: 'Phone' }] });
  await env.mon.tick();
  for (let i = 0; i < 3; i++) { env.devices = [{ ...env.devices[0], connected: i % 2 === 0 }, env.devices[1]]; await env.mon.tick(); }
  env.devices.push({ mac: 'aa:bb:cc:00:00:09', nickname: 'New TV', connected: true });
  await env.mon.tick();
  assert.equal(env.notes.length, 0);
});

test('a burst of alerts becomes one notification; one or two stay separate', async () => {
  const env = setup();
  env.eeros = [{ url: '/e/1', location: 'Living', status: 'green' }, { url: '/e/2', location: 'Office', status: 'green' }];
  await env.mon.tick();
  env.eeros = [{ url: '/e/1', location: 'Living', status: 'red' }, { url: '/e/2', location: 'Office', status: 'red' }];
  env.devices = [...env.devices, { mac: 'aa:bb:cc:00:00:07', nickname: 'New TV', connected: true }];
  await env.mon.tick();
  assert.equal(env.notes.length, 1, 'three alerts → one grouped notification');
  assert.equal(env.notes[0].t, '3 changes on Home');
  assert.match(env.notes[0].b, /Living eero is offline · Office eero is offline · New device joined/);
  env.notes.length = 0;
  env.eeros = [{ url: '/e/1', location: 'Living', status: 'green' }, { url: '/e/2', location: 'Office', status: 'red' }];
  await env.mon.tick();
  assert.deepEqual(titles(env), ['Living eero is back online'], 'a single alert is sent as it is');
});

test('sleep pauses checks and battery slows them down', async () => {
  const env = setup();
  let battery = false;
  const mon = new Monitor({ client: { request: async () => ({}) }, store: { getToken: () => null }, notify() {}, onBattery: () => battery });
  monitors.push(mon);
  assert.equal(mon.interval(), 2 * 60 * 1000);
  battery = true;
  assert.equal(mon.interval(), 5 * 60 * 1000);
  mon.start();
  mon.pause();
  assert.equal(mon.paused, true);
  mon.resume(60_000);
  assert.equal(mon.paused, false);
  mon.pause(); // stop timers so the test exits
  void env;
});

test('the network status is always asked fresh; only the eero and device lists are shared', async () => {
  const seen = [];
  const mon = new Monitor({
    client: { request: async (m, p, o) => { seen.push({ p, maxAge: o?.maxAge ?? 0 }); return p.endsWith('/eeros') || p.endsWith('/devices') ? [] : { name: 'Home', health: { internet: { isp_up: true } } }; } },
    store: { getToken: () => 't', getPrefs: () => ({ lastNetworkId: '1', watched: [] }), getMonitorState: () => ({}), setMonitorState() {}, getOutages: () => [], setOutages() {}, readJson: (_n, f) => f, writeJson() {} },
    notify() {},
  });
  monitors.push(mon);
  await mon.tick();
  assert.equal(seen.find((s) => s.p.endsWith('/networks/1')).maxAge, 0);
  assert.ok(seen.find((s) => s.p.endsWith('/devices')).maxAge > 0);
  assert.ok(seen.find((s) => s.p.endsWith('/eeros')).maxAge > 0);
});
