import { useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, Gauge, Globe, MapPin, Server } from 'lucide-react';
import { useApp, useNetwork } from '../state';
import { fmtNum, routerMode, speedValue, timeAgo, wanType } from '../lib/format';
import { Badge, Button, Card, CopyButton, Field, Input, KV, PageHeader, Skeleton, cx } from '../components/ui';
import { LineChart } from '../components/Charts';
import { DataCapCard } from '../components/DataCap';
import { OutagesCard } from '../components/Outages';
import { SpeedTestsCard, useSpeedRows } from '../components/SpeedTests';

const shortDate = (iso: string) => new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });

/** Your internet plan (stored on this PC only, like Mesh UI) and how the last test compares. */
function PlanCard({ down, up }: { down: number | null; up: number | null }) {
  const { prefs, updatePrefs, toast } = useApp();
  const [d, setD] = useState(prefs.planDown ? String(prefs.planDown) : '');
  const [u, setU] = useState(prefs.planUp ? String(prefs.planUp) : '');
  const [name, setName] = useState(prefs.planName ?? '');
  useEffect(() => { setD(prefs.planDown ? String(prefs.planDown) : ''); setU(prefs.planUp ? String(prefs.planUp) : ''); setName(prefs.planName ?? ''); }, [prefs.planDown, prefs.planUp, prefs.planName]);
  const pct = (v: number | null, plan: number) => (v != null && plan > 0 ? Math.round((v / plan) * 100) : null);
  const rate = (p: number | null) => (p == null ? null : p >= 85 ? ['good', 'Getting what you pay for'] : p >= 60 ? ['warn', 'Somewhat below plan'] : ['bad', 'Well below plan']);
  const pd = pct(down, prefs.planDown), pu = pct(up, prefs.planUp);
  const dirty = d !== (prefs.planDown ? String(prefs.planDown) : '') || u !== (prefs.planUp ? String(prefs.planUp) : '') || name !== (prefs.planName ?? '');
  return (
    <Card title="Your internet plan" icon={Gauge} subtitle="Saved on this computer only. Used to rate your speed tests.">
      <div className="grid g-3" style={{ gap: 10 }}>
        <Field label="Plan name (optional)"><Input value={name} placeholder="e.g. NBN 1000" onChange={(e) => setName(e.target.value)} /></Field>
        <Field label="Download (Mbps)"><Input className="mono" inputMode="numeric" value={d} placeholder="1000" onChange={(e) => setD(e.target.value.replace(/[^\d.]/g, ''))} /></Field>
        <Field label="Upload (Mbps)"><Input className="mono" inputMode="numeric" value={u} placeholder="100" onChange={(e) => setU(e.target.value.replace(/[^\d.]/g, ''))} /></Field>
      </div>
      <div className="row mt-16" style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
        <div className="row" style={{ gap: 14, flexWrap: 'wrap' }}>
          {pd != null && <span>Download <b>{pd}%</b> of plan {rate(pd) && <Badge tone={rate(pd)![0] as any}>{rate(pd)![1]}</Badge>}</span>}
          {pu != null && <span>Upload <b>{pu}%</b> of plan</span>}
          {pd == null && pu == null && <span className="muted">Enter your plan speeds to see how your tests compare.</span>}
        </div>
        <div className="row">
          {(prefs.planDown || prefs.planUp) ? <Button variant="ghost" onClick={async () => { await updatePrefs({ planDown: 0, planUp: 0, planName: '' }); toast('Plan cleared.', 'info'); }}>Clear</Button> : null}
          <Button variant="primary" disabled={!dirty} onClick={async () => { await updatePrefs({ planDown: Number(d) || 0, planUp: Number(u) || 0, planName: name.trim() }); toast('Plan saved.', 'good'); }}>Save plan</Button>
        </div>
      </div>
    </Card>
  );
}

export default function Internet() {
  const { speedtest } = useApp();
  const { data: net } = useNetwork();
  // eero's history plus every result Zero+ has logged on this PC.
  const { rows: speedRows, loading: histLoading, error: histErr } = useSpeedRows();
  const down = speedValue(net?.speed?.down);
  const up = speedValue(net?.speed?.up);
  const ispUp = net?.health?.internet?.isp_up !== false;
  const rows = speedRows.filter((r) => Date.parse(r.at) >= Date.now() - 90 * 86400e3).map((r) => ({ date: r.at, down: r.down, up: r.up }));
  const publicIp = net?.ip_settings?.public_ip ?? net?.wan_ip;

  return (
    <div className="page">
      <PageHeader
        title="Internet"
        subtitle="Your connection to the outside world"
        actions={<Button variant="primary" icon={Gauge} loading={speedtest.running} onClick={speedtest.run}>Run speed test</Button>}
      />

      <div className="grid g-3">
        <Card>
          <div className="row-between">
            <div className="speed-big"><span className="lbl"><ArrowDown size={13} /> Download</span>
              <span className={cx('val', speedtest.running && 'muted')}>{fmtNum(down.value)}<small>{down.units}</small></span></div>
            <span className="stat-icon tone-accent"><ArrowDown size={15} /></span>
          </div>
          <div className="muted mt-8" style={{ fontSize: 12.5 }}>Last tested {timeAgo(net?.speed?.date)}</div>
        </Card>
        <Card>
          <div className="row-between">
            <div className="speed-big"><span className="lbl"><ArrowUp size={13} /> Upload</span>
              <span className={cx('val', speedtest.running && 'muted')}>{fmtNum(up.value)}<small>{up.units}</small></span></div>
            <span className="stat-icon tone-accent"><ArrowUp size={15} /></span>
          </div>
          <div className="muted mt-8" style={{ fontSize: 12.5 }}>Measured by eero from your gateway</div>
        </Card>
        <Card>
          <div className="row-between">
            <div className="speed-big"><span className="lbl"><Globe size={13} /> Status</span>
              <span className="val" style={{ fontSize: 26 }}>{net ? (ispUp ? 'Online' : 'Offline') : '—'}</span></div>
            <span className={cx('stat-icon', ispUp ? 'tone-good' : 'tone-bad')}><Globe size={15} /></span>
          </div>
          <div className="muted mt-8" style={{ fontSize: 12.5 }}>{net?.geo_ip?.isp ?? 'Internet provider'}</div>
        </Card>
      </div>

      <PlanCard down={down.value} up={up.value} />
      <div className="mt-16"><SpeedTestsCard rows={speedRows} /></div>

      <DataCapCard />
      <div className="mt-16"><OutagesCard /></div>

      <div className="grid g-2">
        <Card title="Download history" icon={ArrowDown} subtitle="Speed test results, last 90 days, Mbps">
          {histLoading ? <Skeleton h={180} /> : rows.length ? (
            <LineChart label="Download speed" data={rows.map((r) => ({ x: r.date, y: r.down }))} xLabel={shortDate} unit="Mbps" color="var(--series-1)" />
          ) : <div className="chart-empty">{histErr ? 'Speed history isn’t available for this network.' : 'Run a speed test to start a history.'}</div>}
        </Card>
        <Card title="Upload history" icon={ArrowUp} subtitle="Speed test results, last 90 days, Mbps">
          {histLoading ? <Skeleton h={180} /> : rows.length ? (
            <LineChart label="Upload speed" data={rows.map((r) => ({ x: r.date, y: r.up }))} xLabel={shortDate} unit="Mbps" color="var(--series-1)" />
          ) : <div className="chart-empty">{histErr ? 'Speed history isn’t available for this network.' : 'Run a speed test to start a history.'}</div>}
        </Card>
      </div>

      <div className="grid g-2">
        <Card title="Connection details" icon={Server}>
          {!net ? <Skeleton h={160} /> : (
            <KV items={[
              ['Public IPv4', publicIp ? <span className="row" style={{ justifyContent: 'flex-end' }}><span className="mono">{publicIp}</span><CopyButton text={publicIp} /></span> : '—'],
              // oxlint-disable-next-line react/jsx-key -- KV rows are keyed inside <KV>
              ['IPv6', <span className="mono">{net.ip_settings?.ipv6 ?? (net.ipv6_upstream ? 'Enabled' : 'Off')}</span>],
              // oxlint-disable-next-line react/jsx-key -- KV rows are keyed inside <KV>
              ['Gateway eero', <span className="mono">{net.gateway_ip ?? net.lease?.dhcp?.router ?? '—'}</span>],
              ['WAN type', wanType(net)],
              ['Router mode', routerMode(net)],
              ['DNS', net.dns?.mode === 'custom' ? <span className="mono">{(net.dns?.custom?.ips ?? []).join(', ')}</span> : 'Automatic (from ISP)'],
              // oxlint-disable-next-line react/jsx-key -- KV rows are keyed inside <KV>
              ['Internet health', <Badge tone={ispUp ? 'good' : 'bad'}>{ispUp ? 'Healthy' : 'Down'}</Badge>],
            ]} />
          )}
        </Card>
        <Card title="Provider & location" icon={MapPin}>
          {!net ? <Skeleton h={160} /> : (
            <KV items={[
              ['ISP', net.geo_ip?.isp],
              ['City', net.geo_ip?.city],
              ['Region', net.geo_ip?.region ?? net.geo_ip?.regionName],
              ['Country', net.geo_ip?.countryName ?? net.geo_ip?.country],
              ['Time zone', net.timezone?.value],
            ]} />
          )}
        </Card>
      </div>
    </div>
  );
}
