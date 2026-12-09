import { useEffect, useState } from 'react';
import { Gauge } from 'lucide-react';
import { useApp, useNetwork } from '../state';
import { eero } from '../lib/api';
import { useQuery } from '../lib/query';
import { fmtBytes } from '../lib/format';
import { Badge, Button, Card, Field, Input, Meter, Select, Skeleton } from './ui';
import { Legend, StackedBars } from './Charts';

/** Start of the current billing month (local time) for a reset day 1–28, and the next reset. */
export function billingCycle(resetDay: number, now = new Date()) {
  const day = Math.min(Math.max(1, resetDay || 1), 28);
  const start = new Date(now.getFullYear(), now.getMonth(), day);
  if (start > now) start.setMonth(start.getMonth() - 1);
  const end = new Date(start);
  end.setMonth(end.getMonth() + 1);
  return { start, end };
}

/**
 * Usage so far this billing month. eero's daily series has no bucket for today,
 * so today's hours are read separately and added (as Mesh UI does).
 */
export function useCycleUsage() {
  const { nid, mode, prefs } = useApp();
  const { data: net } = useNetwork();
  const tz = net?.timezone?.value;
  const { start } = billingCycle(prefs.capResetDay);
  return useQuery(nid && net ? `net:${nid}:${mode}:cycle:${start.toISOString()}` : null, async () => {
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const [days, hours] = await Promise.all([
      eero.usage(nid!, 'daily', start.toISOString(), now.toISOString(), tz),
      eero.usage(nid!, 'hourly', (today > start ? today : start).toISOString(), now.toISOString(), tz),
    ]);
    // Only days inside this billing month, before today (today comes from the hourly read).
    const before = days.filter((p) => Date.parse(p.time) >= start.getTime() - 12 * 3600e3 && Date.parse(p.time) < today.getTime());
    const todayDown = hours.reduce((a, p) => a + p.download, 0), todayUp = hours.reduce((a, p) => a + p.upload, 0);
    const points = [...before, { time: today.toISOString(), download: todayDown, upload: todayUp }];
    return { points, total: points.reduce((a, p) => a + p.download + p.upload, 0) };
  });
}

export function DataCapCard() {
  const { prefs, updatePrefs, toast } = useApp();
  const [cap, setCap] = useState(prefs.capGB ? String(prefs.capGB) : '');
  const [day, setDay] = useState(String(prefs.capResetDay || 1));
  useEffect(() => { setCap(prefs.capGB ? String(prefs.capGB) : ''); setDay(String(prefs.capResetDay || 1)); }, [prefs.capGB, prefs.capResetDay]);
  const usage = useCycleUsage();
  const { start, end } = billingCycle(prefs.capResetDay);
  const now = Date.now();
  const elapsedDays = Math.max((now - start.getTime()) / 86400e3, 1 / 24);
  const totalDays = (end.getTime() - start.getTime()) / 86400e3;
  const used = usage.data?.total ?? 0;
  const capBytes = prefs.capGB * 1e9;
  const projected = (used / elapsedDays) * totalDays;
  const pct = capBytes ? (used / capBytes) * 100 : 0;
  const projPct = capBytes ? (projected / capBytes) * 100 : 0;
  const tone = !capBytes ? 'accent' : pct >= 100 ? 'bad' : pct >= 80 || projPct >= 100 ? 'warn' : 'good';
  const dirty = cap !== (prefs.capGB ? String(prefs.capGB) : '') || day !== String(prefs.capResetDay || 1);
  const daysLeft = Math.max(0, Math.ceil((end.getTime() - now) / 86400e3));

  return (
    <Card title="Monthly data" icon={Gauge}
      subtitle={`${start.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} – ${new Date(end.getTime() - 86400e3).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} · ${daysLeft} day${daysLeft === 1 ? '' : 's'} left`}
      actions={capBytes ? <Badge tone={tone as any}>{pct >= 100 ? 'Over allowance' : projPct >= 100 ? 'On track to go over' : pct >= 80 ? '80% used' : 'On track'}</Badge> : undefined}>
      {usage.loading ? <Skeleton h={120} /> : usage.error ? (
        <span className="muted">eero doesn’t provide usage history for this network (it needs eero Plus).</span>
      ) : (
        <>
          <div className="row-between" style={{ alignItems: 'flex-end', flexWrap: 'wrap', gap: 12 }}>
            <div>
              <div className="stat-value" style={{ marginTop: 0 }}>{fmtBytes(used)}{capBytes ? <small>of {prefs.capGB} GB</small> : <small>used this month</small>}</div>
              <div className="muted" style={{ fontSize: 12.5 }}>
                {fmtBytes(used / elapsedDays)} a day on average · projected {fmtBytes(projected)} by {new Date(end.getTime() - 86400e3).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
              </div>
            </div>
            {capBytes > 0 && <div className="mono" style={{ fontSize: 22, fontWeight: 650 }}>{Math.round(pct)}%</div>}
          </div>
          {capBytes > 0 && (
            <div className="cap-meter mt-16">
              <Meter value={pct} tone={tone} />
              <span className="cap-marker" style={{ left: `${Math.min(100, (elapsedDays / totalDays) * 100)}%` }} title="Where you’d be if usage were even through the month" />
            </div>
          )}
          {(usage.data?.points.length ?? 0) > 1 && (
            <div className="mt-16">
              <div className="row-between" style={{ marginBottom: 6 }}><span className="muted" style={{ fontSize: 12.5 }}>Per day</span><Legend items={[{ name: 'Download', color: 'var(--series-1)' }, { name: 'Upload', color: 'var(--series-2)' }]} /></div>
              <StackedBars label="Data used this month" height={150} data={usage.data!.points.map((p) => ({ x: p.time, values: [p.download, p.upload] }))}
                series={[{ name: 'Download', color: 'var(--series-1)' }, { name: 'Upload', color: 'var(--series-2)' }]}
                format={(v) => fmtBytes(v)}
                xLabel={(x, i) => (i === -1 ? new Date(x).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' }) : i % 5 === 0 ? new Date(x).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : null)} />
            </div>
          )}
        </>
      )}
      <div className="grid g-3 mt-16" style={{ gap: 10, alignItems: 'end' }}>
        <Field label="Monthly allowance (GB)" hint="Leave empty for no limit"><Input className="mono" inputMode="numeric" value={cap} placeholder="e.g. 500" onChange={(e) => setCap(e.target.value.replace(/[^\d.]/g, ''))} /></Field>
        <Field label="Billing month starts on day">
          <Select value={day} onChange={setDay} options={Array.from({ length: 28 }, (_, i) => ({ value: String(i + 1), label: String(i + 1) }))} />
        </Field>
        <div style={{ paddingBottom: 18 }}>
          <Button variant="primary" disabled={!dirty} onClick={async () => { await updatePrefs({ capGB: Number(cap) || 0, capResetDay: Number(day) || 1 }); toast(Number(cap) ? 'Allowance saved. You’ll get an alert at 80% and 100%.' : 'Allowance removed.', 'good'); }}>Save</Button>
        </div>
      </div>
    </Card>
  );
}
