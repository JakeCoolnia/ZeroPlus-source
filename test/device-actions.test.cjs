'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { createDeviceActions, cleanDevice, focusTarget } = require('../electron/device-actions.cjs');

const DEV = { nid: '12345', mac: 'aa:bb:cc:dd:ee:ff', url: '/2.2/networks/12345/devices/aabbccddeeff', name: 'Galaxy-S24' };

function setup(respond) {
  const calls = [];
  const notes = [];
  const shown = [];
  let changed = 0;
  const client = { request: async (method, path, opts) => { calls.push({ method, path, body: opts?.body }); return respond(path, opts?.body); } };
  const actions = createDeviceActions({
    client,
    notify: (title, body, page, extra) => notes.push({ title, body, page, extra }),
    record: () => {},
    show: (t) => shown.push(t),
    onChanged: () => { changed++; },
  });
  return { actions, calls, notes, shown, changed: () => changed };
}
const err = (status) => Object.assign(new Error('x'), { status });

test('cleanDevice keeps only a properly described device', () => {
  assert.deepStrictEqual(cleanDevice(DEV), DEV);
  assert.strictEqual(cleanDevice({ ...DEV, nid: '12/../3' }), null);
  assert.strictEqual(cleanDevice({ ...DEV, mac: 'not-a-mac' }), null);
  assert.strictEqual(cleanDevice(null), null);
  assert.strictEqual(cleanDevice({ ...DEV, url: '/2.2/networks/1/guestnetwork' }).url, null, 'a URL that isn’t a device address is dropped');
  assert.strictEqual(cleanDevice({ ...DEV, name: '' }).name, 'The device');
});

test('a new device gets Pause it and Show device buttons', () => {
  const { actions, shown } = setup(() => ({}));
  const b = actions.buttonsFor(DEV);
  assert.deepStrictEqual(b.map((x) => x.text), ['Pause it', 'Show device']);
  b[1].run();
  assert.deepStrictEqual(shown, [focusTarget(DEV.mac)]);
  assert.deepStrictEqual(actions.buttonsFor({ mac: 'bad' }), [], 'no buttons for a device it can’t act on');
});

test('Pause it pauses with /2.3 first and confirms with an Unpause button', async () => {
  const s = setup(() => ({}));
  assert.strictEqual(await s.actions.pause(cleanDevice(DEV)), true);
  assert.deepStrictEqual(s.calls, [{ method: 'PUT', path: '/2.3/networks/12345/devices/aa:bb:cc:dd:ee:ff', body: { paused: true } }]);
  assert.strictEqual(s.notes[0].title, 'Paused Galaxy-S24');
  assert.strictEqual(s.notes[0].page, 'devices~aa:bb:cc:dd:ee:ff');
  assert.deepStrictEqual(s.notes[0].extra.buttons.map((x) => x.text), ['Unpause']);
  assert.strictEqual(s.changed(), 1);
  await s.notes[0].extra.buttons[0].run();
  assert.deepStrictEqual(s.calls[1].body, { paused: false });
  assert.strictEqual(s.notes[1].title, 'Galaxy-S24 is back online');
  assert.strictEqual(s.changed(), 2);
});

test('falls back to the device’s own address when /2.3 doesn’t exist', async () => {
  const s = setup((path) => { if (path.startsWith('/2.3/')) throw err(404); return {}; });
  assert.strictEqual(await s.actions.pause(cleanDevice(DEV)), true);
  assert.deepStrictEqual(s.calls.map((c) => c.path), ['/2.3/networks/12345/devices/aa:bb:cc:dd:ee:ff', DEV.url]);
});

test('eero refusing says so, with no Unpause button and no refresh', async () => {
  const s = setup(() => { throw err(403); });
  assert.strictEqual(await s.actions.pause(cleanDevice(DEV)), false);
  assert.strictEqual(s.calls.length, 1, 'a refusal isn’t retried at another address');
  assert.strictEqual(s.notes[0].title, 'Couldn’t pause Galaxy-S24');
  assert.strictEqual(s.notes[0].extra, undefined);
  assert.strictEqual(s.changed(), 0);
});
