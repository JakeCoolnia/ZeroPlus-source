'use strict';
/**
 * Redaction for diagnostic reports and sign-in details: emails and phone numbers are hidden,
 * everything that helps debugging (dates, IPs, MACs, versions, speeds, error codes) stays.
 * Loads src/lib/redact.ts by stripping its types (Node's built-in TypeScript support).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { stripTypeScriptTypes } = require('node:module');

let lib;
const load = async () => {
  if (lib) return lib;
  const code = stripTypeScriptTypes(fs.readFileSync(path.join(__dirname, '../src/lib/redact.ts'), 'utf8'));
  lib = await import('data:text/javascript,' + encodeURIComponent(code));
  return lib;
};

test('emails are hidden', async () => {
  const { redactText } = await load();
  assert.equal(redactText('contact me@example.com or first.last+eero@mail.co.uk'), 'contact [email hidden] or [email hidden]');
});

test('international and local phone numbers are hidden', async () => {
  const { redactText } = await load();
  for (const n of ['+18133000182', '+1 (813) 300-0182', '+61 412 345 678', '+447700900123', '(555) 123-4567', '0412 345 678', '07700 900123', '813-300-0182', '021 123 4567']) {
    assert.equal(redactText(`call ${n} now`), 'call [phone hidden] now', n);
  }
});

test('debugging details are kept', async () => {
  const { redactText } = await load();
  for (const s of ['2026-12-01T07:29:39.430Z', '192.168.4.1', '10.0.0.123', 'fe80::1c2a:3bff:fe4d:5e6f', 'aa:bb:cc:dd:ee:ff', 'v1.3.2', '1.3.2', '113412320 bytes',
    '942.5 Mbps', 'HTTP 401', 'error.code.invalid · HTTP 401', '/2.2/networks/1234567/devices', 'eeroOS v7.8.1-12', 'build 26300', '12:34:56', '30/11/2026 11:10:52 PM']) {
    assert.equal(redactText(s), s, s);
  }
});

test('reports: strings are cleaned and personal fields blanked, structure kept', async () => {
  const { redactValue } = await load();
  const input = {
    network: { name: 'Womble Home', isp: 'Verizon', speed: { down: 900, up: 40 } },
    owner: { email: 'x@y.com', phone: '+18133000182', login: 'someone', name: 'Terry' },
    log: [{ path: '/2.2/login', status: 200, note: 'sent to terry@verizon.net' }],
    count: 3, ok: true, none: null,
  };
  const out = redactValue(input);
  assert.deepEqual(out.network, input.network);
  assert.deepEqual(out.owner, { email: '[hidden]', phone: '[hidden]', login: '[hidden]', name: 'Terry' });
  assert.equal(out.log[0].note, 'sent to [email hidden]');
  assert.equal(out.log[0].path, '/2.2/login');
  assert.equal(out.count, 3); assert.equal(out.ok, true); assert.equal(out.none, null);
  assert.equal(input.owner.email, 'x@y.com', 'the original is not changed');
});
