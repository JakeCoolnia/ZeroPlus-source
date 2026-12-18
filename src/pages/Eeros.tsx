import { useEffect, useState } from 'react';
import { Cable, Info, Lightbulb, LightbulbOff, Locate, MapPin, Power, Router, Trash2, Wifi } from 'lucide-react';
import { useAction, useAlive, useApp, useDevices, useEeros, useGuard } from '../state';
import { eero, eeroMore, list } from '../lib/api';
import { TypedConfirm } from './settings/Account';
import { useQuery } from '../lib/query';
import { useFocusTarget } from '../lib/focus';
import { deviceName, isOnline, timeAgo } from '../lib/format';
import { Badge, Button, Card, CopyButton, Drawer, Empty, ErrorState, Field, Input, KV, PageHeader, SignalBars, Skeleton, StatusDot, cx } from '../components/ui';

const uptimeText = (s: number) => {
  const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60);
  return d ? `${d}d ${h}h` : h ? `${h}h ${m}m` : `${m}m`;
};
const speedText = (v?: string | null) => (v ? String(v).replace(/^P/, '').replace(/^(\d+)$/, (n) => (+n >= 1000 ? `${+n / 1000} Gbps` : `${n} Mbps`)) : '—');
const bandName = (k: string) => (/2_?4/i.test(k) ? '2.4 GHz' : /6/i.test(k) ? '6 GHz' : /5/i.test(k) ? (/low/i.test(k) ? '5 GHz low' : /high/i.test(k) ? '5 GHz high' : '5 GHz') : k);

/** Rename, status light brightness. */
function EeroManage({ e }: { e: any }) {
  const { run, busy } = useAction();
  const [loc, setLoc] = useState(e.location ?? '');
  const [bright, setBright] = useState<number>(e.led_brightness ?? 100);
  useEffect(() => { setLoc(e.location ?? ''); setBright(e.led_brightness ?? 100); }, [e.url, e.location, e.led_brightness]);
  return (
    <>
      <Field label="Room name">
        <div className="row">
          <Input value={loc} onChange={(ev) => setLoc(ev.target.value)} placeholder="e.g. Living room" />
          <Button variant="primary" disabled={!loc.trim() || loc === e.location} loading={busy === 'rename'} onClick={() => run('rename', () => eero.renameEero(e, loc.trim()), 'eero renamed.')}>Save</Button>
        </div>
      </Field>
      <Field label={`Status light brightness · ${e.led_on ? `${bright}%` : 'off'}`} hint="Turning brightness to 0 is the same as turning the light off.">
        <div className="row">
          <input type="range" min={0} max={100} step={10} value={bright} onChange={(ev) => setBright(+ev.target.value)} style={{ flex: 1, accentColor: 'var(--accent)' }} />
          <Button disabled={bright === (e.led_brightness ?? 100)} loading={busy === 'bright'} onClick={() => run('bright', () => eero.setEeroBrightness(e, bright), 'Brightness saved.')}>Apply</Button>
        </div>
      </Field>
    </>
  );
}

/** eero's placement test (a /2.3 write that can take up to a minute; nothing restarts). */
function PlacementTest({ e }: { e: any }) {
  const { nid, toast } = useApp();
  const [state, setState] = useState<{ running: boolean; rating?: string | null; advice?: string | null; status?: string; empty?: boolean }>({ running: false });
  const alive = useAlive();
  const pending = (r: any) => /^(running|in_progress|pending|started|queued|testing)$/i.test(String(r?.status ?? ''));
  const pick = (r: any) => ({ rating: r?.rating ?? r?.placement_rating ?? r?.result?.rating ?? null, advice: r?.advice ?? r?.recommendation ?? r?.result?.recommendation ?? null, status: r?.status });
  const runIt = async () => {
    setState({ running: true });
    try {
      let r: any = await eeroMore.startPlacementTest(nid!, e);
      for (let i = 0; i < 20 && (pending(r) || (!r?.rating && !r?.placement_rating && !r?.result)); i++) {
        await new Promise((res) => setTimeout(res, 3000));
        if (!alive.current) return; // panel closed: stop polling
        r = await eeroMore.placementResult(nid!, e);
        if (!pending(r) && (r?.rating || r?.placement_rating || r?.result || r?.status)) break;
      }
      const result = pick(r);
      // Some networks accept the test but never return a rating (eero answers an empty list).
      setState({ running: false, ...result, empty: !result.rating && !result.advice && !result.status });
    } catch (err: any) {
      setState({ running: false });
      toast(err?.message || 'Placement test failed.', 'bad');
    }
  };
  const tone = /strong|good/i.test(String(state.rating)) ? 'good' : /fair/i.test(String(state.rating)) ? 'warn' : state.rating ? 'bad' : 'neutral';
  return (
    <>
      <h4 style={{ margin: '22px 0 10px', fontSize: 13.5 }}>Placement</h4>
      <div className="row">
        <Button size="sm" icon={MapPin} loading={state.running} onClick={runIt}>{state.running ? 'Testing (up to a minute)…' : 'Test placement'}</Button>
        {state.rating && <Badge tone={tone as any}>{String(state.rating).replace(/_/g, ' ')}</Badge>}
        {!state.running && !state.rating && state.status && <span className="muted" style={{ fontSize: 12.5 }}>eero: {String(state.status).replace(/_/g, ' ')}</span>}
      </div>
      {state.advice && <p className="muted" style={{ fontSize: 12.5, marginTop: 8 }}>{state.advice}</p>}
      {state.empty && <p className="muted" style={{ fontSize: 12.5, marginTop: 8 }}>eero accepted the test but didn’t send back a rating for this eero. It may not offer placement ratings on your network.</p>}
      <p className="muted" style={{ fontSize: 12, marginTop: 6 }}>eero rates where this eero sits (poor, fair, good or strong). Nothing restarts.</p>
    </>
  );
}

function RemoveEero({ e, only }: { e: any; only: boolean }) {
  const { run, busy } = useAction();
  const [open, setOpen] = useState(false);
  const blocked = e.gateway && !only;
  return (
    <>
      <h4 style={{ margin: '22px 0 10px', fontSize: 13.5 }}>Danger zone</h4>
      <SettingRowLite title="Remove this eero" desc={blocked ? 'This is your gateway. Remove the other eeros first, or replace the gateway in the eero app.' : 'Removes it from your network and factory-resets it. Adding it back needs the eero app.'}>
        <Button size="sm" variant="danger" icon={Trash2} disabled={blocked} onClick={() => setOpen(true)}>Remove…</Button>
      </SettingRowLite>
      <TypedConfirm open={open} onClose={() => setOpen(false)} title={`Remove ${e.location}?`} word={e.location}
        body={`${e.location} is removed from your network and reset. Devices on it move to your other eeros${e.gateway ? ', and as your only eero, your network goes offline' : ''}. This can’t be undone here.`}
        actionLabel="Remove eero" busy={busy === 'remove'} onConfirm={async () => { if (await run('remove', () => eeroMore.removeEero(e), `${e.location} removed.`)) setOpen(false); }} />
    </>
  );
}

function SettingRowLite({ title, desc, children }: { title: string; desc: string; children: React.ReactNode }) {
  return (
    <div className="row-between" style={{ alignItems: 'flex-start' }}>
      <div><div style={{ fontWeight: 560 }}>{title}</div><div className="muted" style={{ fontSize: 12.5 }}>{desc}</div></div>
      {children}
    </div>
  );
}

function EeroRadios({ e }: { e: any }) {
  const rows = Object.entries(e.radio_channel_stats ?? {}) as [string, any][];
  if (!rows.length) return null;
  return (
    <>
      <h4 style={{ margin: '22px 0 10px', fontSize: 13.5 }}>Radios</h4>
      <table className="table">
        <thead><tr><th>Band</th><th className="num">Channel</th><th className="num">Width</th><th className="num">Busy</th><th className="num">Power</th><th className="num">Devices</th></tr></thead>
        <tbody>
          {rows.map(([k, s]) => (
            <tr key={k}><td>{bandName(k)}</td><td className="num mono">{s?.channel ?? '—'}</td><td className="num mono">{s?.channel_width ? `${s.channel_width} MHz` : '—'}</td>
              <td className="num mono">{s?.channel_utilization != null ? `${s.channel_utilization}%` : '—'}</td><td className="num mono">{s?.tx_power != null ? `${s.tx_power} dBm` : '—'}</td><td className="num mono">{s?.client_count ?? '—'}</td></tr>
          ))}
        </tbody>
      </table>
    </>
  );
}

function EeroPorts({ e }: { e: any }) {
  const { mode } = useApp();
  const { run, busy } = useAction();
  const guard = useGuard();
  const q = useQuery(`eero:${mode}:${e.url}:ports`, () => eero.eeroConnections(e));
  const ports = (q.data?.ports?.interfaces ?? []) as any[];
  if (q.error || (!q.loading && !ports.length)) return null;
  // Only the per-port actions Mesh UI accepts for this endpoint (it drops others, e.g. port security).
  const PORT_ACTIONS = new Set(['ENABLE_PORT', 'DISABLE_PORT', 'ENABLE_DATA', 'DISABLE_DATA', 'ENABLE_POE', 'DISABLE_POE', 'RESTART_POWER']);
  const actionsOf = (p: any): string[] => (Array.isArray(p.actions) ? p.actions : [])
    .map((a: any) => String(typeof a === 'string' ? a : a?.type ?? a?.action ?? '').toUpperCase())
    .filter((t: string) => PORT_ACTIONS.has(t));
  const label = (a: string) => a.toLowerCase().replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase());
  return (
    <>
      <h4 style={{ margin: '22px 0 10px', fontSize: 13.5 }}>Ethernet ports</h4>
      {q.loading ? <Skeleton h={60} /> : (
        <div className="feed">
          {ports.map((p) => (
            <div key={p.interface_number} className="feed-item" style={{ alignItems: 'flex-start' }}>
              <span className="feed-ico stat-icon"><Cable size={14} /></span>
              <div style={{ flex: 1, minWidth: 0 }}>
                <b>Port {p.name ?? p.interface_number}{p.is_upstream && <Badge tone="accent">{p.port_status === 'WAN' ? 'Internet (WAN)' : 'Upstream'}</Badge>}</b>
                <div className="muted" style={{ fontSize: 12 }}>
                  {String(p.port_status ?? '').replace(/_/g, ' ').toLowerCase() || 'unknown'} · {speedText(p.negotiated_speed)} of {speedText(p.supported_speed)}
                </div>
                {actionsOf(p).length > 0 && (
                  <div className="row mt-8" style={{ flexWrap: 'wrap' }}>
                    {actionsOf(p).map((a) => (
                      <Button key={a} size="sm" variant="ghost" loading={busy === `${p.interface_number}:${a}`} onClick={async () => {
                        if (await guard({ title: `${label(a)} on port ${p.name}?`, body: p.is_upstream ? 'This is the eero’s upstream port. Changing it can take this eero (or your whole network) offline.' : 'Devices plugged into this port may lose their connection.', confirmLabel: label(a), danger: true }))
                          run(`${p.interface_number}:${a}`, () => eero.portAction(e, p.interface_number, a), `${label(a)} sent.`);
                      }}>{label(a)}</Button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </>
  );
}

function EeroFirmware({ e }: { e: any }) {
  const { mode } = useApp();
  const q = useQuery(`eero:${mode}:${e.url}:fw`, () => eero.firmwareHistory(e));
  const rows = list(q.data);
  if (q.error || (!q.loading && !rows.length)) return null;
  return (
    <>
      <h4 style={{ margin: '22px 0 10px', fontSize: 13.5 }}>Firmware history</h4>
      {q.loading ? <Skeleton h={60} /> : (
        <div className="feed">
          {rows.map((r: any) => (
            <div key={r.id ?? r.timestamp} className="feed-item">
              <div style={{ minWidth: 0, flex: 1 }}>
                <div className="mono" style={{ fontSize: 12.5 }}>{String(r.firmware_version ?? '').split('+')[0]}</div>
                <div className="muted" style={{ fontSize: 12 }}>{r.update_type ?? 'update'}{r.duration_seconds ? ` · ${Math.round(r.duration_seconds / 60)} min` : ''}</div>
              </div>
              <Badge tone={String(r.outcome ?? r.status).toLowerCase().includes('success') || r.status === 'completed' ? 'good' : 'warn'}>{r.outcome ?? r.status}</Badge>
              <span className="when">{timeAgo(r.finished_at ?? r.timestamp)}</span>
            </div>
          ))}
        </div>
      )}
    </>
  );
}
import { DeviceIcon } from '../components/DeviceIcon';
import { ScheduledRestartCard } from '../components/ScheduledRestart';

export default function Eeros() {
  const { nid } = useApp();
  const { data: eeros, error, refetch } = useEeros();
  const { data: devices } = useDevices();
  const { run, busy } = useAction();
  const guard = useGuard();
  const [detail, setDetail] = useState<any>(null);
  // Quick search opens an eero here (once the list has loaded).
  const [focusUrl, setFocusUrl] = useState<string | null>(null);
  useFocusTarget('eeros', setFocusUrl);
  useEffect(() => {
    const e = focusUrl && eeros?.find((x) => x.url === focusUrl);
    if (e) { setDetail(e); setFocusUrl(null); }
  }, [focusUrl, eeros]);

  const reboot = async (e: any) => {
    if (await guard({ title: `Restart ${e.location}?`, body: 'Devices connected to this eero will move to another eero or drop briefly.', confirmLabel: 'Restart', danger: true }))
      run(`reboot:${e.url}`, () => eero.rebootEero(e.url), `${e.location} is restarting.`);
  };

  const clientsOf = (e: any) => (devices ?? []).filter((d) => d.connected && d.source?.url === e.url);

  return (
    <div className="page">
      <PageHeader title="eeros" subtitle={eeros ? `${eeros.length} eero${eeros.length === 1 ? '' : 's'} in your mesh` : 'Your mesh hardware'}
        actions={<Button icon={Power} loading={busy === 'reboot-all'} onClick={async () => {
          if (await guard({ title: 'Restart all eeros?', body: 'Your whole network goes offline for a few minutes.', confirmLabel: 'Restart all', danger: true }))
            run('reboot-all', () => eero.rebootNetwork(nid!), 'Network restart started.');
        }}>Restart all</Button>} />

      {error && !eeros ? <Card><ErrorState error={error} onRetry={refetch} /></Card> : !eeros ? (
        <div className="grid g-2">{[0, 1].map((i) => <Card key={i}><Skeleton h={170} /></Card>)}</div>
      ) : eeros.length === 0 ? <Card><Empty icon={Router} title="No eeros found" /></Card> : (
        <div className="grid g-2">
          {[...eeros].sort((a, b) => Number(!!b.gateway) - Number(!!a.gateway)).map((e) => {
            const online = isOnline(e.status);
            const bars = Math.round(((e.mesh_quality_bars ?? 0) / 5) * 4);
            const clients = clientsOf(e);
            return (
              <section key={e.url} className="card eero-card">
                <div className="eero-head">
                  <div className="eero-img"><Router size={22} className="muted" /><span className={cx('led', e.led_on && 'on')} /></div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <h3>{e.location || e.serial}{e.gateway && <Badge tone="accent">Gateway</Badge>}</h3>
                    <p>{e.model ?? 'eero'} · <span className="mono">{e.os_version ?? '—'}</span></p>
                  </div>
                  <div className="row" style={{ flexDirection: 'column', alignItems: 'flex-end', gap: 4 }}>
                    <Badge tone={online ? 'good' : 'bad'}><StatusDot tone={online ? 'good' : 'bad'} />{online ? 'Online' : 'Offline'}</Badge>
                    {e.update_available && <Badge tone="warn">Update ready</Badge>}
                  </div>
                </div>
                <div className="eero-metrics">
                  <div className="eero-metric"><span>Devices</span><b>{clients.length || e.connected_clients_count || 0}</b></div>
                  <div className="eero-metric"><span>Mesh signal</span><b>{e.gateway || e.wired ? <><Cable size={14} className="muted" />Wired</> : <><SignalBars bars={bars} />{['Poor', 'Weak', 'Fair', 'Good', 'Excellent'][bars]}</>}</b></div>
                  <div className="eero-metric"><span>IP address</span><b className="mono" style={{ fontSize: 13 }}>{e.ip_address ?? '—'}</b></div>
                </div>
                <div className="eero-buttons">
                  <Button size="sm" icon={Power} loading={busy === `reboot:${e.url}`} onClick={() => reboot(e)}>Restart</Button>
                  <Button size="sm" icon={e.led_on ? LightbulbOff : Lightbulb} loading={busy === `led:${e.url}`}
                    onClick={() => run(`led:${e.url}`, () => eero.setEeroLed(e.url, !e.led_on), e.led_on ? 'Status light turned off.' : 'Status light turned on.')}>
                    {e.led_on ? 'Light off' : 'Light on'}
                  </Button>
                  <Button size="sm" icon={Locate} loading={busy === `find:${e.url}`} title="Blink this eero’s light blue and white for 30 seconds"
                    onClick={() => run(`find:${e.url}`, () => eero.findEero(e), `${e.location} is blinking.`)}>Find</Button>
                  <Button size="sm" icon={Info} onClick={() => setDetail(e)}>Details</Button>
                </div>
              </section>
            );
          })}
        </div>
      )}

      {eeros && eeros.length > 0 && <ScheduledRestartCard />}

      <Drawer open={!!detail} title={detail?.location ?? 'eero'} onClose={() => setDetail(null)}>
        {detail && <EeroManage e={eeros?.find((x) => x.url === detail.url) ?? detail} />}
        {detail && (
          <>
            <h4 style={{ margin: '22px 0 10px', fontSize: 13.5 }}>Details</h4>
            <KV items={[
              ['Model', detail.model],
              // oxlint-disable-next-line react/jsx-key -- KV rows are keyed inside <KV>
              ['Model number', <span className="mono">{detail.model_number}</span>],
              // oxlint-disable-next-line react/jsx-key -- KV rows are keyed inside <KV>
              ['Serial', <span className="row" style={{ justifyContent: 'flex-end' }}><span className="mono">{detail.serial}</span><CopyButton text={detail.serial ?? ''} /></span>],
              // oxlint-disable-next-line react/jsx-key -- KV rows are keyed inside <KV>
              ['MAC address', <span className="mono">{detail.mac_address}</span>],
              // oxlint-disable-next-line react/jsx-key -- KV rows are keyed inside <KV>
              ['IP address', <span className="mono">{detail.ip_address}</span>],
              // oxlint-disable-next-line react/jsx-key -- KV rows are keyed inside <KV>
              ['Firmware', <span className="mono">{detail.os_version}</span>],
              ['Role', detail.gateway ? 'Gateway' : 'Satellite'],
              ['Backhaul', detail.backhaul ?? (detail.wired ? 'Wired' : 'Wireless')],
              ['Status light', detail.led_on ? 'On' : 'Off'],
              ['Last restart', timeAgo(detail.last_reboot)],
              ['Uptime', detail.uptime?.since_last_reboot_s ? uptimeText(detail.uptime.since_last_reboot_s) : '—'],
            ]} />
            <PlacementTest e={detail} />
            <EeroRadios e={detail} />
            <EeroPorts e={detail} />
            <EeroFirmware e={detail} />
            <RemoveEero e={detail} only={(eeros ?? []).length <= 1} />
            <h4 style={{ margin: '22px 0 10px', fontSize: 13.5 }}>Connected devices ({clientsOf(detail).length})</h4>
            <div className="feed">
              {clientsOf(detail).map((d) => (
                <div key={d.mac} className="feed-item">
                  <DeviceIcon d={d} size={14} />
                  <span>{deviceName(d)}</span>
                  <span className="when">{d.wireless === false ? <span className="row"><Cable size={13} />Wired</span> : <span className="row"><Wifi size={13} />{d.interface?.frequency ? `${d.interface.frequency} GHz` : 'Wi‑Fi'}</span>}</span>
                </div>
              ))}
              {clientsOf(detail).length === 0 && <span className="muted">No devices on this eero right now.</span>}
            </div>
          </>
        )}
      </Drawer>
    </div>
  );
}
