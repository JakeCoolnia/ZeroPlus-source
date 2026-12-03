'use strict';
/**
 * Timed pause (electron/pause-timers.cjs): timers are checked, saved, resumed on time with the
 * same fallback addresses the page uses, kept when eero can't be reached or you're signed out,
 * and dropped when the device was resumed elsewhere. Fake client, store and clock.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { PauseTimers } = require('../electron/pause-timers.cjs');

const MIN = 60_000;
const DEV = ['/2.3/networks/1/devices/aa:bb:cc:00:00:01', '/2.2/networks/1/devices/aabbcc000001'];

function setup({ token = 't', respond } = {}) {
  let clock = Date.parse('2026-12-03T10:00:00Z');
  const files = {}; const calls = []; const notes = []; const changes = [];
  const store = {
    readJson: (n, f) => (n in files ? JSON.parse(JSON.stringify(files[n])) : f),
    writeJson: (n, v) => { files[n] = JSON.parse(JSON.stringify(v)); },
    getToken: () => token,
  };
  const client = { request: async (method, path, opts) => { calls.push({ method, path, body: opts?.body }); if (respond) return respond(path, calls.length); return {}; } };
  const pt = new PauseTimers({ client, store, notify: (t, b) => notes.push({ t, b }), onChange: (l) => changes.push(l.length), now: () => clock });
  return { pt, files, calls, notes, changes, advance: (ms) => { clock += ms; }, now: () => clock };
}
const err = (status, code) => Object.assign(new Error('x'), { status, code });

test('a timer is checked before it is saved', () => {
  const { pt, now } = setup();
  const ok = { kind: 'device', key: 'device:aabbcc000001', name: 'Phone', paths: DEV };
  assert.throws(() => pt.set({ ...ok, until: now() - MIN }), /future/);
  assert.throws(() => pt.set({ ...ok, until: now() + 8 * 24 * 60 * MIN }), /isn’t valid/, 'no more than a week');
  assert.throws(() => pt.set({ ...ok, paths: ['/2.2/account'], until: now() + MIN }), /isn’t valid/, 'only device or profile addresses');
  assert.throws(() => pt.set({ ...ok, paths: ['https://evil.example/2.2/networks/1/devices/x'], until: now() + MIN }), /isn’t valid/);
  assert.throws(() => pt.set({ ...ok, kind: 'eero', until: now() + MIN }), /isn’t valid/);
  const t = pt.set({ ...ok, until: now() + 60 * MIN });
  assert.equal(t.name, 'Phone');
  assert.equal(pt.list().length, 1);
  pt.stop();
});

test('a new timer for the same device replaces the old one; cancel removes it', () => {
  const { pt, now, changes } = setup();
  const base = { kind: 'device', key: 'device:aabbcc000001', name: 'Phone', paths: DEV };
  pt.set({ ...base, until: now() + 30 * MIN });
  pt.set({ ...base, until: now() + 120 * MIN });
  pt.set({ kind: 'profile', key: 'profile:9', name: 'Kids', paths: ['/2.2/networks/1/profiles/9'], until: now() + 60 * MIN });
  const list = pt.list();
  assert.equal(list.length, 2);
  assert.deepEqual(list.map((t) => t.key), ['profile:9', 'device:aabbcc000001'], 'soonest first');
  pt.cancel('profile:9');
  assert.deepEqual(pt.list().map((t) => t.key), ['device:aabbcc000001']);
  assert.ok(changes.length >= 3, 'open windows are told about each change');
  pt.stop();
});

test('when it is due, the device is resumed (falling back to the second address on 404) and you are told', async () => {
  const { pt, now, advance, calls, notes } = setup({ respond: (path) => { if (path.startsWith('/2.3')) throw err(404); return {}; } });
  pt.set({ kind: 'device', key: 'device:aabbcc000001', name: 'Phone', paths: DEV, until: now() + 60 * MIN });
  await pt.fire();
  assert.equal(calls.length, 0, 'not yet');
  advance(61 * MIN);
  await pt.fire();
  assert.deepEqual(calls.map((c) => [c.method, c.path, c.body]), [['PUT', DEV[0], { paused: false }], ['PUT', DEV[1], { paused: false }]]);
  assert.equal(pt.list().length, 0);
  assert.equal(notes[0].t, 'Phone is back online');
  pt.stop();
});

test('if eero can’t be reached, or you’re signed out, the timer is kept for later', async () => {
  const off = setup({ respond: () => { throw err(0, 'network'); } });
  off.pt.set({ kind: 'device', key: 'device:1', name: 'Phone', paths: DEV, until: off.now() + MIN });
  off.advance(2 * MIN);
  await off.pt.fire();
  assert.equal(off.pt.list().length, 1, 'kept after a network error');
  assert.equal(off.notes.length, 0);
  off.pt.stop();

  const out = setup({ token: null });
  out.pt.set({ kind: 'device', key: 'device:1', name: 'Phone', paths: DEV, until: out.now() + MIN });
  out.advance(2 * MIN);
  await out.pt.fire();
  assert.equal(out.calls.length, 0, 'nothing sent while signed out');
  assert.equal(out.pt.list().length, 1);
  out.pt.stop();
});

test('if eero refuses, the timer ends and you’re asked to resume it yourself', async () => {
  const { pt, now, advance, notes } = setup({ respond: () => { throw err(403); } });
  pt.set({ kind: 'profile', key: 'profile:9', name: 'Kids', paths: ['/2.2/networks/1/profiles/9'], until: now() + MIN });
  advance(2 * MIN);
  await pt.fire();
  assert.equal(pt.list().length, 0);
  assert.match(notes[0].t, /Couldn’t resume Kids/);
  pt.stop();
});

test('several due at once become one notification', async () => {
  const { pt, now, advance, notes } = setup();
  for (const n of ['A', 'B', 'C']) pt.set({ kind: 'device', key: `device:${n}`, name: n, paths: DEV, until: now() + MIN });
  advance(2 * MIN);
  await pt.fire();
  assert.equal(notes.length, 1);
  assert.equal(notes[0].t, '3 timed pauses ended');
  pt.stop();
});

test('a device resumed elsewhere (eero app) drops its timer; one still paused keeps it', () => {
  const { pt, now, advance } = setup();
  pt.set({ kind: 'device', key: 'device:aabbcc000001', name: 'Phone', paths: DEV, until: now() + 60 * MIN });
  pt.set({ kind: 'device', key: 'device:aabbcc000002', name: 'Laptop', paths: DEV, until: now() + 60 * MIN });
  const key = (d) => `device:${d.mac.replace(/[^0-9a-f]/gi, '').toLowerCase()}`;
  const seen = [{ mac: 'aa:bb:cc:00:00:01', paused: false }, { mac: 'aa:bb:cc:00:00:02', paused: true }];
  pt.observeDevices(seen, key);
  assert.equal(pt.list().length, 2, 'a list fetched around the time of the pause is ignored for a few minutes');
  advance(4 * 60_000);
  pt.observeDevices(seen, key);
  assert.deepEqual(pt.list().map((t) => t.name), ['Laptop']);
  pt.stop();
});

test('timers are saved, so they survive a restart', async () => {
  const a = setup();
  a.pt.set({ kind: 'device', key: 'device:1', name: 'Phone', paths: DEV, until: a.now() + 5 * MIN });
  a.pt.stop();
  const files = a.files;
  const calls = [];
  let clock = a.now() + 10 * MIN;
  const { PauseTimers: PT } = require('../electron/pause-timers.cjs');
  const store = { readJson: (n, f) => (n in files ? JSON.parse(JSON.stringify(files[n])) : f), writeJson: (n, v) => { files[n] = v; }, getToken: () => 't' };
  const b = new PT({ client: { request: async (m, p) => { calls.push(p); return {}; } }, store, notify: () => {}, now: () => clock });
  await b.fire();
  assert.equal(calls.length, 1, 'the overdue pause is resumed after the restart');
  b.stop();
});
