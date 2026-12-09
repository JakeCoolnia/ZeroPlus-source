import { useEffect, useMemo, useState } from 'react';
import { CalendarClock, FileDown } from 'lucide-react';
import { useApp, useSpeedHistory } from '../state';
import { bridge, unwrap, type Outage, type SpeedLogEntry } from '../lib/api';
import { speedValue } from '../lib/format';
import { Badge, Button, Card, Select } from './ui';
import { demoOutages, fmtDuration } from './Outages';

const DAY = 86400e3;

export interface SpeedRow { at: string; down: number; up: number; scheduled?: boolean }

/** Sample automatic tests for demo mode: every 6 hours for 30 days, with a few slow evenings. */
function demoSpeedLog(): SpeedLogEntry[] {
  const out: SpeedLogEntry[] = [];
  const start = Date.now() - 30 * DAY;
  for (let t = start, i = 0; t < Date.now(); t += 6 * 3600e3, i++) {
    const h = new Date(t).getHours();
    const evening = h >= 18 && h <= 22;
    const dip = i % 11 === 5 ? 0.45 : evening ? 0.78 : 1;
    out.push({ at: new Date(t).toISOString(), down: Math.round((930 + ((i * 37) % 60)) * dip), up: Math.round((36 + ((i * 7) % 5)) * (dip < 0.6 ? 0.7 : 1)), scheduled: true });
  }
  return out;
}

/**
 * Every speed result Zero+ knows about: eero's own history plus the log kept on this PC
 * (eero only keeps a short history). Oldest first; duplicates within 2 minutes merged.
 */
export function useSpeedRows() {
  const { mode } = useApp();
  const { data: history, error } = useSpeedHistory();
  const [log, setLog] = useState<SpeedLogEntry[] | null>(null);
  useEffect(() => {
    if (mode === 'demo' || !bridge?.app.speedLog) { setLog(mode === 'demo' ? demoSpeedLog() : []); return; }
    const load = () => unwrap(bridge!.app.speedLog!()).then(setLog).catch(() => setLog([]));
    load();
    const t = setInterval(load, 60_000);
    return () => clearInterval(t);
  }, [mode]);

  const rows = useMemo(() => {
    const byTime = new Map<number, SpeedRow>();
    const add = (r: SpeedRow) => {
      const t = Date.parse(r.at);
      if (!Number.isFinite(t) || !(r.down > 0 || r.up > 0)) return;
      const key = Math.round(t / 120_000);
      const prev = byTime.get(key);
      byTime.set(key, prev ? { ...prev, scheduled: prev.scheduled || r.scheduled } : r);
    };
    for (const h of history ?? []) add({ at: h.date, down: Number(h.down_mbps ?? speedValue(h.down).value) || 0, up: Number(h.up_mbps ?? speedValue(h.up).value) || 0 });
    for (const l of log ?? []) add({ at: l.at, down: l.down ?? 0, up: l.up ?? 0, scheduled: l.scheduled });
    return [...byTime.values()].sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  }, [history, log]);

  return { rows, loading: !history && !error && log === null, error: history ? null : error };
}

const SCHEDULES = [
  { value: 0, label: 'Off' },
  { value: 6, label: 'Every 6 hours' },
  { value: 12, label: 'Every 12 hours' },
  { value: 24, label: 'Once a day' },
];

/** Automatic speed tests, a 30-day summary against your plan, and a report for your provider. */
export function SpeedTestsCard({ rows }: { rows: SpeedRow[] }) {
  const { prefs, updatePrefs, mode, toast } = useApp();
  const plan = { down: prefs.planDown || 0, up: prefs.planUp || 0 };
  const recent = useMemo(() => rows.filter((r) => Date.parse(r.at) >= Date.now() - 30 * DAY), [rows]);
  const stats = useMemo(() => {
    if (!recent.length) return null;
    const avg = (k: 'down' | 'up') => recent.reduce((a, r) => a + r[k], 0) / recent.length;
    const slow = plan.down ? recent.filter((r) => r.down < plan.down * 0.8).length : null;
    const worst = recent.reduce((a, r) => (r.down < a.down ? r : a), recent[0]);
    return { n: recent.length, down: avg('down'), up: avg('up'), slow, worst, auto: recent.filter((r) => r.scheduled).length };
  }, [recent, plan.down]);

  const report = async () => {
    let outages: Outage[] = [];
    if (mode === 'demo' || !bridge?.app.outages) outages = demoOutages();
    else outages = await unwrap(bridge.app.outages()).catch(() => []);
    const since = Date.now() - 30 * DAY;
    const out30 = outages.filter((o) => Date.parse(o.start) >= since);
    const msOf = (o: Outage) => (o.end ? Date.parse(o.end) : Date.now()) - Date.parse(o.start);
    const q = (c: unknown) => `"${String(c ?? '').replace(/"/g, '""')}"`;
    const line = (...cells: unknown[]) => cells.map(q).join(',');
    const when = (iso: string) => new Date(iso).toLocaleString();
    const lines = [
      line('Zero+ internet report'),
      line('Generated', new Date().toLocaleString()),
      line('Period', 'Last 30 days'),
      line('Plan', prefs.planName || '', plan.down ? `${plan.down} Mbps down` : 'Not set', plan.up ? `${plan.up} Mbps up` : ''),
      line('Speed tests', recent.length, stats ? `Average ${Math.round(stats.down)} / ${Math.round(stats.up)} Mbps` : '', stats?.slow != null ? `${stats.slow} of ${stats.n} below 80% of plan` : ''),
      line('Outages', out30.length, `Offline ${out30.length ? fmtDuration(out30.reduce((a, o) => a + msOf(o), 0)) : '0 min'}`, out30.length ? `Longest ${fmtDuration(Math.max(...out30.map(msOf)))}` : ''),
      '',
      line('SPEED TESTS'),
      line('Date', 'Download (Mbps)', 'Upload (Mbps)', 'Download vs plan', 'Started by'),
      ...[...recent].reverse().map((r) => line(when(r.at), Math.round(r.down), Math.round(r.up), plan.down ? `${Math.round((r.down / plan.down) * 100)}%` : '', r.scheduled ? 'Zero+ (automatic)' : 'eero or you')),
      '',
      line('OUTAGES'),
      line('Started', 'Ended', 'Duration (minutes)', 'Detected by'),
      ...[...out30].reverse().map((o) => line(when(o.start), o.end ? when(o.end) : 'Ongoing', Math.round(msOf(o) / 60e3), o.detectedBy === 'eero' ? 'eero' : 'Zero+')),
    ];
    const csv = lines.join('\r\n');
    const name = `ZeroPlus-internet-report-${new Date().toISOString().slice(0, 10)}.csv`;
    if (bridge) {
      const r = await bridge.app.saveFile(name, csv, { label: 'CSV spreadsheet', ext: 'csv' });
      if (r.ok && r.data.saved) toast(`Report saved to ${r.data.path}.`, 'good');
      else if (!r.ok) toast(r.error.message, 'bad');
    } else {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
      a.download = name; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    }
  };

  return (
    <Card title="Automatic speed tests" icon={CalendarClock}
      subtitle="Zero+ asks eero to test on a schedule while it’s running, and keeps every result on this PC"
      actions={<>
        <Select value={prefs.speedSchedule} onChange={(v) => {
          updatePrefs({ speedSchedule: Number(v) });
          toast(Number(v) ? `Automatic speed tests: ${SCHEDULES.find((s) => s.value === Number(v))?.label.toLowerCase()}.` : 'Automatic speed tests off.', 'good');
        }} options={SCHEDULES} className="st-select" label="Automatic speed test schedule" />
        <Button size="sm" icon={FileDown} disabled={!recent.length} onClick={report}>Report for your provider</Button>
      </>}>
      {!stats ? (
        <p className="muted" style={{ margin: 0 }}>No speed tests in the last 30 days yet. Turn on automatic tests or run one from the top of this page.</p>
      ) : (
        <div className="og-stats st-stats">
          <div className="ov-fact"><span>Tests (30 days)</span><b>{stats.n}{stats.auto ? <small className="muted"> · {stats.auto} automatic</small> : null}</b></div>
          <div className="ov-fact"><span>Average speed</span><b className="mono">{Math.round(stats.down)} / {Math.round(stats.up)} <small className="muted">Mbps</small></b></div>
          <div className="ov-fact"><span>Below 80% of plan</span><b className={stats.slow == null ? 'st-hint' : undefined}>{stats.slow == null ? 'Set your plan above' : <>{stats.slow} of {stats.n} <Badge tone={stats.slow / stats.n > 0.25 ? 'bad' : stats.slow ? 'warn' : 'good'}>{Math.round((stats.slow / stats.n) * 100)}%</Badge></>}</b></div>
          <div className="ov-fact"><span>Slowest</span><b className="mono">{Math.round(stats.worst.down)} <small className="muted">Mbps · {new Date(stats.worst.at).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}</small></b></div>
        </div>
      )}
      {prefs.speedSchedule > 0 && (
        <p className="muted" style={{ fontSize: 12, margin: '10px 0 0' }}>
          Each test uses some data (more on faster plans) and briefly slows your connection. Zero+ skips a scheduled test if eero already ran one recently.
        </p>
      )}
    </Card>
  );
}
