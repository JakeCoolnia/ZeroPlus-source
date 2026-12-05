'use strict';
/**
 * eeroOS update progress (electron/update-watch.cjs) and eero's release notes
 * (electron/eero-notes.cjs). Fake eero client, store and clock: nothing touches a real network.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { UpdateWatch, phaseOf, pastDurations, shortVer, FILE } = require('../electron/update-watch.cjs');
const { notesAllowed, highlights } = require('../electron/eero-notes.cjs');

const MIN = 60_000;
const NID = '42';
const eeroRow = (id, over = {}) => ({ url: `/2.2/eeros/${id}`, location: `Room ${id}`, model: 'eero 6+', gateway: id === 1, status: 'green', heartbeat_ok: true, state: 'ONLINE', os_version: 'v7.6.1-12', ...over });
const HISTORY = [480, 520, 610, 700, 30, 99999].map((s, i) => ({ id: i, status: i === 3 ? 'failed' : 'completed', duration_seconds: s }));

function setup({ eeros = [eeroRow(1), eeroRow(2)], updates = { has_update: true, target_firmware: 'v7.7.0-4', last_update_started: null }, files = {} } = {}) {
  let clock = Date.parse('2026-12-05T02:00:00Z');
  const env = { eeros, updates, down: false, notes: [], changes: [], calls: [], files };
  const store = {
    readJson: (n, f) => (n in files ? JSON.parse(JSON.stringify(files[n])) : f),
    writeJson: (n, v) => { files[n] = JSON.parse(JSON.stringify(v)); },
  };
  const client = { request: async (m, p) => {
    env.calls.push(`${m} ${p}`);
    if (env.down) throw Object.assign(new Error('offline'), { status: 0 });
    if (p.endsWith('/updates')) return env.updates;
    if (p.endsWith('/eeros')) return env.eeros;
    if (p.includes('/firmware_update/history')) return { data: HISTORY };
    return {};
  } };
  env.watch = new UpdateWatch({ client, store, notify: (kind, title, body, page) => env.notes.push({ kind, title, body, page }), onChange: (s) => env.changes.push(s), now: () => clock, pollMs: 10_000 });
  env.advance = (ms) => { clock += ms; };
  env.now = () => clock;
  env.set = (i, over) => { env.eeros = env.eeros.map((e, j) => (j === i ? { ...e, ...over } : e)); };
  return env;
}

test('versions, phases and past durations', () => {
  assert.equal(shortVer('v7.7.0-4'), '7.7.0');
  assert.equal(phaseOf(eeroRow(1), 'v7.7.0-1'), 'installing');
  assert.equal(phaseOf(eeroRow(1, { os_version: 'v7.7.0-9' }), 'v7.7.0-1'), 'updated', 'build numbers don’t matter');
  assert.equal(phaseOf(eeroRow(1, { status: 'red' }), 'v7.7.0'), 'restarting');
  assert.equal(phaseOf(eeroRow(1, { heartbeat_ok: false }), 'v7.7.0'), 'restarting');
  assert.equal(phaseOf(eeroRow(1, { state: 'OFFLINE' }), 'v7.7.0'), 'restarting');
  assert.equal(phaseOf(undefined, 'v7.7.0'), 'restarting', 'missing from the list → treat as restarting');
  // Failed, too-short and absurd durations are left out.
  assert.deepEqual(pastDurations({ data: HISTORY }), { typical: 520, min: 480, max: 610 });
  assert.equal(pastDurations([]), null);
  assert.equal(pastDurations(null), null);
});

test('a run follows each eero to the new version, then says so once', async () => {
  const env = setup();
  const s = await env.watch.begin({ nid: NID });
  assert.equal(s.target, 'v7.7.0-4');
  assert.equal(s.expectedSecs, 520, 'estimate from this network’s past updates');
  assert.deepEqual(s.eeros.map((e) => e.phase), ['installing', 'installing']);
  assert.ok(env.files[FILE], 'saved, so it survives a restart');
  assert.ok(env.watch.active());

  env.set(1, { status: 'red', heartbeat_ok: false });
  env.advance(4 * MIN);
  await env.watch.poll();
  assert.deepEqual(env.watch.run.eeros.map((e) => e.phase), ['installing', 'restarting']);

  env.set(1, { status: 'green', heartbeat_ok: true, os_version: 'v7.7.0-4' });
  env.set(0, { status: 'red' });
  env.advance(2 * MIN);
  await env.watch.poll();
  assert.deepEqual(env.watch.run.eeros.map((e) => e.phase), ['restarting', 'updated']);
  assert.equal(env.notes.length, 0, 'nothing said while it runs');

  env.set(0, { status: 'green', os_version: 'v7.7.0-4' });
  env.advance(2 * MIN);
  await env.watch.poll();
  assert.equal(env.watch.run.result, 'done');
  assert.equal(env.watch.run.tookSecs, 8 * 60);
  assert.equal(env.notes.length, 1);
  assert.equal(env.notes[0].title, 'eeroOS update finished');
  assert.match(env.notes[0].body, /Both eeros are on 7\.7\.0\. It took 8 min\./);
  assert.equal(env.notes[0].page, 'updates');
  await env.watch.poll();
  assert.equal(env.notes.length, 1, 'only once');
  env.watch.stop();
});

test('eero unreachable while the gateway restarts: shown, not a failure', async () => {
  const env = setup();
  await env.watch.begin({ nid: NID });
  env.down = true;
  env.advance(5 * MIN);
  await env.watch.poll();
  assert.equal(env.watch.run.unreachable, true);
  assert.deepEqual(env.watch.run.eeros.map((e) => e.phase), ['restarting', 'restarting']);
  assert.equal(env.watch.run.finishedAt, null);
  env.down = false;
  await env.watch.poll();
  assert.equal(env.watch.run.unreachable, false);
  env.watch.stop();
});

test('an eero that never comes back on the new version: "didn’t finish", naming it', async () => {
  const env = setup();
  await env.watch.begin({ nid: NID });
  env.set(0, { os_version: 'v7.7.0-4' });
  env.set(1, { status: 'red' });
  env.advance(10 * MIN);
  await env.watch.poll();
  assert.equal(env.watch.run.finishedAt, null, 'not yet: eero is still trying');
  // eero gives up: still offered, and the eero is listed as incomplete.
  env.set(1, { status: 'green' });
  env.updates = { ...env.updates, last_user_update: { last_update_started: new Date(env.now() - 10 * MIN).toISOString(), incomplete_eeros: ['/2.2/eeros/2'], unresponsive_eeros: [] } };
  await env.watch.poll();
  assert.equal(env.watch.run.result, 'partial');
  assert.deepEqual(env.watch.run.eeros.map((e) => e.phase), ['updated', 'stuck']);
  assert.equal(env.notes[0].title, 'eeroOS update didn’t finish');
  assert.match(env.notes[0].body, /Room 2 didn’t update to 7\.7\.0\. Restart it/);
  assert.equal(env.notes[0].page, 'eeros');
  env.watch.stop();
});

test('a run that goes on far too long ends as "didn’t finish"', async () => {
  const env = setup();
  await env.watch.begin({ nid: NID });
  env.set(0, { status: 'red' });
  env.advance(24 * MIN);
  await env.watch.poll();
  assert.equal(env.watch.run.finishedAt, null);
  env.advance(2 * MIN);
  await env.watch.poll();
  assert.equal(env.watch.run.result, 'partial');
  assert.match(env.notes[0].body, /Room 1 and Room 2 didn’t update/);
  env.watch.stop();
});

test('alerts wait while it runs and for a few minutes after; dismiss hides the result', async () => {
  const env = setup();
  assert.equal(env.watch.holdsAlerts(), false);
  await env.watch.begin({ nid: NID });
  assert.equal(env.watch.holdsAlerts(), true);
  env.eeros = env.eeros.map((e) => ({ ...e, os_version: 'v7.7.0-4' }));
  env.set(0, { status: 'red' });
  await env.watch.poll();
  env.set(0, { status: 'green' });
  env.advance(MIN);
  await env.watch.poll();
  assert.equal(env.watch.run.result, 'done');
  assert.equal(env.watch.dismiss(), null);
  assert.equal(env.watch.state(), null);
  assert.equal(env.watch.holdsAlerts(), true, 'devices are still rejoining Wi‑Fi');
  env.advance(6 * MIN);
  assert.equal(env.watch.holdsAlerts(), false);
  env.watch.stop();
});

test('a running update can’t be dismissed, and starting twice keeps the one run', async () => {
  const env = setup();
  const a = await env.watch.begin({ nid: NID });
  env.advance(MIN);
  const b = await env.watch.begin({ nid: NID });
  assert.equal(a.startedAt, b.startedAt);
  assert.ok(env.watch.dismiss(), 'still running → kept');
  env.watch.stop();
});

test('noticing an update eero started by itself (overnight)', async () => {
  const env = setup();
  const started = () => new Date(env.now() - 2 * MIN).toISOString();
  // The first look learns what's there without following it.
  assert.equal(env.watch.observe(NID, { last_update_started: '2026-11-01T03:00:00Z' }, { first: true }), false);
  assert.equal(env.watch.observe(NID, { last_update_started: '2026-11-01T03:00:00Z' }), false, 'same one again');
  // An old one (more than half an hour ago) is learned quietly.
  assert.equal(env.watch.observe(NID, { last_update_started: new Date(env.now() - 2 * 3600_000).toISOString() }), false);
  assert.equal(env.watch.run, null);
  // A fresh one is followed.
  env.set(0, { status: 'red' });
  assert.equal(env.watch.observe(NID, { last_update_started: started() }), true);
  await new Promise((r) => setImmediate(r));
  await new Promise((r) => setImmediate(r));
  assert.equal(env.watch.run.source, 'eero');
  assert.equal(env.watch.run.startedAt, env.now() - 2 * MIN);
  env.watch.stop();
});

test('an update eero started that was already over says nothing', async () => {
  const env = setup({ eeros: [eeroRow(1, { os_version: 'v7.7.0-4' }), eeroRow(2, { os_version: 'v7.7.0-4' })], updates: { has_update: false, target_firmware: 'v7.7.0-4' } });
  env.watch.observe(NID, { last_update_started: new Date(env.now() - MIN).toISOString() });
  await new Promise((r) => setImmediate(r));
  await new Promise((r) => setImmediate(r));
  assert.ok(env.watch.run);
  await env.watch.poll();
  assert.equal(env.watch.run, null);
  assert.equal(env.notes.length, 0);
  env.watch.stop();
});

test('a saved run carries on after a restart; an old finished one is dropped', async () => {
  const env = setup();
  await env.watch.begin({ nid: NID });
  env.watch.stop();
  const again = new UpdateWatch({ client: { request: async () => ({}) }, store: { readJson: (n, f) => env.files[n] ?? f, writeJson() {} }, notify() {}, now: () => env.now() + MIN });
  assert.equal(again.run.nid, NID);
  const files = { [FILE]: { ...env.files[FILE], finishedAt: env.now() - 13 * 3600_000, result: 'done' } };
  const old = new UpdateWatch({ client: { request: async () => ({}) }, store: { readJson: (n, f) => files[n] ?? f, writeJson() {} }, notify() {}, now: () => env.now() });
  assert.equal(old.run, null);
  const junk = new UpdateWatch({ client: { request: async () => ({}) }, store: { readJson: () => ({ nid: 1 }), writeJson() {} }, notify() {} });
  assert.equal(junk.run, null, 'a damaged file is ignored');
});

test('a network id is required and cleaned', async () => {
  const env = setup();
  assert.equal(await env.watch.begin({ nid: '' }), null);
  await env.watch.begin({ nid: '42/../../account' });
  assert.equal(env.watch.run.nid, '42');
  assert.ok(env.calls.every((c) => !c.includes('..')));
  env.watch.stop();
});

test('release notes: only eero’s asset host (or the local fake eero server), size and memory lines left out', () => {
  assert.equal(notesAllowed('https://eeroassets.com/notes/7.7.json'), true);
  assert.equal(notesAllowed('http://eeroassets.com/notes.json'), false, 'https only');
  assert.equal(notesAllowed('https://eeroassets.com.evil.example/x.json'), false);
  assert.equal(notesAllowed('https://evil.example/eeroassets.com/x.json'), false);
  assert.equal(notesAllowed('http://127.0.0.1:9336/__assets/n.json', 'http://127.0.0.1:9336'), true);
  assert.equal(notesAllowed('http://127.0.0.1:9336/2.2/account', 'http://127.0.0.1:9336'), false);
  assert.equal(notesAllowed('http://127.0.0.1:9336/__assets/n.json'), false, 'not without a test server');
  assert.equal(notesAllowed(null), false);
  assert.deepEqual(highlights({ features: ['Faster roaming', ' ', 'Update file size: up to 175 MB', 'Impact to memory and storage: N/A', 42, 'x'.repeat(400)] }), ['Faster roaming', 'x'.repeat(300)]);
  assert.deepEqual(highlights(null), []);
});

test('a "didn’t finish" list left from an earlier update doesn’t end this one', async () => {
  const env = setup({ updates: { has_update: true, target_firmware: 'v7.7.0-4', last_user_update: { last_update_started: '2026-10-01T03:00:00Z', incomplete_eeros: ['/2.2/eeros/2'] } } });
  await env.watch.begin({ nid: NID });
  env.advance(12 * MIN);
  await env.watch.poll();
  assert.equal(env.watch.run.finishedAt, null);
  env.watch.stop();
});

test('monitor: alerts are held while an update runs; the "update ready" alert says what’s new', async () => {
  const { Monitor } = require('../electron/monitor.cjs');
  let holding = true;
  const prefs = { alertsEnabled: true, alertEeroOffline: true, alertInternet: true, alertPresence: true, alertNewDevice: true, alertEeroUpdate: true, quietHours: false };
  const mon = new Monitor({
    client: { request: async () => ({ has_update: true, target_firmware: 'v7.7.0-4', manifest_resource: 'https://eeroassets.com/n.json' }) },
    store: { getToken: () => 't' }, notify() {}, holdAlert: (kind) => holding && ['eero', 'internet', 'presence'].includes(kind),
    releaseNotes: async () => ({ target: { features: ['Security, performance, and stability improvements', 'Faster roaming between eeros', 'Update file size: up to 175 MB'] } }),
  });
  assert.equal(mon.alert('eero', prefs, 'Office eero is offline', '', 'eeros'), false);
  assert.equal(mon.alert('internet', prefs, 'Internet is down', '', 'internet'), false);
  assert.equal(mon.alert('presence', prefs, 'Phone left', '', 'devices'), false);
  assert.equal(mon.alert('device', prefs, 'New device', '', 'devices'), true, 'other alerts still go out');
  holding = false;
  assert.equal(mon.alert('eero', prefs, 'Office eero is offline', '', 'eeros'), true);
  mon.pendingAlerts = [];
  const state = {};
  assert.equal(await mon.checkFirmware('/2.2/networks/1', state, prefs, 'Home', false), true);
  assert.match(mon.pendingAlerts[0].body, /^eeroOS 7\.7\.0 is ready to install on Home\. New: Faster roaming between eeros\. Install it now/);
  mon.pause();
});

test('eeros eero couldn’t list at the start are picked up on the next check', async () => {
  const env = setup();
  env.down = true;
  await env.watch.begin({ nid: NID });
  assert.equal(env.watch.run.eeros.length, 0);
  env.down = false;
  await env.watch.poll();
  assert.equal(env.watch.run.eeros.length, 2);
  env.watch.stop();
});

test('signing out drops the run without a "didn’t finish" alert', async () => {
  const env = setup();
  await env.watch.begin({ nid: NID });
  env.watch.store.getToken = () => null;
  env.advance(30 * MIN);
  await env.watch.poll();
  assert.equal(env.watch.run, null);
  assert.equal(env.notes.length, 0);
  env.watch.stop();
});

test('the list from the update just before (minutes ago) doesn’t end the next one', async () => {
  const env = setup();
  env.updates = { ...env.updates, last_update_started: new Date(env.now()).toISOString(), last_user_update: { last_update_started: new Date(env.now() - 4 * MIN).toISOString(), incomplete_eeros: ['/2.2/eeros/2'] } };
  await env.watch.begin({ nid: NID });
  env.advance(15 * MIN);
  await env.watch.poll();
  assert.equal(env.watch.run.finishedAt, null);
  env.watch.stop();
});
