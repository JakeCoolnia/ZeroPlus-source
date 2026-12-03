'use strict';
/**
 * Weekly summary (electron/summary.cjs) and the new alerts in the monitor: slow internet,
 * eeroOS update ready, the Monday summary notification and the eero offline log.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { weeklySummary, summaryLine, duration, weekKey } = require('../electron/summary.cjs');
const { Monitor } = require('../electron/monitor.cjs');

const H = 3600_000, D = 24 * H;
const NOW = Date.parse('2026-12-03T10:00:00Z');
const iso = (t) => new Date(t).toISOString();

test('weekly summary: outages are clipped to the week and an open one counts up to now', () => {
  const s = weeklySummary({
    now: NOW,
    outages: [
      { start: iso(NOW - 8 * D - H), end: iso(NOW - 7 * D + 30 * 60_000) }, // only 30 min fall inside the week
      { start: iso(NOW - 2 * D), end: iso(NOW - 2 * D + 10 * 60_000) },
      { start: iso(NOW - 5 * 60_000), end: null },
      { start: iso(NOW - 10 * D), end: iso(NOW - 9 * D) }, // before the week
    ],
  });
  assert.equal(s.outages.count, 3);
  assert.equal(s.outages.downtimeMs, (30 + 10 + 5) * 60_000);
  assert.equal(s.outages.longestMs, 30 * 60_000);
});

test('weekly summary: average speed against the plan, and tests under half the plan', () => {
  const speedlog = [
    { at: iso(NOW - 1 * D), down: 900, up: 40 }, { at: iso(NOW - 2 * D), down: 300, up: 20 }, { at: iso(NOW - 3 * D), down: 600, up: 30 },
    { at: iso(NOW - 9 * D), down: 10, up: 1 }, // last week
  ];
  const s = weeklySummary({ now: NOW, speedlog, planDown: 1000 });
  assert.deepEqual(s.speed, { tests: 3, avgDown: 600, avgUp: 30, pctOfPlan: 60, belowHalf: 1 });
  assert.equal(weeklySummary({ now: NOW, speedlog }).speed.pctOfPlan, null, 'no plan, no percentage');
});

test('weekly summary: new devices skip the first check, when every device was new', () => {
  const start = NOW - 20 * D;
  const timeline = { devices: {
    a: { name: 'Old TV', first: start }, b: { name: 'Fridge', first: start + 60_000 },
    c: { name: 'New phone', first: NOW - D }, d: { name: 'Last month', first: NOW - 10 * D },
  } };
  const s = weeklySummary({ now: NOW, timeline });
  assert.deepEqual(s.newDevices.map((d) => d.name), ['New phone']);
  // Zero+ installed this week: the first check's devices aren't "new".
  const fresh = weeklySummary({ now: NOW, timeline: { devices: { a: { name: 'TV', first: NOW - 3 * D }, b: { name: 'Phone', first: NOW - 3 * D + 1000 }, c: { name: 'Guest', first: NOW - D } } } });
  assert.deepEqual(fresh.newDevices.map((d) => d.name), ['Guest']);
});

test('weekly summary: eeros that went offline, longest first; not enough history yet', () => {
  const s = weeklySummary({ now: NOW, eerolog: [
    { id: '1', location: 'Office', start: iso(NOW - D), end: iso(NOW - D + 6 * 60_000) },
    { id: '2', location: 'Garage', start: iso(NOW - 2 * D), end: iso(NOW - 2 * D + 40 * 60_000) },
    { id: '1', location: 'Office', start: iso(NOW - 3 * D), end: iso(NOW - 3 * D + 4 * 60_000) },
  ] });
  assert.deepEqual(s.eeros.map((e) => [e.location, e.count, e.offlineMs / 60_000]), [['Garage', 1, 40], ['Office', 2, 10]]);
  assert.equal(s.enoughData, true);
  assert.equal(weeklySummary({ now: NOW, timeline: { devices: { a: { name: 'TV', first: NOW - 2 * H } } } }).enoughData, false);
});

test('the summary line and helpers read naturally', () => {
  assert.equal(duration(30_000), 'under a minute');
  assert.equal(duration(14 * 60_000), '14 min');
  assert.equal(duration(125 * 60_000), '2 h 5 min');
  assert.equal(weekKey(new Date('2026-12-03T10:00:00')), '2026-W49');
  assert.equal(weekKey(new Date('2027-01-01T10:00:00')), '2026-W53');
  const line = summaryLine({ outages: { count: 2, downtimeMs: 14 * 60_000 }, speed: { avgDown: 912, pctOfPlan: 91 }, newDeviceCount: 1, eeros: [{ location: 'Office', offlineMs: 6 * 60_000 }] });
  assert.equal(line, '2 internet drops (14 min) · avg 912 Mbps (91% of plan) · 1 new device · Office eero offline 6 min');
  assert.match(summaryLine({ outages: { count: 0, downtimeMs: 0 }, speed: { avgDown: null }, newDeviceCount: 0, eeros: [] }), /^No internet drops · no new devices$/);
});

// ---------- the monitor's new alerts ----------
const monitors = [];
test.afterEach(() => { for (const m of monitors.splice(0)) m.pause(); });

function setup(over = {}, { updates = { has_update: false } } = {}) {
  const files = {}; let mstate = {};
  const env = {
    prefs: { lastNetworkId: '1', alertsEnabled: true, alertInternet: true, alertEeroOffline: true, alertNewDevice: true, alertPresence: true, alertDataCap: true, alertSlowSpeed: true, slowSpeedPct: 50, alertEeroUpdate: true, weeklySummary: true, planDown: 1000, watched: [], capGB: 0, quietHours: false, quietStart: '22:00', quietEnd: '07:00', quietAllowInternet: true, speedSchedule: 0, historyDays: 90, ...over },
    devices: [{ mac: 'aa:bb:cc:00:00:01', nickname: 'Phone', connected: true, paused: false }],
    eeros: [{ url: '/e/1', location: 'Living', status: 'green' }],
    speed: { date: new Date().toISOString(), down: { value: 900, units: 'Mbps' }, up: { value: 40, units: 'Mbps' } },
    updates, notes: [], files, seenDevices: 0,
  };
  const store = {
    getToken: () => 't', getPrefs: () => ({ ...env.prefs }),
    getMonitorState: () => JSON.parse(JSON.stringify(mstate)), setMonitorState: (s) => { mstate = s; },
    getOutages: () => JSON.parse(JSON.stringify(files['outages.json'] ?? [])), setOutages: (l) => { files['outages.json'] = l; },
    readJson: (n, f) => (n in files ? JSON.parse(JSON.stringify(files[n])) : f),
    writeJson: (n, v) => { files[n] = JSON.parse(JSON.stringify(v)); },
    pruneHistory: () => {},
  };
  const client = { request: async (m, p) => {
    if (p.endsWith('/eeros')) return env.eeros;
    if (p.endsWith('/devices')) return env.devices;
    if (p.endsWith('/updates')) return env.updates;
    return { name: 'Home', health: { internet: { isp_up: true } }, speed: env.speed };
  } };
  env.mon = new Monitor({ client, store, notify: (t, b, page) => env.notes.push({ t, b, page }), onDevices: (d) => { env.seenDevices = d.length; } });
  monitors.push(env.mon);
  env.state = () => mstate;
  env.setState = (patch) => { mstate = { ...mstate, ...patch }; };
  return env;
}
const titles = (env) => env.notes.map((n) => n.t);

test('a new speed result well below the plan raises "slower than usual" once', async () => {
  const env = setup();
  await env.mon.tick(); // first check: learns the network
  env.speed = { date: new Date(Date.now() + 1000).toISOString(), down: { value: 200, units: 'Mbps' }, up: { value: 20, units: 'Mbps' } };
  await env.mon.tick();
  assert.deepEqual(titles(env), ['Internet is slower than usual']);
  assert.match(env.notes[0].b, /200 Mbps down, 20% of your 1000 Mbps plan/);
  await env.mon.tick();
  assert.equal(env.notes.length, 1, 'the same result never alerts twice');
});

test('slow internet stays quiet without a plan, above the threshold, or when switched off', async () => {
  for (const [over, down] of [[{ planDown: 0 }, 100], [{}, 600], [{ alertSlowSpeed: false }, 100], [{ slowSpeedPct: 25 }, 300]]) {
    const env = setup(over);
    await env.mon.tick();
    env.speed = { date: new Date(Date.now() + 1000).toISOString(), down: { value: down, units: 'Mbps' }, up: { value: 10, units: 'Mbps' } };
    await env.mon.tick();
    assert.equal(env.notes.length, 0, JSON.stringify({ over, down }));
  }
});

test('an eeroOS update is announced once per version, never on the very first check', async () => {
  const env = setup({}, { updates: { has_update: true, target_firmware: 'v7.9.1-12' } });
  await env.mon.tick();
  assert.equal(env.notes.length, 0, 'first check only learns about it');
  env.updates = { has_update: true, target_firmware: 'v7.10.0-3' };
  env.setState({ updateCheckedAt: 0 });
  await env.mon.tick();
  assert.deepEqual(titles(env), ['eeroOS update ready']);
  assert.match(env.notes[0].b, /eeroOS 7\.10\.0 is ready to install/);
  assert.equal(env.notes[0].page, 'updates');
  env.setState({ updateCheckedAt: 0 });
  await env.mon.tick();
  assert.equal(env.notes.length, 1, 'same version: no second alert');
  // Checked only every few hours.
  env.updates = { has_update: true, target_firmware: 'v7.11.0-1' };
  await env.mon.tick();
  assert.equal(env.notes.length, 1, 'not checked again yet');
});

test('the weekly summary arrives on Monday from 9 am, once a week, and not when it’s switched off', () => {
  const env = setup();
  env.files['speedlog.json'] = [{ at: new Date(Date.now() - 2 * D).toISOString(), down: 900, up: 40 }];
  env.files['timeline.json'] = { devices: { a: { name: 'TV', first: Date.now() - 10 * D } } };
  const state = {};
  const monday = (h) => { const d = new Date(); d.setDate(d.getDate() + ((8 - d.getDay()) % 7 || 7)); d.setHours(h, 0, 0, 0); return d; };
  assert.equal(env.mon.maybeWeeklySummary(state, env.prefs, monday(8)), false, 'before 9 am');
  assert.equal(env.mon.maybeWeeklySummary(state, env.prefs, monday(9)), true);
  assert.equal(env.notes[0].t, 'Your network last week');
  assert.equal(env.mon.maybeWeeklySummary(state, env.prefs, monday(15)), false, 'once a week');
  const tuesday = monday(10); tuesday.setDate(tuesday.getDate() + 1);
  assert.equal(env.mon.maybeWeeklySummary({}, env.prefs, tuesday), false, 'Mondays only');
  assert.equal(env.mon.maybeWeeklySummary({}, { ...env.prefs, weeklySummary: false }, monday(10)), false);
  assert.equal(env.mon.maybeWeeklySummary({}, { ...env.prefs, quietHours: true, quietStart: '08:00', quietEnd: '12:00' }, monday(10)), false, 'waits for quiet hours to end');
});

test('eeros going offline and back are logged for the summary; the device list is shared with timed pauses', async () => {
  const env = setup();
  await env.mon.tick();
  assert.equal(env.seenDevices, 1);
  env.eeros = [{ url: '/e/1', location: 'Living', status: 'red' }];
  await env.mon.tick();
  assert.equal(env.files['eerolog.json'].length, 1);
  assert.equal(env.files['eerolog.json'][0].end, null);
  env.eeros = [{ url: '/e/1', location: 'Living', status: 'green' }];
  await env.mon.tick();
  assert.ok(env.files['eerolog.json'][0].end, 'closed when it came back');
});
