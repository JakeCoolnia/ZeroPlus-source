/**
 * Demo mode: an in-memory eero network that answers the same API paths as the
 * real cloud, so every screen (including edits and saves) can be tried
 * without signing in.
 */
import { ApiError } from './errors';

const NID = '7105263';
const DEMO_UPDATE_MS = 90_000; // a demo update takes a minute and a half (real ones about 10 minutes)
let manifestUrl = 'https://eeroassets.com/demo/eeroos-release-notes.json';
const PAST_UPDATES = [
  { to: 'v7.6.1-12', from: 'v7.6.0-30', daysAgo: 32, secs: 512, type: 'automatic' },
  { to: 'v7.6.0-30', from: 'v7.5.2-8', daysAgo: 61, secs: 547, type: 'automatic' },
  { to: 'v7.5.2-8', from: 'v7.5.1-41', daysAgo: 95, secs: 611, type: 'manual' },
  { to: 'v7.5.1-41', from: 'v7.5.0-77', daysAgo: 118, secs: 498, type: 'automatic' },
  { to: 'v7.5.0-77', from: 'v7.4.3-9', daysAgo: 150, secs: 684, type: 'automatic' },
];
const SIZE_LINE = 'Update file size: up to 175 MB compressed (600 MB installed)';
const DEMO_MANIFEST = {
  target: { title: 'eeroOS 7.7.0', os_version: 'v7.7.0', release_date: '2026-11-28T00:00:00Z', features: ['Faster roaming between eeros for phones and laptops', 'Smarter Wi‑Fi 6E channel selection', 'Security, performance, and stability improvements', SIZE_LINE, 'Impact to memory and storage: N/A'] },
  history: [
    { title: 'eeroOS 7.7.0', os_version: 'v7.7.0', release_date: '2026-11-28T00:00:00Z', features: ['Faster roaming between eeros for phones and laptops', 'Smarter Wi‑Fi 6E channel selection', 'Security, performance, and stability improvements', SIZE_LINE, 'Impact to memory and storage: N/A'] },
    { title: 'eeroOS 7.6.1', os_version: 'v7.6.1', release_date: '2026-10-30T00:00:00Z', features: ['Fixed devices occasionally dropping off 2.4 GHz', 'Performance and stability improvements', SIZE_LINE, 'Impact to memory and storage: N/A'] },
    { title: 'eeroOS 7.6.0', os_version: 'v7.6.0', release_date: '2026-10-01T00:00:00Z', features: ['Added WPA3 support for more devices', 'Improved Thread network reliability', 'Performance and stability improvements', SIZE_LINE, 'Impact to memory and storage: N/A'] },
    { title: 'eeroOS 7.5.2', os_version: 'v7.5.2', release_date: '2026-08-27T00:00:00Z', features: ['Fixed an industry-wide Linux security vulnerability', SIZE_LINE, 'Impact to memory and storage: N/A'] },
  ],
};
const N = `/2.2/networks/${NID}`;
const now = Date.now();
const ago = (min: number) => new Date(now - min * 60000).toISOString();

function seed() {
  const eeros = [
    { url: '/2.2/eeros/880101', serial: 'GGC1UC2201AB', location: 'Living Room', model: 'eero Pro 6E', model_number: 'N010001', gateway: true, status: 'green', os_version: 'v7.6.1-12', ip_address: '192.168.4.1', mac_address: 'f8:bb:bf:12:40:01', connected_clients_count: 0, mesh_quality_bars: 5, wired: true, led_on: true, led_brightness: 100, update_available: false, last_reboot: ago(60 * 24 * 11), backhaul: 'Wired · Gateway' },
    { url: '/2.2/eeros/880102', serial: 'GGC1UC2201CD', location: 'Office', model: 'eero 6+', model_number: 'K010001', gateway: false, status: 'green', os_version: 'v7.6.1-12', ip_address: '192.168.4.22', mac_address: 'f8:bb:bf:12:40:02', connected_clients_count: 0, mesh_quality_bars: 4, wired: false, led_on: true, led_brightness: 100, update_available: false, last_reboot: ago(60 * 24 * 11), backhaul: 'Wireless · 5 GHz' },
    { url: '/2.2/eeros/880103', serial: 'GGC1UC2201EF', location: 'Upstairs Hallway', model: 'eero 6+', model_number: 'K010001', gateway: false, status: 'green', os_version: 'v7.6.1-12', ip_address: '192.168.4.37', mac_address: 'f8:bb:bf:12:40:03', connected_clients_count: 0, mesh_quality_bars: 3, wired: false, led_on: false, led_brightness: 0, update_available: false, last_reboot: ago(60 * 24 * 11), backhaul: 'Wireless · 5 GHz' },
  ];

  const dev = (i: number, o: any) => ({
    url: `/2.2/networks/${NID}/devices/${o.mac.replace(/:/g, '')}`,
    ip: `192.168.4.${100 + i}`,
    connected: true,
    paused: false,
    blacklisted: false,
    wireless: true,
    is_guest: false,
    last_active: ago(Math.round(Math.random() * 3)),
    first_active: ago(60 * 24 * (20 + i)),
    usage: { down_mbps: 0, up_mbps: 0 },
    profile: null,
    ...o,
    source: { location: eeros[o.e ?? 0].location, url: eeros[o.e ?? 0].url },
  });

  const devices = [
    dev(1, { mac: '3c:22:fb:a1:00:01', nickname: "Jordan's iPhone", hostname: 'Jordans-iPhone', manufacturer: 'Apple', device_type: 'phone', e: 0, connectivity: { signal: '-48 dBm', score_bars: 5, rx_bitrate: '1201 Mbps' }, interface: { frequency: '5', frequency_unit: 'GHz' }, usage: { down_mbps: 12.4, up_mbps: 1.1 } }),
    dev(2, { mac: '3c:22:fb:a1:00:02', nickname: 'MacBook Pro', hostname: 'MBP-16', manufacturer: 'Apple', device_type: 'computer', e: 1, connectivity: { signal: '-52 dBm', score_bars: 5, rx_bitrate: '1729 Mbps' }, interface: { frequency: '6', frequency_unit: 'GHz' }, usage: { down_mbps: 48.2, up_mbps: 6.3 } }),
    dev(3, { mac: '9c:8e:cd:a1:00:03', nickname: 'Living Room TV', hostname: 'LG-webOS-TV', manufacturer: 'LG Electronics', device_type: 'tv', e: 0, wireless: false, connection_type: 'wired', connectivity: {}, interface: {}, usage: { down_mbps: 22.8, up_mbps: 0.4 } }),
    dev(4, { mac: 'b8:27:eb:a1:00:04', nickname: 'Office Desktop', hostname: 'DESKTOP-7KQ2', manufacturer: 'Intel', device_type: 'computer', e: 1, wireless: false, connection_type: 'wired', connectivity: {}, interface: {}, usage: { down_mbps: 5.7, up_mbps: 2.2 } }),
    dev(5, { mac: '44:65:0d:a1:00:05', nickname: 'Kitchen Echo', hostname: 'amazon-echo', manufacturer: 'Amazon', device_type: 'speaker', e: 0, connectivity: { signal: '-61 dBm', score_bars: 4 }, interface: { frequency: '2.4', frequency_unit: 'GHz' }, usage: { down_mbps: 0.2, up_mbps: 0.1 } }),
    dev(6, { mac: 'a4:83:e7:a1:00:06', nickname: "Riley's iPad", hostname: 'Rileys-iPad', manufacturer: 'Apple', device_type: 'tablet', e: 2, connectivity: { signal: '-67 dBm', score_bars: 3 }, interface: { frequency: '5', frequency_unit: 'GHz' }, usage: { down_mbps: 8.9, up_mbps: 0.5 } }),
    dev(7, { mac: '7c:bb:8a:a1:00:07', nickname: 'Nintendo Switch', hostname: 'NintendoSwitch', manufacturer: 'Nintendo', device_type: 'game_console', e: 2, connectivity: { signal: '-71 dBm', score_bars: 2 }, interface: { frequency: '5', frequency_unit: 'GHz' }, usage: { down_mbps: 3.1, up_mbps: 0.3 } }),
    dev(8, { mac: '18:b4:30:a1:00:08', nickname: 'Nest Thermostat', hostname: 'Nest-Thermostat', manufacturer: 'Google', device_type: 'thermostat', e: 2, connectivity: { signal: '-78 dBm', score_bars: 1 }, interface: { frequency: '2.4', frequency_unit: 'GHz' }, usage: { down_mbps: 0.01, up_mbps: 0.01 } }),
    dev(9, { mac: 'd8:3a:dd:a1:00:09', nickname: 'Front Door Camera', hostname: 'Ring-Doorbell', manufacturer: 'Ring', device_type: 'camera', e: 0, connectivity: { signal: '-74 dBm', score_bars: 2 }, interface: { frequency: '2.4', frequency_unit: 'GHz' }, usage: { down_mbps: 0.3, up_mbps: 2.9 } }),
    dev(10, { mac: '00:17:88:a1:00:10', nickname: 'Hue Bridge', hostname: 'Philips-hue', manufacturer: 'Signify', device_type: 'iot', e: 0, wireless: false, connection_type: 'wired', connectivity: {}, interface: {}, usage: { down_mbps: 0.02, up_mbps: 0.02 } }),
    dev(11, { mac: 'f0:d5:bf:a1:00:11', nickname: 'Pixel 8', hostname: 'Pixel-8', manufacturer: 'Google', device_type: 'phone', e: 1, connectivity: { signal: '-58 dBm', score_bars: 4 }, interface: { frequency: '5', frequency_unit: 'GHz' }, usage: { down_mbps: 2.4, up_mbps: 0.4 } }),
    dev(12, { mac: '64:16:66:a1:00:12', nickname: 'HP Printer', hostname: 'HPC5A9E1', manufacturer: 'HP', device_type: 'printer', e: 1, connectivity: { signal: '-63 dBm', score_bars: 3 }, interface: { frequency: '2.4', frequency_unit: 'GHz' }, usage: { down_mbps: 0, up_mbps: 0 } }),
    dev(13, { mac: '28:6c:07:a1:00:13', nickname: 'Apple Watch', hostname: 'Jordans-Watch', manufacturer: 'Apple', device_type: 'watch', e: 0, connectivity: { signal: '-66 dBm', score_bars: 3 }, interface: { frequency: '2.4', frequency_unit: 'GHz' }, usage: { down_mbps: 0.05, up_mbps: 0.02 } }),
    dev(14, { mac: '5c:aa:fd:a1:00:14', nickname: 'Bedroom Sonos', hostname: 'Sonos-One', manufacturer: 'Sonos', device_type: 'speaker', e: 2, connectivity: { signal: '-60 dBm', score_bars: 4 }, interface: { frequency: '5', frequency_unit: 'GHz' }, usage: { down_mbps: 1.4, up_mbps: 0.1 } }),
    dev(15, { mac: '8c:85:90:a1:00:15', nickname: null, hostname: 'Galaxy-S23', manufacturer: 'Samsung', device_type: 'phone', e: 0, is_guest: true, connectivity: { signal: '-57 dBm', score_bars: 4 }, interface: { frequency: '5', frequency_unit: 'GHz' }, usage: { down_mbps: 4.2, up_mbps: 0.6 } }),
    dev(16, { mac: 'ac:bc:32:a1:00:16', nickname: 'Old Kindle', hostname: 'kindle', manufacturer: 'Amazon', device_type: 'tablet', e: 2, connected: false, last_active: ago(60 * 26), connectivity: {}, interface: {} }),
    dev(17, { mac: '10:2c:6b:a1:00:17', nickname: 'Xbox Series X', hostname: 'XboxSeriesX', manufacturer: 'Microsoft', device_type: 'game_console', e: 1, connected: false, last_active: ago(60 * 5), connectivity: {}, interface: {} }),
    dev(18, { mac: 'e4:5f:01:a1:00:18', nickname: 'Raspberry Pi', hostname: 'homebridge', manufacturer: 'Raspberry Pi', device_type: 'computer', e: 0, wireless: false, connection_type: 'wired', connectivity: {}, interface: {}, usage: { down_mbps: 0.4, up_mbps: 0.3 } }),
  ];

  const profiles = [
    { url: `${N}/profiles/501`, name: 'Riley', paused: false, devices: [] as any[], filters: { block_pornographic_content: true, safe_search_enabled: true, youtube_restricted: true, block_violent_content: false, block_social_content: false, block_gaming_content: false } },
    { url: `${N}/profiles/502`, name: 'Smart Home', paused: false, devices: [] as any[], filters: {} },
    { url: `${N}/profiles/503`, name: 'Gaming', paused: true, devices: [] as any[], filters: {} },
  ];
  const assign = (pi: number, macs: string[]) => {
    for (const mac of macs) {
      const d = devices.find((x) => x.mac.endsWith(mac))!;
      d.profile = { url: profiles[pi].url, name: profiles[pi].name, paused: profiles[pi].paused };
      profiles[pi].devices.push({ url: d.url });
    }
  };
  assign(0, ['00:06', '00:07']);
  assign(1, ['00:05', '00:08', '00:09', '00:10']);
  assign(2, ['00:17']);
  devices.forEach((d) => { if (d.profile?.paused) d.paused = true; });
  eeros.forEach((e) => { e.connected_clients_count = devices.filter((d) => d.connected && d.source.url === e.url).length; });

  const speedHistory = Array.from({ length: 12 }, (_, i) => {
    const day = 11 - i;
    return {
      date: ago(60 * 24 * day + 60 * 3),
      down_mbps: Math.round(880 + Math.sin(i * 1.3) * 60 + (i % 3) * 18),
      up_mbps: Math.round(36 + Math.cos(i) * 4),
    };
  });
  const last = speedHistory[speedHistory.length - 1];

  const network = {
    url: N,
    name: 'Harbor House',
    status: 'connected',
    password: 'Juniper-orbit-maple-42',
    wpa3: true,
    band_steering: true,
    upnp: true,
    ipv6_upstream: true,
    sqm: false,
    thread: true,
    gateway_ip: '192.168.4.1',
    wan_ip: '203.0.113.48',
    ip_settings: { public_ip: '203.0.113.48', ipv6: '2001:db8:4c1a::1/56' },
    connection: { mode: 'automatic' },
    lease: { mode: 'dhcp', dhcp: { router: '192.168.4.1', mask: '255.255.252.0', start_ip: '192.168.4.2', end_ip: '192.168.7.254' } },
    geo_ip: { isp: 'Example Fiber', city: 'Portland', region: 'Oregon', countryName: 'United States' },
    timezone: { value: 'America/Los_Angeles' },
    speed: { down: { value: last.down_mbps, units: 'Mbps' }, up: { value: last.up_mbps, units: 'Mbps' }, date: last.date },
    health: { internet: { status: 'connected', isp_up: true }, eero_network: { status: 'connected' } },
    guest_network: { enabled: true, name: 'Harbor House Guest', password: 'welcome-friends-2026' },
    dns: { caching: true, mode: 'automatic', parent: { ips: ['192.168.1.1'] }, custom: { ips: [] as string[] } },
    ddns: { enabled: false, subdomain: 'harborhouse-7105' },
    temporary_flags: { hide_5g: null as any },
    premium_status: 'active',
    premium_dns: { ad_block_settings: { enabled: true, profiles: [] }, dns_policies: { block_malware: true } },
    updates: {
      has_update: true,
      target_firmware: 'v7.7.0-4',
      preferred_update_hour: 3,
      last_update_started: ago(60 * 24 * 32),
      release_notes: 'Improves roaming between eeros, adds faster Wi‑Fi 6E channel selection, and includes security fixes.',
    },
    clients: { count: devices.filter((d) => d.connected).length },
    owner: 'Jordan Avery',
  };

  const reservations = [
    { url: `${N}/reservations/1`, ip: '192.168.4.50', mac: 'e4:5f:01:a1:00:18', description: 'Homebridge (Raspberry Pi)' },
    { url: `${N}/reservations/2`, ip: '192.168.4.60', mac: '64:16:66:a1:00:12', description: 'HP Printer' },
  ];
  const forwards = [
    { url: `${N}/forwards/1`, description: 'Homebridge UI', ip: '192.168.4.50', gateway_port: 8581, client_port: 8581, protocol: 'tcp', enabled: true },
    { url: `${N}/forwards/2`, description: 'Minecraft server', ip: '192.168.4.104', gateway_port: 25565, client_port: 25565, protocol: 'both', enabled: false },
  ];
  const admins = [
    { name: 'Jordan Avery', email: 'jordan@example.com', phone: '+1 (555) 010-2233', role: 'owner' },
    { name: 'Sam Avery', email: 'sam@example.com', phone: null, role: 'admin' },
  ];
  const account: any = {
    auth: { type: 'eero' }, push_settings: { networkOffline: true, nodeOffline: false }, consents: { marketing_emails: { consented: false } }, can_transfer: true,
    name: 'Jordan Avery',
    email: { value: 'jordan@example.com', verified: true },
    phone: { value: '+15550102233', country_code: '1', verified: true },
    premium_status: 'active',
    networks: { count: 1, data: [{ url: N, name: network.name, created: ago(60 * 24 * 400), access_type: 'owner' }] },
  };
  Object.assign(network, {
    nickname_label: 'Home', auto_setup_mode: 'ZTS', nat_port_randomization: false, mlo_mode: null, power_saving: false, power_saving_schedule_enabled: false,
    proxied_nodes: { enabled: false, devices: [] }, amazon_account_linked: true, homekit: null, vlan: null, pppoe_enabled: false,
    dhcp: { mode: 'automatic', custom: { subnet_ip: '192.168.4.0', subnet_mask: '255.255.252.0', start_ip: '192.168.4.100', end_ip: '192.168.7.254' } },
    ipv6: { name_servers: { mode: 'automatic', custom: [] } },
  });
  (network.updates as any).manifest_resource = manifestUrl;
  (network.updates as any).can_update_now = true;
  eeros.forEach((e: any, i) => {
    e.radio_channel_stats = {
      band_2_4GHz: { channel: [1, 6, 11][i % 3], channel_width: 20, tx_power: 26, channel_utilization: 12 + i * 4, client_count: 2 },
      band_5GHz_full: { channel: [36, 149, 44][i % 3], channel_width: 160, tx_power: 22, channel_utilization: 6 + i * 3, client_count: 3 },
      ...(e.model.includes('6E') ? { band_6GHz: { channel: 37, channel_width: 160, tx_power: 22, channel_utilization: 2, client_count: 1 } } : {}),
    };
    e.uptime = { since_last_reboot_s: 11 * 86400 + i * 3600 };
    e.resources = { led_action: `${e.url}/led`, reboot: `${e.url}/reboot`, connections: `${e.url}/connections` };
  });
  const profilesWithDefault: any[] = profiles;
  const defaultProfile = { url: `${N}/profiles/500`, name: 'Unassigned', paused: false, default: true, devices: [], schedule: [] };
  return {
    account, network, eeros, devices, profiles: profilesWithDefault, defaultProfile, speedHistory, reservations, forwards, admins,
    wpa3: { band_2_4_ghz: 'wpa2', band_5_ghz: 'wpa2_wpa3', band_6_ghz: 'wpa3' } as any,
    ft: true, ac: false, powerSchedules: [] as any[],
    thread: { url: `${N}/thread`, enabled: true, enable_credential_syncing: true, name: 'eero-thread-demo', channel: 15, pan_id: 'beef', xpan_id: 'a1b2c3d4e5f60718', border_agent: { ip: '192.168.4.1', port: 49191 } } as any,
    invites: [] as any[], diag: { status: 'not_started' } as any,
    pinholes: [{ url: `${N}/ipv6/pinholes/9001`, device: devices[17].url, protocol: 'tcp', port: '8581' }] as any[],
    unread: true,
    notifications: [
      { uuid: 'n1', category: 'device.new', title: 'New Device', body: `A new device, ${devices[14].hostname}, has joined ${network.name}`, created_at: ago(45) },
      { uuid: 'n2', category: 'network.updated', title: 'Network Updated', body: `${network.name} is now running eeroOS v7.6.1.`, created_at: ago(60 * 24 * 32) },
    ],
    alerts: { 'device.new': true, 'network.updated': true, 'network.dataUsageReport': false, 'permissions.updates': true, 'port.security.blocked': true } as Record<string, boolean>,
    nextId: 100,
    // An eeroOS update acted out over time (see stepUpdate), and each eero's update history.
    updateRun: null as null | { start: number; dur: number; from: string; to: string; stuck: number | null; done: boolean },
    updateStuck: null as number | null,
    updateDurationMs: DEMO_UPDATE_MS,
    // A network restart acted out over time (see stepRestart): every eero drops off, then comes back.
    restartRun: null as null | { start: number; dur: number; stuck: number | null; done: boolean },
    restartStuck: null as number | null,
    restartDurationMs: 90_000,
    fwHistory: Object.fromEntries(eeros.map((e: any, i: number) => [e.url.split('/').pop(), PAST_UPDATES.map((p) => ({
      id: `fw-${i}-${p.to}`, timestamp: ago(p.daysAgo * 24 * 60), firmware_version: p.to, previous_version: p.from, status: 'completed', update_status: 'completed',
      update_type: p.type, duration_seconds: p.secs + i * 23, outcome: 'Success', failure_reason: null, finished_at: ago(p.daysAgo * 24 * 60 - Math.round((p.secs + i * 23) / 60)),
    }))])) as Record<string, any[]>,
  };
}

let S = seed();

/** Demo clock: tests skip ahead with advanceDemoClock (the fake eero server does too). */
let clockOffset = 0;
export const demoClock = () => Date.now() + clockOffset;
export function advanceDemoClock(ms: number) { clockOffset += Math.max(0, Number(ms) || 0); stepUpdate(); stepRestart(); }
/** Tests: how long a demo network restart takes, and one eero (by index) that doesn't come back. */
export function demoRestartOptions(o: { stuck?: number | null; durationMs?: number }) {
  if ('stuck' in o) S.restartStuck = o.stuck ?? null;
  if (o.durationMs) S.restartDurationMs = Math.max(1000, o.durationMs);
}
/** Tests: make one eero (by index) fail to come back, set how long a demo update takes, and how long past ones took. */
export function demoUpdateOptions(o: { stuck?: number | null; durationMs?: number; pastSecs?: number }) {
  if ('stuck' in o) S.updateStuck = o.stuck ?? null;
  if (o.durationMs) S.updateDurationMs = Math.max(1000, o.durationMs);
  if (o.pastSecs) for (const list of Object.values(S.fwHistory)) for (const h of list) h.duration_seconds = Math.round(o.pastSecs);
}
export const demoManifest = () => clone(DEMO_MANIFEST);
/** How long a demo update takes, in seconds (the estimate shown while one runs). */
export const demoUpdateSecs = () => Math.round((S.updateDurationMs * 0.92) / 1000);
/** The fake eero server serves the release notes itself, so it points the demo network at its own copy. */
export function setDemoManifestUrl(url: string) { manifestUrl = url; (S.network.updates as any).manifest_resource = url; }

/**
 * A network restart in progress: every eero goes offline at once, then each comes back in turn.
 * A "stuck" eero stays offline (until much later, the way a broken eero looks).
 */
function stepRestart() {
  const r = S.restartRun;
  if (!r || r.done) return;
  const t = (demoClock() - r.start) / r.dur;
  const n = S.eeros.length;
  const backAt = (i: number) => (i === r.stuck ? 20 : 0.55 + i * (0.4 / Math.max(1, n - 1)));
  S.eeros.forEach((e: any, i: number) => {
    if (t >= backAt(i)) { e.status = 'green'; e.heartbeat_ok = true; e.state = 'ONLINE'; }
    else if (t >= 0.05) { e.status = 'red'; e.heartbeat_ok = false; e.state = 'OFFLINE'; }
  });
  if (S.eeros.every((_e: any, i: number) => t >= backAt(i))) r.done = true;
}

/**
 * An update in progress: every eero downloads and installs while still online, then each one
 * restarts in turn (offline for a while) and comes back on the new version. A "stuck" eero
 * goes offline and comes back on the old version much later, the way a failed update looks.
 */
function stepUpdate() {
  const r = S.updateRun;
  if (!r || r.done) return;
  const t = (demoClock() - r.start) / r.dur;
  const n = S.eeros.length;
  S.eeros.forEach((e: any, i: number) => {
    const off = 0.5 + i * 0.06, back = 0.78 + i * (0.14 / Math.max(1, n - 1));
    const down = () => { e.status = 'red'; e.heartbeat_ok = false; e.state = 'OFFLINE'; };
    const up = (ver: string) => { e.status = 'green'; e.heartbeat_ok = true; e.state = 'ONLINE'; e.os_version = ver; e.os = ver; };
    if (r.stuck === i) { if (t >= 1.6) up(r.from); else if (t >= off) down(); return; }
    if (t >= back) { if (e.os_version !== r.to) e.last_reboot = new Date(r.start + back * r.dur).toISOString(); up(r.to); }
    else if (t >= off) down();
  });
  const allBack = S.eeros.every((_e: any, i: number) => t >= (i === r.stuck ? 1.6 : 0.78 + i * (0.14 / Math.max(1, n - 1))));
  if (!allBack) return;
  r.done = true;
  const started = new Date(r.start).toISOString();
  const stuckUrl = r.stuck != null ? S.eeros[r.stuck]?.url : null;
  (S.network as any).updates = { ...S.network.updates, has_update: !!stuckUrl, last_user_update: { last_update_started: started, unresponsive_eeros: [], incomplete_eeros: stuckUrl ? [stuckUrl] : [] } };
  S.eeros.forEach((e: any, i: number) => {
    const ok = i !== r.stuck;
    const secs = Math.round(((ok ? 0.78 + i * (0.14 / Math.max(1, n - 1)) : 1.6) * r.dur) / 1000);
    S.fwHistory[e.url.split('/').pop()]?.unshift({ id: `fw-run-${r.start}-${i}`, timestamp: started, firmware_version: ok ? r.to : r.from, previous_version: r.from, status: ok ? 'completed' : 'failed', update_status: ok ? 'completed' : 'failed', update_type: 'manual', duration_seconds: secs, outcome: ok ? 'Success' : 'Failed', failure_reason: ok ? null : 'Device did not come back online', finished_at: new Date(r.start + secs * 1000).toISOString() });
  });
  if (!stuckUrl) S.notifications.unshift({ uuid: `n-up-${r.start}`, category: 'network.updated', title: 'Network Updated', body: `${S.network.name} is now running eeroOS ${r.to.split('-')[0]}.`, created_at: new Date(demoClock()).toISOString() });
}
export const resetDemo = () => { S = seed(); };

/** Tests (fake eero server) only: change the demo network directly, e.g. take an eero offline. */
export function demoMutate(fn: (state: any) => void) { fn(S); }
/** Tests only: grow the network to `total` devices (copies of the existing ones, new MACs and names). */
export function demoScale(total: number) {
  const base = S.devices.slice(0, Math.min(S.devices.length, 20));
  for (let i = S.devices.length; i < total; i++) {
    const d = clone(base[i % base.length]);
    const hex = (i + 0x1000).toString(16).padStart(6, '0');
    d.mac = `02:00:00:${hex.slice(0, 2)}:${hex.slice(2, 4)}:${hex.slice(4, 6)}`;
    d.url = `/2.2/networks/${NID}/devices/${d.mac.replace(/:/g, '')}`;
    d.nickname = `Test device ${i + 1}`;
    d.hostname = `test-${i + 1}`;
    d.ip = `192.168.${4 + Math.floor(i / 250)}.${(i % 250) + 2}`;
    d.connected = i % 3 !== 0;
    S.devices.push(d);
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const clone = <T,>(x: T): T => (x === undefined ? x : JSON.parse(JSON.stringify(x)));

function usageSeries(cadence: string) {
  const points = cadence === 'hourly' ? 24 : 30;
  const step = cadence === 'hourly' ? 3600e3 : 86400e3;
  return Array.from({ length: points }, (_, i) => {
    const t = now - (points - 1 - i) * step;
    const h = new Date(t).getHours();
    const evening = cadence === 'hourly' ? (h >= 18 && h <= 23 ? 2.6 : h >= 7 && h <= 17 ? 1.3 : 0.35) : 1 + ((i * 7) % 5) / 6;
    const base = cadence === 'hourly' ? 1.1e9 : 24e9;
    return { time: new Date(t).toISOString(), download: Math.round(base * evening * (0.8 + ((i * 13) % 7) / 14)), upload: Math.round(base * 0.09 * evening) };
  });
}

type Handler = (m: RegExpMatchArray, body: any) => any;
const routes: [string, RegExp, Handler][] = [
  ['GET', /^\/2\.2\/account$/, () => S.account],
  ['GET', /^\/2\.2\/networks\/\d+$/, () => S.network],
  ['GET', /^\/2\.2\/networks\/\d+\/eeros$/, () => S.eeros],
  ['GET', /^\/2\.2\/networks\/\d+\/devices$/, () => S.devices],
  ['GET', /^\/2\.2\/networks\/\d+\/profiles$/, () => [...S.profiles, S.defaultProfile]],
  ['PUT', /^\/2\.2\/networks\/\d+\/profiles\/500$/, (_m, b) => {
    // eero's built-in Unassigned profile: pausing it pauses every device in no profile.
    if ('paused' in b) {
      S.defaultProfile.paused = !!b.paused;
      S.devices.forEach((d) => { if (!d.profile) d.paused = S.defaultProfile.paused; });
    }
    return S.defaultProfile;
  }],
  ['POST', /^\/2\.2\/networks\/\d+\/profiles\/500\/schedules$/, (_m, b) => { const s = { url: `${N}/profiles/500/schedules/${++S.nextId}`, ...b }; (S.defaultProfile.schedule as any[]).push(s); return s; }],
  ['GET', /^\/2\.2\/networks\/\d+\/speedtest$/, () => S.speedHistory],
  ['GET', /^\/2\.2\/networks\/\d+\/reservations$/, () => S.reservations],
  ['GET', /^\/2\.2\/networks\/\d+\/forwards$/, () => S.forwards],
  ['GET', /^\/2\.2\/networks\/\d+\/routing$/, () => ({ url: `${N}/routing`, reservations: S.reservations, forwards: S.forwards, pinholes: { url: `${N}/ipv6/pinholes`, data: S.pinholes } })],
  ['GET', /^\/2\.2\/networks\/\d+\/members$/, () => S.admins.map((a) => ({ user_id: a.email, user_name: a.name, user_email: a.email, user_role: a.role }))],
  ['GET', /^\/2\.2\/networks\/\d+\/data_usage\/breakdown/, () => ({
    devices: S.devices.map((d, i) => ({ mac: d.mac, nickname: d.nickname, download: d.connected ? Math.round((i * 7919) % 97 * 4.1e7) : 0, upload: d.connected ? Math.round((i * 3571) % 53 * 2.2e6) : 0 })),
  })],
  ['GET', /^\/2\.2\/networks\/\d+\/data_usage\?.*cadence=(\w+)/, (m) => {
    const pts = usageSeries(m[1]);
    return {
      series: [
        { type: 'download', values: pts.map((p) => ({ time: p.time, value: p.download })) },
        { type: 'upload', values: pts.map((p) => ({ time: p.time, value: p.upload })) },
      ],
    };
  }],

  // ---- profile block lists ----
  ['PUT', /^\/2\.2\/networks\/\d+\/dns_policies\/profiles\/(blocked|allowed)$/, (m, b) => {
    const key = m[1] === 'blocked' ? 'blocked_list' : 'allowed_list';
    for (const url of b.profiles ?? []) {
      const p: any = S.profiles.find((x) => x.url === url);
      if (!p) continue;
      p.premium_dns ??= { advanced_content_filters: { blocked_list: [], allowed_list: [] } };
      const l: string[] = p.premium_dns.advanced_content_filters[key] ?? [];
      p.premium_dns.advanced_content_filters[key] = b.is_delete ? l.filter((d) => d !== b.domain) : l.includes(b.domain) ? l : [...l, b.domain];
    }
    return {};
  }],
  // ---- account ----
  ['PUT', /^\/2\.2\/account\/name$/, (_m, b) => { S.account.name = b.name; return {}; }],
  ['PUT', /^\/2\.2\/account\/email$/, (_m, b) => { S.account.email = { value: b.email, verified: false }; return {}; }],
  ['POST', /^\/2\.2\/account\/email\/verify$/, () => { S.account.email.verified = true; return {}; }],
  ['PUT', /^\/2\.2\/account\/phone$/, (_m, b) => { (S.account as any).phone = { value: b.phone, verified: false }; return {}; }],
  ['POST', /^\/2\.2\/account\/phone\/verify$/, () => { S.account.phone.verified = true; return {}; }],
  ['PUT', /^\/2\.2\/account\/consents$/, (_m, b) => { (S.account as any).consents = { marketing_emails: { consented: String(b.marketing_emails) === 'true' } }; return {}; }],
  ['PUT', /^\/2\.2\/account\/push_settings$/, (_m, b) => { (S.account as any).push_settings = b; return {}; }],
  ['DELETE', /^\/2\.2\/account$/, () => { throw new ApiError({ message: 'Demo accounts can’t be deleted.', status: 400 }); }],
  // ---- notifications ----
  ['GET', /^\/2\.2\/networks\/\d+\/notifications_history/, () => ({ notifications: S.notifications })],
  ['GET', /^\/2\.2\/networks\/\d+\/notifications\/has_unread$/, () => ({ has_unread: S.unread })],
  ['POST', /^\/2\.2\/networks\/\d+\/notifications\/mark_read$/, () => { S.unread = false; return {}; }],
  ['GET', /^\/2\.2\/networks\/\d+\/notifications$/, () => S.alerts],
  ['PUT', /^\/2\.2\/networks\/\d+\/notifications$/, (_m, b) => Object.assign(S.alerts, b)],
  // ---- placement, IPv6 rules, reservations, scoped usage, integrations, owner actions ----
  ['POST', /^\/2\.3\/networks\/\d+\/placement_test\/\w+$/, async () => { await sleep(1500); return { status: 'complete', rating: 'good', advice: 'This eero is well placed. Keep it off the floor and away from metal.' }; }],
  ['GET', /^\/2\.3\/networks\/\d+\/placement_test\/\w+$/, () => ({ status: 'complete', rating: 'good' })],
  ['POST', /^\/2\.2\/networks\/\d+\/ipv6\/pinholes$/, (_m, b) => { const p = { url: `${N}/ipv6/pinholes/${++S.nextId}`, ...b }; S.pinholes.push(p); return p; }],
  ['DELETE', /^\/2\.2\/networks\/\d+\/ipv6\/pinholes\/(\d+)$/, (m) => { S.pinholes = S.pinholes.filter((p: any) => !p.url.endsWith(`/${m[1]}`)); return {}; }],
  ['PUT', /^\/2\.2\/networks\/\d+\/reservations\/(\d+)$/, (m, b) => { const r = S.reservations.find((x) => x.url.endsWith(`/${m[1]}`))!; Object.assign(r, { ip: b.ip, description: b.description }); return r; }],
  ['DELETE', /^\/2\.2\/networks\/\d+\/reservations\/(\d+)\?delete_forwards=(true|false)$/, (m) => {
    const r = S.reservations.find((x) => x.url.endsWith(`/${m[1]}`));
    S.reservations = S.reservations.filter((x) => x !== r);
    if (r && m[2] === 'true') S.forwards = S.forwards.filter((f) => f.ip !== r.ip);
    return {};
  }],
  ['GET', /^\/2\.2\/networks\/\d+\/data_usage\/(eeros|profiles|devices)\/[\w]+\?.*cadence=(\w+)/, (m) => {
    const share = m[1] === 'eeros' ? 0.4 : m[1] === 'profiles' ? 0.15 : 0.08;
    const pts = usageSeries(m[2]);
    return { series: [
      { type: 'download', values: pts.map((p) => ({ time: p.time, value: Math.round(p.download * share) })) },
      { type: 'upload', values: pts.map((p) => ({ time: p.time, value: Math.round(p.upload * share) })) },
    ] };
  }],
  ['POST', /^\/2\.3\/networks\/\d+\/shh\/start_zigbee_discovery$/, () => ({})],
  ['POST', /^\/2\.2\/amazon\/networks\/\d+\/account_unlink$/, () => { (S.network as any).amazon_account_linked = false; return {}; }],
  ['POST', /^\/2\.2\/networks\/\d+\/transfer$/, () => ({})],
  ['DELETE', /^\/2\.2\/networks\/\d+$/, () => { throw new ApiError({ message: 'The demo network can’t be deleted.', status: 400 }); }],
  ['DELETE', /^\/2\.2\/eeros\/(\d+)$/, (m) => { S.eeros = S.eeros.filter((e) => !e.url.endsWith(`/${m[1]}`)); return {}; }],

  // ---- extra reads/writes mirrored from the real API ----
  ['GET', /^\/2\.2\/networks\/\d+\/wpa3_per_band$/, () => S.wpa3],
  ['PUT', /^\/2\.2\/networks\/\d+\/wpa3_per_band$/, (_m, b) => Object.assign(S.wpa3, b)],
  ['GET', /^\/2\.2\/networks\/\d+\/fast_transition$/, () => ({ fast_transition: S.ft })],
  ['PUT', /^\/2\.2\/networks\/\d+\/fast_transition$/, (_m, b) => { S.ft = !!b.fast_transition; return { fast_transition: S.ft }; }],
  ['GET', /^\/2\.2\/networks\/\d+\/ac_compat$/, () => ({ enabled: S.ac })],
  ['PUT', /^\/2\.2\/networks\/\d+\/ac_compat$/, (_m, b) => { S.ac = String(b.enabled) === 'true'; return { enabled: S.ac }; }],
  ['GET', /^\/2\.2\/networks\/\d+\/power_saving\/schedules$/, () => ({ schedules: S.powerSchedules })],
  ['POST', /^\/2\.2\/networks\/\d+\/power_saving\/schedules$/, (_m, b) => { const s = { url: `${N}/power_saving/schedules/${++S.nextId}`, ...b }; S.powerSchedules.push(s); return s; }],
  ['DELETE', /^\/2\.2\/networks\/\d+\/power_saving\/schedules\/(\d+)$/, (m) => { S.powerSchedules = S.powerSchedules.filter((s: any) => !s.url.endsWith(`/${m[1]}`)); return {}; }],
  ['PUT', /^\/2\.2\/networks\/\d+\/power_saving$/, (_m, b) => {
    if ('enable' in b) (S.network as any).power_saving = !!b.enable;
    if ('power_saving_schedule_enabled' in b) (S.network as any).power_saving_schedule_enabled = !!b.power_saving_schedule_enabled;
    return {};
  }],
  ['PUT', /^\/2\.2\/networks\/\d+\/auto_setup_mode$/, (_m, b) => { (S.network as any).auto_setup_mode = b.mode === 'ZTS' ? 'ZTS' : 'LTS'; return {}; }],
  ['PUT', /^\/2\.2\/networks\/\d+\/proxied_nodes$/, (_m, b) => { (S.network as any).proxied_nodes.enabled = !!b.enabled; return {}; }],
  ['GET', /^\/2\.2\/networks\/\d+\/thread$/, () => S.thread],
  // eero's own form: thread_enable switches Thread on/off, enable_credential_syncing the sharing.
  ['PUT', /^\/2\.2\/networks\/\d+\/thread$/, (_m, b) => {
    if (b && 'thread_enable' in b) { S.thread.enabled = !!b.thread_enable; S.network.thread = !!b.thread_enable; }
    if (b && 'enable_credential_syncing' in b) S.thread.enable_credential_syncing = !!b.enable_credential_syncing;
    return S.thread;
  }],
  ['POST', /^\/2\.2\/networks\/\d+\/thread$/, () => ({})],
  ['PUT', /^\/2\.2\/networks\/\d+\/password$/, (_m, b) => { S.network.password = b.password; return {}; }],
  ['PUT', /^\/2\.2\/networks\/\d+\/label\?/, (_m, b) => { (S.network as any).nickname_label = b.label; return {}; }],
  ['PUT', /^\/2\.2\/networks\/\d+\/guestnetwork\/password$/, (_m, b) => { S.network.guest_network.password = b.password; return {}; }],
  ['DELETE', /^\/2\.2\/networks\/\d+\/guestnetwork\/password$/, () => { S.network.guest_network.password = ''; return {}; }],
  ['GET', /^\/2\.2\/networks\/\d+\/updates$/, () => S.network.updates],
  ['GET', /^\/2\.2\/networks\/\d+\/invites$/, () => S.invites],
  ['POST', /^\/2\.2\/networks\/\d+\/invites$/, () => { const inv = { invite_id: String(++S.nextId), invite_nickname: null, created: new Date().toISOString(), expires: new Date(Date.now() + 48 * 3600e3).toISOString() }; S.invites.push(inv); return { invite_id: inv.invite_id, invite_url: `https://e2ro.com/invite/demo-${inv.invite_id}` }; }],
  ['DELETE', /^\/2\.2\/networks\/\d+\/invites\/(\w+)$/, (m) => { S.invites = S.invites.filter((i: any) => i.invite_id !== m[1]); return {}; }],
  ['DELETE', /^\/2\.2\/networks\/\d+\/admins\/(.+)$/, (m) => { S.admins = S.admins.filter((a) => a.email !== decodeURIComponent(m[1])); return {}; }],
  ['GET', /^\/2\.2\/networks\/\d+\/support$/, () => ({ name: 'Example Fiber', support_phone: '+1 800 555 0100', help_url: 'https://example.com/help', email_web_form_url: 'mailto:help@example.com' })],
  ['GET', /^\/2\.2\/networks\/\d+\/diagnostics$/, () => S.diag],
  ['POST', /^\/2\.2\/networks\/\d+\/diagnostics$/, async () => {
    await sleep(1500);
    S.diag = { status: 'complete', issue_area: 'none', results: [{ name: 'Internet connection', status: 'pass', detail: 'Your ISP is responding normally.' }, { name: 'Mesh links', status: 'pass', detail: 'Every eero has a strong link.' }, { name: 'Wi‑Fi interference', status: 'warning', detail: 'The 2.4 GHz channel is busy near Upstairs Hallway.' }] };
    return {};
  }],
  ['GET', /^\/2\.2\/networks\/\d+\/app_events/, () => ({
    events: S.devices.slice(0, 14).map((d, i) => ({ hash: `e${i}`, timestamp_ms: Date.now() - i * 37 * 60000, category: i % 5 === 4 ? 'Network' : 'Device', description: i % 5 === 4 ? 'Speed test completed: 921 Mbps down, 38 Mbps up.' : `${d.nickname ?? d.hostname} ${i % 2 ? 'disconnected from' : 'connected to'} ${d.source.location} eero.` })),
  })],
  ['POST', /^\/2\.2\/networks\/\d+\/burst_reporters$/, () => ({})],
  ['POST', /^\/2\.2\/eeros\/[\w]+\/led_cycle$/, () => ({})],
  ['PUT', /^\/2\.2\/eeros\/(\d+)$/, (m, b) => { const e = S.eeros.find((x) => x.url.endsWith(`/${m[1]}`))!; e.location = b.location; return e; }],
  ['GET', /^\/2\.2\/eeros\/(\d+)\/connections$/, (m) => ({
    ports: { interfaces: [
      { interface_number: 1, name: '1', port_status: m[1] === '880101' ? 'WAN' : 'DATA_CONNECTED', negotiated_speed: 'P1000', supported_speed: 'P2500', is_upstream: true, actions: [] },
      { interface_number: 0, name: '2', port_status: 'DATA_CONNECTED', negotiated_speed: 'P1000', supported_speed: 'P1000', is_upstream: false, actions: [{ type: 'DISABLE_PORT' }] },
    ] },
  })],
  ['GET', /^\/2\.2\/eeros\/(\d+)\/firmware_update\/history/, (m) => ({ data: (S.fwHistory[m[1]] ?? []).slice(0, 10), meta: { has_more: (S.fwHistory[m[1]] ?? []).length > 10 } })],
  ['POST', /^\/2\.2\/networks\/\d+\/profiles\/(\d+)\/schedules$/, (m, b) => { const p: any = S.profiles.find((x) => x.url.endsWith(`/${m[1]}`)); const s = { url: `${p.url}/schedules/${++S.nextId}`, ...b }; (p.schedule ??= []).push(s); return s; }],
  ['DELETE', /^\/2\.2\/networks\/\d+\/profiles\/(\d+)\/schedules\/(\d+)$/, (m) => { const p: any = S.profiles.find((x) => x.url.endsWith(`/${m[1]}`)) ?? (m[1] === '500' ? S.defaultProfile : null); if (!p) return {}; p.schedule = (p.schedule ?? []).filter((s: any) => !s.url.endsWith(`/${m[2]}`)); return {}; }],

  ['PUT', /^\/2\.2\/networks\/\d+\/settings$/, (_m, b) => {
    Object.assign(S.network, b);
    if (b?.name) S.account.networks.data[0].name = b.name;
    return S.network;
  }],
  ['PUT', /^\/2\.2\/networks\/\d+\/guestnetwork$/, (_m, b) => Object.assign(S.network.guest_network, b)],
  ['PUT', /^\/2\.2\/networks\/\d+\/temporary_flags\/hide_5g$/, () => {
    S.network.temporary_flags.hide_5g = { value: true, expires_on: new Date(Date.now() + 15 * 60000).toISOString() };
    return S.network.temporary_flags;
  }],
  ['DELETE', /^\/2\.2\/networks\/\d+\/temporary_flags\/hide_5g$/, () => { S.network.temporary_flags.hide_5g = null; return {}; }],
  ['PUT', /^\/2\.2\/networks\/\d+\/dns$/, (_m, b) => { Object.assign(S.network.dns, b); return S.network.dns; }],
  ['PUT', /^\/2\.2\/networks\/\d+\/thread\/enable$/, (_m, b) => { S.network.thread = !!b?.enabled; return {}; }],
  ['PUT', /^\/2\.2\/networks\/\d+\/ddns\/(enable|disable)$/, (m) => { S.network.ddns.enabled = m[1] === 'enable'; return S.network.ddns; }],
  ['POST', /^\/2\.2\/networks\/\d+\/dns_policies\/adblock$/, (_m, b) => { S.network.premium_dns.ad_block_settings.enabled = !!b?.enable; return {}; }],
  ['POST', /^\/2\.2\/networks\/\d+\/dns_policies\/network$/, (_m, b) => { S.network.premium_dns.dns_policies.block_malware = !!b?.block_malware; return {}; }],
  ['POST', /^\/2\.2\/networks\/\d+\/dns_policies\/profiles\/(\d+)$/, (m, b) => {
    const p = S.profiles.find((x) => x.url.endsWith(`/${m[1]}`));
    if (!p) throw new ApiError({ message: 'Profile not found', status: 404 });
    Object.assign(p.filters, b);
    return p;
  }],

  ['POST', /^\/2\.2\/networks\/\d+\/reservations$/, (_m, b) => {
    if (S.reservations.some((r) => r.ip === b.ip)) throw new ApiError({ message: `${b.ip} is already reserved.`, status: 409 });
    const r = { url: `${N}/reservations/${++S.nextId}`, ...b };
    S.reservations.push(r);
    return r;
  }],
  ['DELETE', /^\/2\.2\/networks\/\d+\/reservations\/(\d+)$/, (m) => { S.reservations = S.reservations.filter((r) => !r.url.endsWith(`/${m[1]}`)); return {}; }],
  ['POST', /^\/2\.2\/networks\/\d+\/forwards$/, (_m, b) => { const f = { url: `${N}/forwards/${++S.nextId}`, enabled: true, ...b }; S.forwards.push(f); return f; }],
  ['PUT', /^\/2\.2\/networks\/\d+\/forwards\/(\d+)$/, (m, b) => { const f = S.forwards.find((x) => x.url.endsWith(`/${m[1]}`)); Object.assign(f!, b); return f; }],
  ['DELETE', /^\/2\.2\/networks\/\d+\/forwards\/(\d+)$/, (m) => { S.forwards = S.forwards.filter((f) => !f.url.endsWith(`/${m[1]}`)); return {}; }],

  ['POST', /^\/2\.2\/networks\/\d+\/updates$/, async () => {
    if (S.updateRun && !S.updateRun.done) return {};
    const start = demoClock();
    S.updateRun = { start, dur: S.updateDurationMs, from: S.eeros[0].os_version, to: S.network.updates.target_firmware, stuck: S.updateStuck, done: false };
    S.network.updates = { ...S.network.updates, last_update_started: new Date(start).toISOString() };
    return {};
  }],
  ['POST', /^\/2\.2\/networks\/\d+\/updates\/preferred_update_hour$/, (_m, b) => { S.network.updates.preferred_update_hour = b.preferred_update_hour; return {}; }],

  ['POST', /^\/2\.2\/networks\/\d+\/speedtest$/, async () => {
    await sleep(3200);
    const down = Math.round(860 + Math.random() * 110);
    const up = Math.round(33 + Math.random() * 8);
    const date = new Date().toISOString();
    S.network.speed = { down: { value: down, units: 'Mbps' }, up: { value: up, units: 'Mbps' }, date };
    S.speedHistory.push({ date, down_mbps: down, up_mbps: up });
    S.speedHistory = S.speedHistory.slice(-14);
    return S.network.speed;
  }],
  ['POST', /^\/2\.2\/networks\/\d+\/reboot$/, async () => {
    await sleep(900);
    S.eeros.forEach((e) => (e.last_reboot = new Date().toISOString()));
    S.restartRun = { start: demoClock(), dur: S.restartDurationMs, stuck: S.restartStuck, done: false };
    return {};
  }],
  ['POST', /^\/2\.2\/eeros\/(\d+)\/reboot$/, async (m) => {
    await sleep(700);
    const e = S.eeros.find((x) => x.url.endsWith(`/${m[1]}`));
    if (e) e.last_reboot = new Date().toISOString();
    return {};
  }],
  ['PUT', /^\/2\.2\/eeros\/(\d+)\/led$/, (m, b) => {
    const e = S.eeros.find((x) => x.url.endsWith(`/${m[1]}`))!;
    e.led_on = !!b.led_on;
    e.led_brightness = e.led_on ? 100 : 0;
    return e;
  }],

  ['PUT', /^\/2\.3\/networks\/\d+\/devices\/([0-9a-f:]+)$/i, (m, b) => {
    const d = S.devices.find((x) => x.mac === m[1]);
    if (!d) throw new ApiError({ message: 'Device not found', status: 404 });
    if ('device_type' in b) { d.device_type = b.device_type; return d; }
    if ('profile' in b) {
      S.profiles.forEach((p) => (p.devices = p.devices.filter((x) => x.url !== d.url)));
      const target = typeof b.profile === 'object' && b.profile ? b.profile.url : b.profile;
      const p = S.profiles.find((x) => x.url === target); // the default profile URL means "no profile"
      d.profile = p ? { url: p.url, name: p.name, paused: p.paused } : null;
      if (p) p.devices.push({ url: d.url });
      return d;
    }
    Object.assign(d, b);
    return d;
  }],
  ['POST', /^\/2\.2\/networks\/\d+\/blacklist$/, (_m, b) => {
    const d = S.devices.find((x) => x.mac === b.mac);
    if (d) { d.blacklisted = true; d.connected = false; }
    return {};
  }],
  ['DELETE', /^\/2\.2\/networks\/\d+\/blacklist\/([0-9a-f:]+)$/i, (m) => {
    const d = S.devices.find((x) => x.mac.replace(/:/g, '') === m[1].replace(/:/g, '').toLowerCase());
    if (d) d.blacklisted = false;
    return {};
  }],

  ['POST', /^\/2\.2\/networks\/\d+\/profiles$/, (_m, b) => {
    const p = { url: `${N}/profiles/${++S.nextId}`, name: b.name, paused: false, devices: [] as any[], filters: {} };
    S.profiles.push(p);
    for (const { url } of b.devices || []) {
      const d = S.devices.find((x) => x.url === url);
      if (!d) continue;
      S.profiles.forEach((o) => (o.devices = o.devices.filter((x) => x.url !== url)));
      d.profile = { url: p.url, name: p.name, paused: false };
      p.devices.push({ url });
    }
    return p;
  }],
  ['PUT', /^\/2\.2\/networks\/\d+\/profiles\/(\d+)$/, (m, b) => {
    const p = S.profiles.find((x) => x.url.endsWith(`/${m[1]}`))!;
    if (b.devices) {
      const urls = new Set(b.devices.map((x: any) => x.url));
      S.devices.forEach((d) => {
        if (urls.has(d.url)) {
          S.profiles.forEach((o) => o !== p && (o.devices = o.devices.filter((x) => x.url !== d.url)));
          d.profile = { url: p.url, name: b.name ?? p.name, paused: p.paused };
        } else if (d.profile?.url === p.url) d.profile = null;
      });
      p.devices = [...urls].map((url) => ({ url }));
    }
    if ('name' in b) p.name = b.name;
    if ('paused' in b) {
      p.paused = !!b.paused;
      S.devices.forEach((d) => { if (d.profile?.url === p.url) { d.paused = p.paused; d.profile.paused = p.paused; } });
    }
    S.devices.forEach((d) => { if (d.profile?.url === p.url) d.profile.name = p.name; });
    return p;
  }],
  ['DELETE', /^\/2\.2\/networks\/\d+\/profiles\/(\d+)$/, (m) => {
    const p = S.profiles.find((x) => x.url.endsWith(`/${m[1]}`));
    S.profiles = S.profiles.filter((x) => x !== p);
    S.devices.forEach((d) => { if (d.profile?.url === p?.url) d.profile = null; });
    return {};
  }],
];

/** A made-up week for demo mode's summary card. */
export function demoWeeklySummary() {
  const t0 = Date.now(), H = 3600_000;
  return {
    from: new Date(t0 - 168 * H).toISOString(), to: new Date(t0).toISOString(), days: 7, enoughData: true,
    outages: { count: 2, downtimeMs: 14 * 60_000, longestMs: 11 * 60_000 },
    speed: { tests: 14, avgDown: 912, avgUp: 38, pctOfPlan: 91, belowHalf: 0 },
    newDevices: [{ mac: '3c22fba10001', name: "Jordan's iPhone", at: t0 - 42 * 60_000 }, { mac: 'a4c1388b0002', name: 'Living Room TV', at: t0 - 3 * 24 * H }],
    newDeviceCount: 2,
    eeros: [{ id: 'demo-office', location: 'Office', count: 1, offlineMs: 6 * 60_000 }],
  };
}

export async function demoRequest(method: string, path: string, body?: any) {
  await sleep(180 + Math.random() * 220);
  stepUpdate();
  stepRestart();
  for (const [m, re, fn] of routes) {
    if (m !== method.toUpperCase()) continue;
    const match = path.match(re);
    if (match) {
      const result = await fn(match, clone(body) ?? {});
      S.eeros.forEach((e) => { e.connected_clients_count = S.devices.filter((d) => d.connected && d.source.url === e.url).length; });
      S.network.clients.count = S.devices.filter((d) => d.connected).length;
      return clone(result);
    }
  }
  throw new ApiError({ message: `Demo mode has no handler for ${method} ${path}`, status: 404 });
}
