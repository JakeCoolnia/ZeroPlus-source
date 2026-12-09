import { Cable, Layers, Lightbulb, Map as MapIcon, Radio, Router, Wifi } from 'lucide-react';
import { useApp, useDevices, useEeros } from '../state';
import { eeroMore } from '../lib/api';
import { useQuery } from '../lib/query';
import { QUALITY, band, deviceName, isOnline, signalBars, signalDbm } from '../lib/format';
import { signalHistory, sparkPath } from '../lib/signalHistory';
import { Badge, Card, Empty, Meter, PageHeader, SignalBars, Skeleton, StatusDot, TableWrap } from '../components/ui';
import { DeviceIcon } from '../components/DeviceIcon';

/** A device's link score 0–100 from eero's connectivity.score (0–1) or score_bars (0–5). */
const linkScore = (d: any) => {
  const s = d.connectivity?.score, b = d.connectivity?.score_bars;
  const v = typeof s === 'number' ? s * 100 : typeof b === 'number' ? b * 20 : null;
  return v == null ? null : Math.max(0, Math.min(100, v));
};
const GEN_LABEL: Record<number, string> = { 7: 'Wi‑Fi 7', 6: 'Wi‑Fi 6/6E', 5: 'Wi‑Fi 5', 4: 'Wi‑Fi 4' };

function Spark({ mac }: { mac: string }) {
  const pts = signalHistory(mac);
  const path = sparkPath(pts);
  if (!path) return <span className="muted" style={{ fontSize: 12 }}>collecting…</span>;
  const vals = pts.map((p) => p[1]);
  return (
    <span className="row" style={{ gap: 6 }} title={`${pts.length} samples · low ${Math.min(...vals)} dBm · high ${Math.max(...vals)} dBm`}>
      <svg width={90} height={22}><path d={path} fill="none" stroke="var(--series-1)" strokeWidth={1.6} /></svg>
      <span className="muted mono" style={{ fontSize: 11 }}>{Math.min(...vals)}…{Math.max(...vals)}</span>
    </span>
  );
}

// Status palette (reserved roles) for the quality distribution.
const TIERS = [
  { key: 'excellent', label: 'Excellent', color: 'var(--status-good)', test: (b: number) => b >= 4 },
  { key: 'good', label: 'Good', color: '#5fbf5f', test: (b: number) => b === 3 },
  { key: 'fair', label: 'Fair', color: 'var(--status-warn)', test: (b: number) => b === 2 },
  { key: 'weak', label: 'Weak', color: 'var(--status-critical)', test: (b: number) => b <= 1 },
];

export default function SignalPage() {
  const { go } = useApp();
  const { data: eeros } = useEeros();
  const { data: devices } = useDevices();
  const wireless = (devices ?? []).filter((d) => d.connected && d.wireless !== false);
  const withBars = wireless.map((d) => ({ d, bars: signalBars(d), dbm: signalDbm(d) })).sort((a, b) => (a.dbm ?? -999) - (b.dbm ?? -999));
  const tiers = TIERS.map((t) => ({ ...t, n: withBars.filter((x) => t.test(x.bars)).length }));
  const weak = withBars.filter((x) => x.bars <= 1);
  const bands = ['2.4 GHz', '5 GHz', '6 GHz'].map((b) => ({ b, n: wireless.filter((d) => band(d) === b).length }));
  const { nid, mode } = useApp();
  const gen = useQuery(nid ? `net:${nid}:${mode}:genscan` : null, () => eeroMore.generationScan(nid!));
  // Coverage per room: each eero's mean link score over its wireless devices (as Mesh UI computes it).
  const rooms = (eeros ?? []).map((e) => {
    const ds = wireless.filter((d) => d.source?.url === e.url);
    const scores = ds.map(linkScore).filter((x): x is number => x != null);
    return { e, devices: ds.length, score: scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : null, weak: ds.filter((d) => signalBars(d) <= 1) };
  });
  const generations = Array.isArray(gen.data?.devices_per_wifi_version) ? gen.data.devices_per_wifi_version.map((g: any) => ({ v: g.wifi_version, n: (g.devices ?? []).length })) : [];

  return (
    <div className="page">
      <PageHeader title="Signal" subtitle="Wi‑Fi quality across your mesh and devices" />

      <div className="grid g-main">
        <Card title="Device signal quality" icon={Wifi} subtitle={`${wireless.length} wireless devices online`}>
          {!devices ? <Skeleton h={90} /> : wireless.length === 0 ? <Empty title="No wireless devices online" /> : (
            <>
              <div className="sig-dist" role="img" aria-label="Signal quality distribution">
                {tiers.filter((t) => t.n).map((t) => <div key={t.key} style={{ flex: t.n, background: t.color }} title={`${t.label}: ${t.n}`} />)}
              </div>
              <div className="sig-legend">
                {tiers.map((t) => <div key={t.key}><b>{t.n}</b><i style={{ background: t.color }} />{t.label}</div>)}
              </div>
            </>
          )}
        </Card>
        <Card title="Bands in use" icon={Radio}>
          {!devices ? <Skeleton h={90} /> : (
            <div className="bar-list">
              {bands.map(({ b, n }) => (
                <div key={b} className="bar-list-row" style={{ gridTemplateColumns: '70px 1fr 30px' }}>
                  <span className="name">{b}</span>
                  <div className="hbar" style={{ width: `${wireless.length ? (n / wireless.length) * 100 : 0}%` }} />
                  <span className="v">{n}</span>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      {weak.length > 0 && (
        <div className="notice notice-warn mt-16">
          <Lightbulb size={16} />
          <div>
            <strong>{weak.length} device{weak.length === 1 ? ' has' : 's have'} a weak signal</strong>
            <div>{weak.map((x) => deviceName(x.d)).join(', ')}. Try moving {weak.length === 1 ? 'it' : 'them'} closer to an eero, or add an eero nearby. <button className="linklike" onClick={() => go('eeros')}>See eeros</button></div>
          </div>
        </div>
      )}

      <div className="grid g-main">
        <Card title="Coverage by room" icon={MapIcon} subtitle="Average link quality of the wireless devices on each eero (0–100)">
          {!eeros ? <Skeleton h={100} /> : (
            <div className="bar-list">
              {rooms.map(({ e, devices: n, score, weak: w }) => (
                <div key={e.url}>
                  <div className="row-between" style={{ fontSize: 13 }}>
                    <b>{e.location}</b>
                    <span className="muted">{n} wireless device{n === 1 ? '' : 's'}{score != null ? ` · ${score}/100` : ''}</span>
                  </div>
                  <div className="mt-8"><Meter value={score ?? 0} tone={score == null ? 'accent' : score >= 70 ? 'good' : score >= 45 ? 'warn' : 'bad'} /></div>
                  {w.length > 0 && <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>Weak: {w.map((d) => deviceName(d)).join(', ')}</div>}
                  {n === 0 && <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>No wireless devices on this eero right now.</div>}
                </div>
              ))}
            </div>
          )}
        </Card>
        <Card title="Wi‑Fi generations" icon={Layers} subtitle="Newest Wi‑Fi each device connects with">
          {gen.loading ? <Skeleton h={80} /> : generations.length ? (
            <div className="bar-list">
              {generations.map((g: any) => (
                <div key={g.v} className="bar-list-row" style={{ gridTemplateColumns: '90px 1fr 30px' }}>
                  <span className="name">{GEN_LABEL[g.v] ?? `Wi‑Fi ${g.v}`}</span>
                  <div className="hbar" style={{ width: `${(g.n / Math.max(1, ...generations.map((x: any) => x.n))) * 100}%` }} />
                  <span className="v">{g.n}</span>
                </div>
              ))}
            </div>
          ) : <span className="muted">eero doesn’t offer the Wi‑Fi generation scan for this network.</span>}
        </Card>
      </div>

      <Card title="Mesh backhaul" icon={Router} subtitle="How strongly each eero talks to the rest of the mesh">
        {!eeros ? <Skeleton h={120} /> : (
          <div className="grid g-3" style={{ gap: 12 }}>
            {eeros.map((e) => {
              const bars = Math.round(((e.mesh_quality_bars ?? 0) / 5) * 4);
              const wired = e.gateway || e.wired;
              return (
                <div key={e.url} className="eero-metric" style={{ padding: 14 }}>
                  <div className="row-between">
                    <b style={{ margin: 0 }}>{e.location}</b>
                    <StatusDot tone={isOnline(e.status) ? 'good' : 'bad'} />
                  </div>
                  <div className="row mt-8" style={{ gap: 10 }}>
                    {wired ? <><Cable size={16} className="muted" /><span>Wired{e.gateway ? ' · Gateway' : ''}</span></> : <><SignalBars bars={bars} size={16} /><span>{QUALITY[bars]}</span></>}
                  </div>
                  <span style={{ marginTop: 6 }}>{e.connected_clients_count ?? 0} devices · {e.model}</span>
                </div>
              );
            })}
          </div>
        )}
      </Card>

      <Card title="Every wireless device" icon={Wifi} subtitle="Weakest first" pad={false}>
        {!devices ? <div style={{ padding: 16 }}><Skeleton h={120} /></div> : (
          <TableWrap label="Every wireless device">
            <table className="table">
              <thead><tr><th>Device</th><th>Connected to</th><th>Band</th><th>Quality</th><th className="num">Signal</th><th className="num">Link rate</th><th>Last 48 h (on this PC)</th></tr></thead>
              <tbody>
                {withBars.map(({ d, bars, dbm }) => (
                  <tr key={d.mac}>
                    <td><div className="cell-main"><DeviceIcon d={d} size={14} /><span className="t">{deviceName(d)}</span></div></td>
                    <td>{d.source?.location ?? '—'}</td>
                    <td>{band(d) ?? '—'}</td>
                    <td><span className="row"><SignalBars bars={bars} /><Badge tone={bars >= 3 ? 'good' : bars === 2 ? 'warn' : 'bad'}>{QUALITY[bars]}</Badge></span></td>
                    <td className="num mono">{dbm != null ? `${dbm} dBm` : '—'}</td>
                    <td className="num mono">{d.connectivity?.rx_bitrate ?? '—'}</td>
                    <td><Spark mac={d.mac} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableWrap>
        )}
      </Card>
    </div>
  );
}
