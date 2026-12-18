'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { RestartSchedule, scheduleOf, nextTime, describe } = require('../electron/restart-schedule.cjs');

const at = (y, mo, d, h, mi = 0) => new Date(y, mo - 1, d, h, mi).getTime();
// 2026-12-20 is a Sunday.
const SUN_4AM = at(2026, 12, 20, 4);
const MIN = 60_000;

function setup({ prefs = { restartDay: '0', restartTime: '04:00', alertsEnabled: true }, eeros, busy = false, reboot } = {}) {
  let now = SUN_4AM - 10 * MIN;
  const files = {};
  const alerts = [];
  const calls = [];
  let changed = 0;
  const net = {
    eeros: eeros ?? [
      { url: '/2.2/eeros/1', location: 'Living Room', status: 'green' },
      { url: '/2.2/eeros/2', location: 'Office', status: 'green' },
    ],
  };
  const store = {
    readJson: (n, d) => (n in files ? JSON.parse(files[n]) : d),
    writeJson: (n, v) => { files[n] = JSON.stringify(v); },
    getPrefs: () => prefs,
    getToken: () => 'token',
  };
  const client = {
    request: async (method, path) => {
      calls.push(`${method} ${path}`);
      if (method === 'POST' && reboot) return reboot();
      if (method === 'GET' && net.down) throw Object.assign(new Error('offline'), { code: 'network' });
      if (method === 'GET') return net.eeros.map((e) => ({ ...e }));
      return {};
    },
  };
  const make = () => new RestartSchedule({
    client, store, getNid: async () => '777',
    notify: (title, body, page, extra) => alerts.push({ title, body, page, extra }),
    updateBusy: () => busy,
    onChange: () => {}, onNetworkChanged: () => { changed++; },
    now: () => now,
  });
  const r = make();
  return {
    r, make, alerts, calls, net, files,
    set: (t) => { now = t; },
    run: async (s = r) => { await s.doTick(); },
    changed: () => changed,
  };
}

test('reads the schedule from prefs, with safe defaults', () => {
  assert.deepStrictEqual(scheduleOf({}), { day: 'off', time: '04:00' });
  assert.deepStrictEqual(scheduleOf({ restartDay: 'daily', restartTime: '23:30' }), { day: 'daily', time: '23:30' });
  assert.deepStrictEqual(scheduleOf({ restartDay: '6', restartTime: '25:00' }), { day: 6, time: '04:00' });
  assert.deepStrictEqual(scheduleOf({ restartDay: '9' }), { day: 'off', time: '04:00' });
  assert.strictEqual(describe({ day: 0, time: '04:00' }), 'Every Sunday at 4:00 am');
  assert.strictEqual(describe({ day: 'daily', time: '13:05' }), 'Every day at 1:05 pm');
});

test('works out the next restart time', () => {
  assert.strictEqual(nextTime({ day: 'off', time: '04:00' }, SUN_4AM), null);
  assert.strictEqual(nextTime({ day: 0, time: '04:00' }, SUN_4AM - MIN), SUN_4AM);
  assert.strictEqual(nextTime({ day: 0, time: '04:00' }, SUN_4AM + MIN), at(2026, 12, 27, 4), 'just missed: a week later');
  assert.strictEqual(nextTime({ day: 'daily', time: '04:00' }, SUN_4AM + MIN), at(2026, 12, 21, 4));
  assert.strictEqual(nextTime({ day: 3, time: '02:15' }, SUN_4AM), at(2026, 12, 23, 2, 15), 'Wednesday');
});

test('warns 5 minutes before, restarts on time and says when every eero is back', async () => {
  const t = setup();
  await t.run();
  assert.strictEqual(t.alerts.length, 0, 'nothing 10 minutes before');
  t.set(SUN_4AM - 5 * MIN);
  await t.run();
  assert.strictEqual(t.alerts[0].title, 'Restarting your eeros at 4:00 am');
  assert.deepStrictEqual(t.alerts[0].extra.buttons.map((b) => b.text), ['Skip this time']);
  await t.run();
  assert.strictEqual(t.alerts.length, 1, 'warned once');

  t.set(SUN_4AM);
  await t.run();
  assert.ok(t.calls.includes('POST /2.2/networks/777/reboot'));
  assert.strictEqual(t.r.status().running, true);
  assert.strictEqual(t.r.holdsAlerts(), true, 'eero / internet alerts wait while it restarts');

  t.net.down = true; // the gateway restarting takes the internet with it
  t.set(SUN_4AM + MIN);
  await t.run();
  t.net.down = false;
  t.net.eeros[1].status = 'red';
  t.set(SUN_4AM + 2 * MIN);
  await t.run();
  assert.strictEqual(t.alerts.length, 1, 'no alert while an eero is still on its way back');
  t.net.eeros[1].status = 'green';
  t.set(SUN_4AM + 3 * MIN);
  await t.run();
  assert.strictEqual(t.alerts[1].title, 'All eeros are back online');
  assert.match(t.alerts[1].body, /took 3 min/);
  const st = t.r.status();
  assert.strictEqual(st.running, false);
  assert.strictEqual(st.history[0].result, 'ok');
  assert.strictEqual(st.next, new Date(at(2026, 12, 27, 4)).toISOString(), 'next one is a week later');
  assert.strictEqual(t.r.holdsAlerts(), true, 'alerts still wait a few minutes for devices to rejoin');
  t.set(SUN_4AM + 9 * MIN);
  assert.strictEqual(t.r.holdsAlerts(), false);
  assert.ok(t.changed() >= 2, 'open windows refresh');
});

test('Skip this time skips it, and the next one stays on', async () => {
  const t = setup();
  t.set(SUN_4AM - 5 * MIN);
  await t.run();
  t.alerts[0].extra.buttons[0].run();
  assert.strictEqual(t.r.status().skipNext, true);
  t.set(SUN_4AM);
  await t.run();
  assert.ok(!t.calls.includes('POST /2.2/networks/777/reboot'));
  assert.deepStrictEqual(t.r.status().history[0], { at: new Date(SUN_4AM).toISOString(), result: 'skipped', reason: 'You skipped it' });
  assert.strictEqual(t.r.status().next, new Date(at(2026, 12, 27, 4)).toISOString());
});

test('leaves the eeros alone while an eeroOS update is installing', async () => {
  const t = setup({ busy: true });
  t.set(SUN_4AM);
  await t.run();
  assert.ok(!t.calls.some((c) => c.startsWith('POST')));
  assert.strictEqual(t.alerts.at(-1).title, 'Skipped the scheduled restart');
  assert.strictEqual(t.r.status().history[0].reason, 'An eeroOS update was installing');
});

test('more than 30 minutes late (PC asleep) skips that one', async () => {
  const t = setup();
  t.set(SUN_4AM + 31 * MIN);
  await t.run();
  assert.ok(!t.calls.some((c) => c.startsWith('POST')));
  assert.strictEqual(t.r.status().next, new Date(at(2026, 12, 27, 4)).toISOString());
  const t2 = setup();
  t2.set(SUN_4AM + 20 * MIN);
  await t2.run();
  assert.ok(t2.calls.includes('POST /2.2/networks/777/reboot'), '20 minutes late still restarts');
});

test('never restarts twice in one day', async () => {
  const prefs = { restartDay: 'daily', restartTime: '04:00', alertsEnabled: true };
  const t = setup({ prefs });
  t.set(SUN_4AM);
  await t.run();
  t.set(SUN_4AM + 3 * MIN);
  await t.run(); // all back
  prefs.restartTime = '05:00'; // moved later the same morning
  t.set(at(2026, 12, 20, 5));
  await t.run();
  assert.strictEqual(t.calls.filter((c) => c.startsWith('POST')).length, 1);
  assert.strictEqual(t.r.status().history[0].reason, 'Already restarted today');
});

test('an eero that doesn’t come back is named after 15 minutes', async () => {
  const t = setup();
  t.set(SUN_4AM);
  await t.run();
  t.net.eeros[1].status = 'red';
  for (let m = 1; m <= 15; m++) { t.set(SUN_4AM + m * MIN); await t.run(); }
  assert.strictEqual(t.alerts.at(-1).title, 'Office eero didn’t come back');
  const h = t.r.status().history[0];
  assert.strictEqual(h.result, 'partial');
  assert.deepStrictEqual(h.missing, ['Office']);
});

test('can’t reach eero: tries again, then gives up with an alert', async () => {
  const t = setup({ reboot: () => { throw Object.assign(new Error('x'), { code: 'network' }); } });
  t.set(SUN_4AM);
  await t.run();
  assert.strictEqual(t.r.status().history.length, 0, 'still trying');
  t.set(SUN_4AM + 29 * MIN);
  await t.run();
  assert.strictEqual(t.r.status().history[0].result, 'failed');
  assert.strictEqual(t.alerts.at(-1).title, 'Couldn’t restart your eeros');
  const t2 = setup({ reboot: () => { throw Object.assign(new Error('x'), { status: 403 }); } });
  t2.set(SUN_4AM);
  await t2.run();
  assert.strictEqual(t2.r.status().history[0].reason, 'eero didn’t accept it');
});

test('a restart it was following carries on after Zero+ restarts', async () => {
  const t = setup();
  t.set(SUN_4AM);
  await t.run();
  t.net.eeros[0].status = 'red';
  t.set(SUN_4AM + MIN);
  await t.run();
  const again = t.make(); // a new process reading the saved state
  assert.strictEqual(again.status().running, true);
  t.net.eeros[0].status = 'green';
  t.set(SUN_4AM + 2 * MIN);
  await t.run(again);
  assert.strictEqual(again.status().history[0].result, 'ok');
});

test('a restart set less than 5 minutes ahead still warns first, straight away', async () => {
  const t = setup();
  t.set(SUN_4AM - 2 * MIN);
  t.r.arm();
  const wait = t.r.timer._idleTimeout;
  t.r.stop();
  assert.strictEqual(wait, 1, 'wakes now (setTimeout rounds 0 up to 1 ms), not at the restart time');
  await t.run();
  assert.strictEqual(t.alerts[0].title, 'Restarting your eeros at 4:00 am');
  t.r.arm();
  const later = t.r.timer._idleTimeout;
  t.r.stop();
  assert.strictEqual(later, 2 * MIN, 'once warned, it waits for the restart time');
});

test('off means nothing happens', async () => {
  const t = setup({ prefs: { restartDay: 'off', restartTime: '04:00' } });
  t.set(SUN_4AM);
  await t.run();
  assert.strictEqual(t.calls.length, 0);
  assert.strictEqual(t.r.status().next, null);
});
