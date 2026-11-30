// MANUAL, READ-ONLY live check of every eero endpoint Zero+ reads (plus the Live speeds trigger).
// Run it against a signed-in TEST copy started with its own ZEROPLUS_DATA_DIR and
// --remote-debugging-port=9334. It prints status codes and address shapes only, never your data.
// Usage: node test/live/read-endpoints.mjs
const list = await (await fetch('http://127.0.0.1:9334/json')).json();
const ws = new WebSocket(list.find((p) => p.type === 'page' && p.url.includes('index.html')).webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener('open', r, { once: true }));
let id = 0; const pending = new Map();
ws.addEventListener('message', (e) => { const m = JSON.parse(e.data); if (pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } });
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const run = async (x) => { const r = await send('Runtime.evaluate', { expression: `(async () => { ${x} })()`, awaitPromise: true, returnByValue: true }); return r.result?.result?.value ?? { error: r.result?.exceptionDetails?.exception?.description }; };

const result = await run(String.raw`
  const req = async (method, path) => { const r = await window.meshdeck.request(method, path); return r.ok ? { ok: true, data: r.data } : { ok: false, status: r.error.status, code: r.error.code }; };
  const shape = (p) => String(p ?? '').replace(/\/\d{3,}/g, '/{id}').replace(/[0-9a-f]{2}(:[0-9a-f]{2}){5}/gi, '{mac}').replace(/\/[A-Z0-9]{10,}(?=\/|$)/g, '/{serial}');
  const acct = await req('GET', '/2.2/account');
  const prefs = (await window.meshdeck.app.getPrefs()).data;
  const nets = (acct.data?.networks?.data ?? acct.data?.networks ?? []);
  const nid = String(prefs.lastNetworkId || (nets[0]?.url ?? '').split('/').pop());
  const N = '/2.2/networks/' + nid;
  const net = await req('GET', N);
  const eeros = await req('GET', N + '/eeros');
  const devices = await req('GET', N + '/devices');
  const profiles = await req('GET', N + '/profiles');
  const e0 = (eeros.data ?? [])[0] ?? {};
  const p0 = ((profiles.data ?? []).find(p => !p.default)) ?? {};
  const d0 = (devices.data ?? []).find(d => d.connected) ?? {};
  const end = new Date(), start = new Date(end - 24 * 3600e3);
  const q = 'start=' + encodeURIComponent(start.toISOString()) + '&end=' + encodeURIComponent(end.toISOString());
  const tz = encodeURIComponent(net.data?.timezone?.value ?? '');
  const eid = String(e0.url ?? '').split('/').pop(), pid = String(p0.url ?? '').split('/').pop();
  const reads = {
    'account': '/2.2/account', 'network': N, 'eeros': N + '/eeros', 'devices': N + '/devices', 'profiles': N + '/profiles',
    'blacklist': N + '/blacklist', 'speedtest history': N + '/speedtest', 'reservations': N + '/reservations', 'routing (forwards, pinholes)': N + '/routing',
    'members (admins)': N + '/members', 'data_usage': N + '/data_usage?' + q + '&cadence=hourly&timezone=' + tz, 'data_usage/breakdown': N + '/data_usage/breakdown?' + q,
    'wpa3_per_band': N + '/wpa3_per_band', 'fast_transition': N + '/fast_transition', 'ac_compat': N + '/ac_compat', 'power_saving/schedules': N + '/power_saving/schedules',
    'thread': N + '/thread', 'updates': N + '/updates', 'invites': N + '/invites', 'support': N + '/support', 'diagnostics': N + '/diagnostics',
    'app_events': N + '/app_events?page_size=50', 'eero firmware history': (e0.url ?? '') + '/firmware_update/history?limit=10&offset=0',
    'notifications_history': N + '/notifications_history?limit=50', 'notifications/has_unread': N + '/notifications/has_unread', 'notifications (settings)': N + '/notifications',
    'coverage scan (2.4)': '/2.4/networks/' + nid + '/placement/wifi_coverage_scan?allDevices=true', 'generation scan (2.4)': '/2.4/networks/' + nid + '/placement/wifi_generation_scan?allDevices=true',
    'placement test result (2.3)': '/2.3/networks/' + nid + '/placement_test/' + encodeURIComponent(e0.serial ?? eid),
    'usage: one eero': N + '/data_usage/eeros/' + eid + '?' + q + '&cadence=hourly&timezone=' + tz,
    'usage: one profile': pid ? N + '/data_usage/profiles/' + pid + '?' + q + '&cadence=hourly&timezone=' + tz : null,
    'usage: one device': d0.mac ? N + '/data_usage/devices/' + encodeURIComponent(String(d0.mac).replace(/[:-]/g, '').toLowerCase()) + '?' + q + '&cadence=hourly&timezone=' + tz : null,
    'advanced content filter lists': N + '/dns_policies/advanced_content_filter',
    'guest password (reference)': N + '/guestnetwork/password',
  };
  const out = {};
  for (const [name, path] of Object.entries(reads)) {
    if (!path) { out[name] = 'skipped (no item)'; continue; }
    const r = await req('GET', path);
    out[name] = r.ok ? 'OK' : (r.status + (r.code ? ' ' + r.code : ''));
    await new Promise(res => setTimeout(res, 250));
  }
  // Live speeds trigger (Devices › Live speeds): asks eero to report rates for a few seconds, changes nothing.
  const burst = await req('POST', N + '/burst_reporters');
  out['burst_reporters (live speeds)'] = burst.ok ? 'OK' : burst.status + ' ' + (burst.code ?? '');
  const res = (o) => Object.fromEntries(Object.entries(o?.resources ?? {}).map(([k, v]) => [k, shape(v)]));
  return {
    results: out,
    networkResources: res(net.data), eeroResources: res(e0), profileResources: res(p0), deviceResources: res(d0),
    deviceUrlShape: shape(d0.url), eeroUrlShape: shape(e0.url), eeroHasSerial: !!e0.serial, deviceMacHasColons: /:/.test(String(d0.mac ?? '')),
    networkThreadField: typeof net.data?.thread, guestHasResources: res(net.data?.guest_network),
  };
`);
console.log(JSON.stringify(result, null, 1));
ws.close(); process.exit(0);
