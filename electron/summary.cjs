'use strict';
/**
 * The weekly summary: the last 7 days, built only from what Zero+ records on this PC
 * (outages.json, speedlog.json, timeline.json, eerolog.json). No requests to eero.
 */

const DAY = 24 * 60 * 60 * 1000;
const WEEK = 7 * DAY;

const overlap = (start, end, from, to) => Math.max(0, Math.min(end, to) - Math.max(start, from));
const ts = (v) => (typeof v === 'number' ? v : Date.parse(v));

/**
 * { outages, speedlog, timeline, eerolog, planDown, now } → summary for the 7 days before `now`.
 * `enoughData` is false until Zero+ has been watching for at least a day of the week.
 */
/**
 * @param {{ outages?: any[], speedlog?: any[], timeline?: { devices?: Record<string, any> }, eerolog?: any[], planDown?: number, now?: number }} [data]
 */
function weeklySummary({ outages = [], speedlog = [], timeline = {}, eerolog = [], planDown = 0, now = Date.now() } = {}) {
  const to = now;
  const from = now - WEEK;

  // Internet outages (an open one counts up to now).
  const drops = (Array.isArray(outages) ? outages : [])
    .map((o) => ({ start: ts(o.start), end: o.end ? ts(o.end) : now }))
    .filter((o) => Number.isFinite(o.start) && Number.isFinite(o.end) && o.end > from && o.start < to);
  const downtimes = drops.map((o) => overlap(o.start, o.end, from, to));
  const outageSummary = { count: drops.length, downtimeMs: downtimes.reduce((a, b) => a + b, 0), longestMs: downtimes.length ? Math.max(...downtimes) : 0 };

  // Speed tests.
  const tests = (Array.isArray(speedlog) ? speedlog : []).filter((r) => { const t = ts(r.at); return t >= from && t <= to && Number.isFinite(r.down); });
  const avg = (k) => (tests.length ? tests.reduce((a, r) => a + (Number(r[k]) || 0), 0) / tests.length : null);
  const avgDown = avg('down');
  const plan = Number(planDown) || 0;
  const speed = {
    tests: tests.length,
    avgDown: avgDown == null ? null : Math.round(avgDown),
    avgUp: avg('up') == null ? null : Math.round(avg('up')),
    pctOfPlan: plan > 0 && avgDown != null ? Math.round((avgDown / plan) * 100) : null,
    belowHalf: plan > 0 ? tests.filter((r) => r.down < plan / 2).length : 0,
  };

  // New devices: first seen this week, not counting the very first check (when every device is "new").
  const entries = Object.entries(timeline?.devices ?? {}).filter(([, e]) => Number.isFinite(e?.first));
  const watchedSince = entries.length ? Math.min(...entries.map(([, e]) => e.first)) : null;
  const newDevices = entries
    .filter(([, e]) => e.first >= from && e.first - watchedSince > 2 * 3600_000)
    .map(([mac, e]) => ({ mac, name: e.name || 'Unknown device', at: e.first }))
    .sort((a, b) => b.at - a.at);

  // eeros that went offline.
  const byEero = new Map();
  for (const ev of Array.isArray(eerolog) ? eerolog : []) {
    const start = ts(ev.start);
    const end = ev.end ? ts(ev.end) : now;
    if (!Number.isFinite(start) || end <= from || start >= to) continue;
    const cur = byEero.get(ev.id) ?? { id: ev.id, location: ev.location || 'eero', count: 0, offlineMs: 0 };
    cur.count++;
    cur.offlineMs += overlap(start, end, from, to);
    byEero.set(ev.id, cur);
  }
  const eeros = [...byEero.values()].sort((a, b) => b.offlineMs - a.offlineMs);

  const eeroStarts = (Array.isArray(eerolog) ? eerolog : []).map((e) => ts(e.start));
  const earliest = Math.min(...[watchedSince, ...drops.map((d) => d.start), ...tests.map((r) => ts(r.at)), ...eeroStarts].filter(Number.isFinite), now);
  return {
    from: new Date(from).toISOString(),
    to: new Date(to).toISOString(),
    days: Math.min(7, Math.max(0, Math.round((now - Math.max(earliest, from)) / DAY))),
    enoughData: now - earliest >= DAY,
    outages: outageSummary,
    speed,
    newDevices: newDevices.slice(0, 20),
    newDeviceCount: newDevices.length,
    eeros,
  };
}

/** The Monday notification: one line of the week's highlights. */
function summaryLine(s) {
  const parts = [];
  parts.push(s.outages.count ? `${s.outages.count} internet drop${s.outages.count === 1 ? '' : 's'} (${duration(s.outages.downtimeMs)})` : 'No internet drops');
  if (s.speed.avgDown != null) parts.push(`avg ${s.speed.avgDown} Mbps${s.speed.pctOfPlan != null ? ` (${s.speed.pctOfPlan}% of plan)` : ''}`);
  parts.push(s.newDeviceCount ? `${s.newDeviceCount} new device${s.newDeviceCount === 1 ? '' : 's'}` : 'no new devices');
  if (s.eeros.length) parts.push(`${s.eeros[0].location} eero offline ${duration(s.eeros[0].offlineMs)}`);
  return parts.join(' · ');
}

function duration(ms) {
  if (ms < 60_000) return 'under a minute';
  const m = Math.round(ms / 60_000);
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60), r = m % 60;
  return r ? `${h} h ${r} min` : `${h} h`;
}

/** "2026-W49": one key per week (ISO week, Monday first). */
function weekKey(date = new Date()) {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((d.getTime() - yearStart.getTime()) / DAY + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}

module.exports = { weeklySummary, summaryLine, duration, weekKey, WEEK };
