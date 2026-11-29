/**
 * eero keeps no signal history, so Zero+ samples each wireless device's dBm
 * whenever the device list loads (at most once per device every 5 minutes) and
 * keeps the last 48 hours on this computer. Like Mesh UI's signal history, it
 * only covers the time Zero+ was open.
 */
import { signalDbm } from './format';

const KEY = 'meshdeck.signalHistory.v1';
const KEEP_MS = 48 * 3600e3;
const MIN_GAP_MS = 5 * 60e3;
type Store = Record<string, [number, number][]>; // mac -> [time, dBm][]

// Parsed once and kept in memory; the Signal page reads it once per device per render.
let memo: Store | null = null;
function load(): Store {
  if (!memo) {
    try { memo = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { memo = {}; }
  }
  return memo!;
}
function save(s: Store) {
  memo = s;
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* storage unavailable */ }
}

export function recordSignals(devices: any[]) {
  const s = load();
  const now = Date.now();
  for (const d of devices) {
    if (!d.connected || d.wireless === false) continue;
    const dbm = signalDbm(d);
    if (dbm == null) continue;
    const key = String(d.mac).toLowerCase();
    const arr = (s[key] ?? []).filter(([t]) => now - t < KEEP_MS);
    if (!arr.length || now - arr[arr.length - 1][0] >= MIN_GAP_MS) arr.push([now, dbm]);
    s[key] = arr;
  }
  for (const k of Object.keys(s)) if (!s[k].length || now - s[k][s[k].length - 1][0] > KEEP_MS) delete s[k];
  save(s);
}

export function signalHistory(mac: string): [number, number][] {
  return load()[String(mac).toLowerCase()] ?? [];
}

/** A tiny dBm sparkline (−90 … −30 dBm). */
export function sparkPath(points: [number, number][], w = 90, h = 22) {
  if (points.length < 2) return null;
  const t0 = points[0][0], t1 = points[points.length - 1][0] || t0 + 1;
  const y = (dbm: number) => h - ((Math.max(-90, Math.min(-30, dbm)) + 90) / 60) * h;
  return points.map(([t, v], i) => `${i ? 'L' : 'M'}${(((t - t0) / (t1 - t0 || 1)) * w).toFixed(1)},${y(v).toFixed(1)}`).join('');
}
