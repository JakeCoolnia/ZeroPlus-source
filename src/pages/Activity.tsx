import { useMemo, useState } from 'react';
import { BarChart3, LogIn, LogOut, PauseCircle, ScrollText, Trophy } from 'lucide-react';
import { useApp, useDevices, useEeros, useEvents, useNetwork, useProfiles } from '../state';
import { eero, eeroMore, idFromUrl } from '../lib/api';
import { useQuery } from '../lib/query';
import { deviceName, fmtBytes, timeAgo } from '../lib/format';
import { Card, Empty, PageHeader, Segmented, Select, Skeleton } from '../components/ui';
import { Legend, StackedBars } from '../components/Charts';
import { DeviceIcon } from '../components/DeviceIcon';

const SERIES = [
  { name: 'Download', color: 'var(--series-1)' },
  { name: 'Upload', color: 'var(--series-2)' },
];
const WEEK = 7 * 86400e3;

export default function ActivityPage() {
  const { nid, mode } = useApp();
  const { data: net } = useNetwork();
  const { data: devices } = useDevices();
  const appEvents = useEvents();
  const [cat, setCat] = useState('all');
  const cats = [...new Set((appEvents.data ?? []).map((e: any) => e.category).filter(Boolean))] as string[];
  const [range, setRange] = useState<'day' | 'week'>('day');
  const cadence = range === 'day' ? 'hourly' : 'daily';
  const tz = net?.timezone?.value;

  const { start, end } = useMemo(() => {
    const e = new Date();
    const s = new Date(e.getTime() - (range === 'day' ? 24 * 3600e3 : WEEK));
    return { start: s.toISOString(), end: e.toISOString() };
  }, [range]);

  // Scope: the whole network, or one eero / profile / device.
  const [scope, setScope] = useState('network');
  const [topBy, setTopBy] = useState<'devices' | 'eeros' | 'profiles'>('devices');
  const { data: eeros } = useEeros();
  const { data: profiles } = useProfiles();
  const [kind, id] = scope === 'network' ? ['network', ''] : (scope.split(':') as ['eeros' | 'profiles' | 'devices', string]);
  const usage = useQuery(nid ? `net:${nid}:${mode}:usage:${range}:${scope}` : null, () =>
    kind === 'network' ? eero.usage(nid!, cadence, start, end, tz) : eeroMore.scopedUsage(nid!, kind as any, id, cadence, start, end, tz));
  const breakdown = useQuery(nid ? `net:${nid}:${mode}:breakdown:${range}` : null, () => eero.usageBreakdown(nid!, start, end));
  // Totals per eero / profile come from each one's own usage series.
  const groupTotals = useQuery(nid && topBy !== 'devices' && (topBy === 'eeros' ? eeros : profiles) ? `net:${nid}:${mode}:groups:${topBy}:${range}` : null, async () => {
    const items = (topBy === 'eeros' ? eeros : profiles) ?? [];
    const rows = await Promise.all(items.map(async (x: any) => {
      const pts = await eeroMore.scopedUsage(nid!, topBy, idFromUrl(x.url), cadence, start, end, tz).catch(() => []);
      const down = pts.reduce((a, p) => a + p.download, 0), up = pts.reduce((a, p) => a + p.upload, 0);
      return { mac: x.url, name: topBy === 'eeros' ? x.location : x.name, down, up };
    }));
    return rows.filter((r) => r.down + r.up > 0);
  });
  const scopeOptions = [
    { value: 'network', label: 'Whole network' },
    ...(eeros ?? []).map((e) => ({ value: `eeros:${idFromUrl(e.url)}`, label: `eero · ${e.location}` })),
    ...(profiles ?? []).map((p) => ({ value: `profiles:${idFromUrl(p.url)}`, label: `Profile · ${p.name}` })),
    ...(devices ?? []).filter((d) => d.connected).sort((a, b) => deviceName(a).localeCompare(deviceName(b))).map((d) => ({ value: `devices:${String(d.mac).replace(/:/g, '')}`, label: `Device · ${deviceName(d)}` })),
  ];

  const series = (usage.data ?? []).map((p) => ({ x: p.time, values: [p.download, p.upload] }));
  const totalDown = series.reduce((a, p) => a + p.values[0], 0);
  const totalUp = series.reduce((a, p) => a + p.values[1], 0);

  const topSource = topBy === 'devices' ? breakdown : groupTotals;
  const top = [...(topSource.data ?? [])].filter((r) => r.down + r.up > 0).sort((a, b) => b.down + b.up - (a.down + a.up)).slice(0, 8);
  const maxUse = Math.max(1, ...top.map((r) => r.down + r.up));
  const deviceFor = (mac: string) => devices?.find((d) => d.mac?.toLowerCase() === mac);

  // Events we can know from the device list. eero's first_active is when the device's
  // latest connection began (not when it first joined), so it reads as "connected".
  const events = useMemo(() => {
    const now = Date.now();
    const out: { d: any; t: string; kind: 'joined' | 'offline' | 'paused' }[] = [];
    for (const d of devices ?? []) {
      if (d.first_active && now - Date.parse(d.first_active) < WEEK) out.push({ d, t: d.first_active, kind: 'joined' });
      if (!d.connected && d.last_active) out.push({ d, t: d.last_active, kind: 'offline' });
      else if (d.paused) out.push({ d, t: d.last_active ?? new Date().toISOString(), kind: 'paused' });
    }
    return out.sort((a, b) => Date.parse(b.t) - Date.parse(a.t)).slice(0, 12);
  }, [devices]);

  const label = (x: string, i: number) => {
    const d = new Date(x);
    if (i === -1) return range === 'day' ? d.toLocaleString(undefined, { weekday: 'short', hour: 'numeric' }) : d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
    if (range === 'day' && i % 4 !== 0) return null;
    return range === 'day' ? d.toLocaleTimeString(undefined, { hour: 'numeric' }) : d.toLocaleDateString(undefined, { weekday: 'short' });
  };

  return (
    <div className="page">
      <PageHeader title="Activity" subtitle="What your network has been up to"
        actions={<Segmented<'day' | 'week'> value={range} onChange={setRange} options={[{ value: 'day', label: 'Last 24 hours' }, { value: 'week', label: 'Last 7 days' }]} />} />

      <Card title="Data usage" icon={BarChart3}
        subtitle={series.length ? `${fmtBytes(totalDown + totalUp)} total · ↓ ${fmtBytes(totalDown)} · ↑ ${fmtBytes(totalUp)}` : 'Download and upload over time'}
        actions={<>
          <Select value={scope} onChange={setScope} options={scopeOptions} className="" label="Show data for" />
          {series.length ? <Legend items={SERIES} /> : null}
        </>}>
        {usage.loading ? <Skeleton h={220} /> : series.length ? (
          <StackedBars label="Data used" data={series} series={SERIES} format={(v) => fmtBytes(v)} xLabel={label} />
        ) : (
          <Empty icon={BarChart3} title="Usage history isn’t available">
            {usage.error ? 'eero only keeps usage history for networks with eero Plus.' : 'No usage recorded in this period.'}
          </Empty>
        )}
      </Card>

      <div className="grid g-2">
        <Card title="Who used the most" icon={Trophy} subtitle={range === 'day' ? 'Data used in the last 24 hours' : 'Data used in the last 7 days'}
          actions={<Segmented<'devices' | 'eeros' | 'profiles'> value={topBy} onChange={setTopBy} options={[{ value: 'devices', label: 'Devices' }, { value: 'eeros', label: 'eeros' }, { value: 'profiles', label: 'Profiles' }]} />}>
          {topSource.loading ? <Skeleton h={200} /> : top.length === 0 ? <Empty title="No usage">{topSource.error ? 'Needs eero Plus.' : 'Nothing used in this period.'}</Empty> : (
            <div className="bar-list">
              {top.map((r) => (
                <div key={r.mac} className="bar-list-row">
                  <span className="name">{topBy === 'devices' ? deviceName(deviceFor(r.mac) ?? { nickname: r.name }) : r.name}</span>
                  <div className="hbar" style={{ width: `${((r.down + r.up) / maxUse) * 100}%` }} title={`↓ ${fmtBytes(r.down)} · ↑ ${fmtBytes(r.up)}`} />
                  <span className="v mono">{fmtBytes(r.down + r.up)}</span>
                </div>
              ))}
            </div>
          )}
        </Card>
        {(appEvents.data ?? []).length > 0 ? (
          <Card title="Event log" icon={ScrollText} subtitle="What eero recorded on your network, newest first"
            actions={<Segmented value={cat} onChange={setCat} options={[{ value: 'all', label: 'All' }, ...cats.map((c) => ({ value: c, label: c }))]} />}>
            <div className="feed" style={{ maxHeight: 420, overflowY: 'auto' }} tabIndex={0} role="region" aria-label="Event log">
              {(appEvents.data ?? []).filter((e: any) => cat === 'all' || e.category === cat).slice(0, 50).map((e: any) => (
                <div key={e.hash ?? e.timestamp_ms} className="feed-item" style={{ alignItems: 'flex-start' }}>
                  <span className={`feed-ico stat-icon ${/connected to/i.test(e.description) ? 'tone-good' : /disconnected|offline/i.test(e.description) ? '' : 'tone-accent'}`}>
                    {/disconnected|offline/i.test(e.description) ? <LogOut size={14} /> : <LogIn size={14} />}
                  </span>
                  <div style={{ minWidth: 0, flex: 1, fontSize: 12.5 }}>{e.description}<div className="muted" style={{ fontSize: 11.5 }}>{e.category}</div></div>
                  <span className="when">{timeAgo(new Date(e.timestamp_ms).toISOString())}</span>
                </div>
              ))}
            </div>
          </Card>
        ) : (
        <Card title="Recent device activity" icon={LogOut} subtitle="Devices that connected or went offline this week">
          {!devices ? <Skeleton h={200} /> : events.length === 0 ? <Empty title="Nothing new">No devices joined or dropped off recently.</Empty> : (
            <div className="feed">
              {events.map(({ d, t, kind: what }) => {
                const Icon = what === 'paused' ? PauseCircle : what === 'joined' ? LogIn : LogOut;
                const tone = what === 'paused' ? 'tone-warn' : what === 'joined' ? 'tone-good' : '';
                return (
                  <div key={`${d.mac}:${what}`} className="feed-item">
                    <span className={`feed-ico stat-icon ${tone}`}><Icon size={14} /></span>
                    <DeviceIcon d={d} size={14} status={false} />
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontWeight: 560 }}>{deviceName(d)}</div>
                      <div className="muted" style={{ fontSize: 12 }}>
                        {what === 'paused' ? 'Internet paused' : what === 'joined' ? `Connected${d.source?.location ? ` to ${d.source.location}` : ''}` : `Went offline${d.source?.location ? ` from ${d.source.location}` : ''}`}
                      </div>
                    </div>
                    <span className="when">{timeAgo(t)}</span>
                  </div>
                );
              })}
            </div>
          )}
        </Card>
        )}
      </div>
    </div>
  );
}
