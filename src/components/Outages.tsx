import { useEffect, useMemo, useState } from 'react';
import { Download, Trash2, Unplug } from 'lucide-react';
import { useApp, useGuard } from '../state';
import { bridge, unwrap, type Outage } from '../lib/api';
import { Badge, Button, Card, Empty, Skeleton } from './ui';

const DAY = 86400e3;

/** Sample outages for demo mode. */
export function demoOutages(): Outage[] {
  const at = (daysAgo: number, h: number, m: number) => { const d = new Date(Date.now() - daysAgo * DAY); d.setHours(h, m, 0, 0); return d; };
  const span = (s: Date, mins: number): Outage => ({ start: s.toISOString(), end: new Date(s.getTime() + mins * 60e3).toISOString(), detectedBy: 'local' });
  return [span(at(26, 2, 14), 38), span(at(19, 19, 41), 6), span(at(11, 7, 3), 3), span(at(4, 22, 30), 52), span(at(1, 13, 12), 2)];
}

export function fmtDuration(ms: number) {
  const m = Math.max(1, Math.round(ms / 60e3));
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60), r = m % 60;
  return r ? `${h} h ${r} min` : `${h} h`;
}
const when = (iso: string) => new Date(iso).toLocaleString(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
const time = (iso: string) => new Date(iso).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });

/** Internet outages recorded by the background monitor, with totals and a CSV export. */
export function OutagesCard() {
  const { mode, toast } = useApp();
  const guard = useGuard();
  const [list, setList] = useState<Outage[] | null>(null);
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    if (mode === 'demo' || !bridge?.app.outages) { setList(demoOutages()); return; }
    const load = () => unwrap(bridge!.app.outages!()).then(setList).catch(() => setList([]));
    load();
    const t = setInterval(() => { setNow(Date.now()); load(); }, 30_000);
    return () => clearInterval(t);
  }, [mode]);

  const stats = useMemo(() => {
    const all = (list ?? []).map((o) => ({ ...o, ms: (o.end ? Date.parse(o.end) : now) - Date.parse(o.start) }));
    const monthStart = new Date(); monthStart.setDate(1); monthStart.setHours(0, 0, 0, 0);
    const month = all.filter((o) => Date.parse(o.start) >= monthStart.getTime());
    const last30 = all.filter((o) => Date.parse(o.start) >= now - 30 * DAY);
    return {
      all: [...all].reverse(),
      ongoing: all.find((o) => !o.end),
      monthCount: month.length,
      monthMs: month.reduce((a, o) => a + o.ms, 0),
      longest: last30.reduce((a, o) => Math.max(a, o.ms), 0),
    };
  }, [list, now]);

  const exportCsv = async () => {
    const rows = [['Started', 'Ended', 'Duration (minutes)', 'Detected by', 'Note']];
    for (const o of [...(list ?? [])]) {
      const ms = (o.end ? Date.parse(o.end) : Date.now()) - Date.parse(o.start);
      rows.push([new Date(o.start).toLocaleString(), o.end ? new Date(o.end).toLocaleString() : 'Ongoing', String(Math.round(ms / 60e3)),
        o.detectedBy === 'eero' ? 'eero (reported by gateway)' : 'Zero+ (internet unreachable, gateway reachable)', o.approx ? 'End time approximate: Zero+ was not running' : '']);
    }
    const csv = rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\r\n');
    const name = `ZeroPlus-outages-${new Date().toISOString().slice(0, 10)}.csv`;
    if (bridge) {
      const r = await bridge.app.saveFile(name, csv, { label: 'CSV spreadsheet', ext: 'csv' });
      if (r.ok && r.data.saved) toast(`Outage log saved to ${r.data.path}.`, 'good');
      else if (!r.ok) toast(r.error.message, 'bad');
    } else {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
      a.download = name; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    }
  };

  return (
    <Card title="Internet outages" icon={Unplug}
      subtitle="Recorded while Zero+ is running · checks every 2 minutes, every 30 seconds during an outage"
      actions={<>
        {stats.ongoing && <Badge tone="bad">Outage now</Badge>}
        <Button size="sm" icon={Download} disabled={!list?.length} onClick={exportCsv}>Export for your provider</Button>
        {mode !== 'demo' && <Button size="sm" variant="ghost" icon={Trash2} disabled={!list?.length} title="Clear the outage log" aria-label="Clear the outage log" onClick={async () => {
          if (await guard({ title: 'Clear the outage log?', body: 'This deletes every recorded outage on this PC. Export it first if you might need it.', confirmLabel: 'Clear log', danger: true })) {
            await bridge?.app.clearOutages?.(); setList([]); toast('Outage log cleared.', 'good');
          }
        }} />}
      </>}>
      {!list ? <Skeleton h={120} /> : !list.length ? (
        <Empty icon={Unplug} title="No outages recorded">Zero+ logs any time your internet drops while it's running. Keep it in the tray (and start it with Windows) so nothing is missed.</Empty>
      ) : (
        <>
          <div className="og-stats">
            <div className="ov-fact"><span>Outages this month</span><b>{stats.monthCount}</b></div>
            <div className="ov-fact"><span>Offline this month</span><b>{stats.monthMs ? fmtDuration(stats.monthMs) : 'None'}</b></div>
            <div className="ov-fact"><span>Longest (30 days)</span><b>{stats.longest ? fmtDuration(stats.longest) : '—'}</b></div>
          </div>
          <div className="og-list">
            {stats.all.slice(0, 12).map((o) => (
              <div key={o.start} className={!o.end ? 'og-row ongoing' : 'og-row'}>
                <span className="og-dot" />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <b>{when(o.start)}</b>
                  <span>{o.end ? `${time(o.start)} – ${time(o.end)}${o.approx ? ' (approx.)' : ''}` : `Since ${time(o.start)}`} · {o.detectedBy === 'eero' ? 'reported by eero' : 'detected by Zero+'}</span>
                </div>
                {o.end ? <span className="mono og-dur">{fmtDuration(o.ms)}</span> : <Badge tone="bad">Ongoing · {fmtDuration(o.ms)}</Badge>}
              </div>
            ))}
          </div>
          {stats.all.length > 12 && <p className="muted" style={{ fontSize: 12, margin: '10px 0 0' }}>Showing the latest 12 of {stats.all.length}. Export to see them all.</p>}
        </>
      )}
    </Card>
  );
}
