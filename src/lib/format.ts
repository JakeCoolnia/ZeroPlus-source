export const deviceName = (d: any) =>
  d?.nickname || d?.display_name || d?.hostname || (d?.manufacturer ? `${d.manufacturer} device` : null) || d?.mac || 'Unknown device';

export function speedValue(s: any): { value: number | null; units: string } {
  if (s == null) return { value: null, units: 'Mbps' };
  if (typeof s === 'number') return { value: s, units: 'Mbps' };
  const v = Number(s.value);
  return { value: Number.isFinite(v) ? v : null, units: s.units || 'Mbps' };
}

export function fmtNum(n: number | null | undefined, digits = 0) {
  if (n == null || !Number.isFinite(n)) return '—';
  return n.toLocaleString(undefined, { maximumFractionDigits: digits, minimumFractionDigits: digits });
}

export function timeAgo(iso?: string | null) {
  if (!iso) return '—';
  const t = new Date(iso).getTime();
  if (!Number.isFinite(t)) return '—';
  const s = Math.round((Date.now() - t) / 1000);
  if (s < 45) return 'just now';
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} hr ago`;
  const d = Math.round(h / 24);
  if (d < 30) return `${d} day${d === 1 ? '' : 's'} ago`;
  return new Date(iso).toLocaleDateString();
}

export function fmtBytes(bytes?: number | null) {
  if (bytes == null || !Number.isFinite(bytes)) return '—';
  const u = ['B', 'KB', 'MB', 'GB', 'TB'];
  let i = 0;
  let v = bytes;
  while (v >= 1000 && i < u.length - 1) { v /= 1000; i++; }
  return `${v.toFixed(v >= 100 || i === 0 ? 0 : 1)} ${u[i]}`;
}

/** Signal in dBm parsed from eero's "-52 dBm" string. */
export function signalDbm(d: any): number | null {
  const raw = d?.connectivity?.signal;
  if (raw == null) return null;
  const n = parseFloat(String(raw));
  return Number.isFinite(n) ? n : null;
}

/**
 * 0-4 bar scale from the measured dBm (excellent ≥ -55, good ≥ -65, fair ≥ -75,
 * weak below), so labels always agree with the number shown. eero's score_bars
 * is only a fallback because it mixes in other factors and can disagree with dBm.
 */
export function signalBars(d: any): number {
  const dbm = signalDbm(d);
  if (dbm != null) {
    if (dbm >= -55) return 4;
    if (dbm >= -65) return 3;
    if (dbm >= -75) return 2;
    if (dbm >= -85) return 1;
    return 0;
  }
  const sb = d?.connectivity?.score_bars;
  return typeof sb === 'number' ? Math.max(0, Math.min(4, Math.round((sb / 5) * 4))) : 0;
}

export const QUALITY = ['Poor', 'Weak', 'Fair', 'Good', 'Excellent'] as const;
export const qualityTone = (bars: number) => (bars >= 3 ? 'good' : bars === 2 ? 'warn' : 'bad');

export function band(d: any): string | null {
  const f = d?.interface?.frequency ?? d?.connectivity?.frequency;
  if (f == null) return null;
  const n = parseFloat(String(f));
  if (!Number.isFinite(n)) return String(f);
  if (n > 1000) return n >= 5900 ? '6 GHz' : n >= 4900 ? '5 GHz' : '2.4 GHz';
  return `${n} GHz`;
}

export function isOnline(status?: string | null) {
  const s = String(status ?? '').toLowerCase();
  return ['green', 'online', 'connected', 'up', 'ok'].includes(s);
}

export function hourLabel(h: number) {
  const ampm = h < 12 ? 'AM' : 'PM';
  const hr = h % 12 === 0 ? 12 : h % 12;
  return `${hr}:00 ${ampm}`;
}

export function passwordStrength(pw: string) {
  let score = 0;
  if (pw.length >= 8) score++;
  if (pw.length >= 12) score++;
  if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) score++;
  if (/\d/.test(pw)) score++;
  if (/[^A-Za-z0-9]/.test(pw)) score++;
  const level = Math.min(4, score);
  return { level, label: ['Too weak', 'Weak', 'Okay', 'Strong', 'Very strong'][level] };
}

export function generatePassword(len = 16) {
  const words = 'amber,birch,cedar,delta,ember,fable,glade,harbor,iris,juniper,kite,lumen,maple,nova,orbit,pine,quartz,river,sierra,tidal,umber,vista,willow,zephyr'.split(',');
  const pick = () => words[crypto.getRandomValues(new Uint32Array(1))[0] % words.length];
  const n = crypto.getRandomValues(new Uint32Array(1))[0] % 90 + 10;
  const cap = (w: string) => w[0].toUpperCase() + w.slice(1);
  const out = `${cap(pick())}-${pick()}-${pick()}-${n}`;
  return out.length >= len ? out : out + '!';
}

/** eero's capability flag: true/false when eero says, null when it doesn't. */
export function capable(net: any, key: string): boolean | null {
  const c = net?.capabilities?.[key];
  if (typeof c === 'boolean') return c;
  if (c && typeof c.capable === 'boolean') return c.capable;
  return null;
}

/** eero's lease.mode: how the gateway gets its internet address. */
export function wanType(net: any) {
  const m = String(net?.lease?.mode ?? '').toLowerCase();
  return m === 'static' ? 'Static IP' : m === 'pppoe' ? 'PPPoE' : m === 'dhcp' ? 'Automatic (DHCP)' : m ? m.toUpperCase() : 'Automatic';
}
/** eero's connection.mode: whether the eeros route (NAT) or just bridge. */
export function routerMode(net: any) {
  const m = String(net?.connection?.mode ?? '').toLowerCase();
  return m === 'nat' ? 'Router (NAT)' : m === 'bridge' ? 'Bridge' : m === 'automatic' || !m ? 'Automatic' : m;
}

export const isValidIp =(ip: string) =>
  /^(25[0-5]|2[0-4]\d|1?\d?\d)(\.(25[0-5]|2[0-4]\d|1?\d?\d)){3}$/.test(ip.trim());
export const isValidMac = (mac: string) => /^([0-9a-f]{2}[:-]){5}[0-9a-f]{2}$/i.test(mac.trim());
