import { Fragment, useMemo, useState, type ReactNode } from 'react';
import { Activity, Ban, Cable, ClipboardCopy, Eye, Info, Pause, Pin, Play, Power, Router, Search, Share2, ShieldBan, Smartphone, StickyNote, Timer, Wifi } from 'lucide-react';
import { useAction, useApp, useDevices, useGuard, useNetwork, useProfiles, useUsage24h } from '../state';
import { appApi, bridge, eero, macKey as noteKey } from '../lib/api';
import { band, deviceName, fmtBytes, signalBars, signalDbm, timeAgo } from '../lib/format';
import { Badge, Button, Card, CopyButton, cx, Drawer, Empty, ErrorState, Field, Input, KV, PageHeader, Segmented, Select, SignalBars, Skeleton, TableWrap, Toggle } from '../components/ui';
import { DEVICE_TYPES, DeviceIcon } from '../components/DeviceIcon';
import { invalidate } from '../lib/query';
import { useContextMenu, type MenuItem } from '../components/ContextMenu';
import { requestFocus, useFocusTarget } from '../lib/focus';
import { useNotes } from '../lib/notes';
import { DeviceNote, DeviceTimeline } from '../components/DeviceTimeline';
import { PAUSE_CHOICES, deviceTarget, deviceTimerKey, usePauseTimers } from '../lib/pauseTimers';
import { PauseForSelect, PauseLeft, timedPause } from '../components/PauseFor';

type Filter = 'all' | 'online' | 'offline' | 'paused' | 'wireless' | 'wired' | 'guest' | 'blocked';
type Sort = 'name' | 'usage' | 'signal' | 'ip';

const VIEW_KEY = 'meshdeck.devices.view';
function readView(): { sort: Sort; group: boolean } {
  try { return { sort: 'name', group: false, ...JSON.parse(localStorage.getItem(VIEW_KEY) || '{}') }; } catch { return { sort: 'name', group: false }; }
}

const macKey = (d: any) => String(d?.mac ?? '').toLowerCase();
/** For sorting by signal: wired is the best link, then the strongest Wi‑Fi. */
const linkScore = (d: any) => (d.wireless === false ? 1 : signalDbm(d) ?? -999);
const ipNum =(ip?: string) => (ip ? ip.split('.').reduce((a, o) => a * 256 + (Number(o) || 0), 0) : Infinity);
const BANDS = [
  { b: '2.4 GHz', color: 'var(--series-2)' },
  { b: '5 GHz', color: 'var(--series-1)' },
  { b: '6 GHz', color: 'var(--accent-2)' },
];

export default function Devices() {
  const timers = usePauseTimers();
  const { data: devices, error, refetch } = useDevices();
  const { byMac } = useUsage24h();
  const used = (d: any) => { const u = byMac.get(macKey(d)); return u ? u.down + u.up : null; };
  const { run, busy } = useAction();
  const { nid, toast } = useApp();
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<Filter>('online');
  const [selected, setSelected] = useState<string | null>(null);
  const notes = useNotes();
  const menu = useContextMenu();
  const deviceMenu = useDeviceMenu();
  // Quick search and the map's "Show in device list" open a device here.
  useFocusTarget('devices', (mac) => {
    const d = devices?.find((x) => x.mac === mac);
    if (d && !d.connected) setFilter('all');
    setSelected(mac);
  });
  const [view, setViewState] = useState(readView);
  const setView = (patch: Partial<typeof view>) => setViewState((v) => {
    const next = { ...v, ...patch };
    try { localStorage.setItem(VIEW_KEY, JSON.stringify(next)); } catch { /* storage unavailable */ }
    return next;
  });

  // Live speeds: eero reports fresh per-device rates for a few seconds after a burst request.
  const [liveAt, setLiveAt] = useState<number | null>(null);
  const [liveRates, setLiveRates] = useState<Map<string, { down: number; up: number }>>(new Map());
  const [liveBusy, setLiveBusy] = useState(false);
  const [liveWait, setLiveWait] = useState<number | null>(null);
  const live = liveAt != null && Date.now() - liveAt < 5 * 60_000 && liveRates.size > 0;
  const refreshLive = async () => {
    setLiveBusy(true);
    try {
      const rates = await eero.liveRates(nid!, setLiveWait);
      setLiveRates(rates);
      setLiveAt(Date.now());
      toast(rates.size ? `Live speeds from ${rates.size} active device${rates.size === 1 ? '' : 's'}.` : 'eero didn’t report any live speeds. Your devices may be idle right now.', rates.size ? 'good' : 'info');
      invalidate(`net:${nid}`);
    } catch (e: any) {
      toast(e?.message || 'eero didn’t return live speeds.', 'bad');
    } finally {
      setLiveBusy(false);
      setLiveWait(null);
    }
  };
  const liveOf = (d: any) => liveRates.get(macKey(d));
  const fmtMbps = (v: any) => (typeof v === 'number' ? (v >= 10 ? v.toFixed(0) : v.toFixed(1)) : '0');

  const counts = useMemo(() => {
    const d = devices ?? [];
    const on = d.filter((x) => x.connected);
    const wifi = on.filter((x) => x.wireless !== false);
    return {
      all: d.length,
      online: on.length,
      offline: d.length - on.length,
      paused: d.filter((x) => x.paused).length,
      wireless: wifi.length,
      wired: on.length - wifi.length,
      guest: d.filter((x) => x.is_guest).length,
      blocked: d.filter((x) => x.blacklisted).length,
      bands: BANDS.map((x) => ({ ...x, n: wifi.filter((w) => band(w) === x.b).length })),
    };
  }, [devices]);

  const rows = useMemo(() => {
    const t = q.trim().toLowerCase();
    const filtered = (devices ?? []).filter((d) => {
      switch (filter) {
        case 'online': return d.connected;
        case 'offline': return !d.connected;
        case 'paused': return d.paused;
        case 'wireless': return d.connected && d.wireless !== false;
        case 'wired': return d.connected && d.wireless === false;
        case 'guest': return d.is_guest;
        case 'blocked': return d.blacklisted;
        default: return true;
      }
    }).filter((d) => !t || [deviceName(d), d.hostname, d.manufacturer, d.ip, d.mac, d.source?.location, d.profile?.name, notes[noteKey(d.mac)]].some((v) => String(v ?? '').toLowerCase().includes(t)));
    const byName = (a: any, b: any) => deviceName(a).localeCompare(deviceName(b));
    const cmp: Record<Sort, (a: any, b: any) => number> = {
      name: byName,
      usage: (a, b) => (used(b) ?? -1) - (used(a) ?? -1) || byName(a, b),
      // Wired first (best link), then strongest Wi‑Fi signal.
      signal: (a, b) => linkScore(b) - linkScore(a) || byName(a, b),
      ip: (a, b) => ipNum(a.ip) - ipNum(b.ip) || byName(a, b),
    };
    return filtered.sort((a, b) => Number(b.connected) - Number(a.connected) || cmp[view.sort](a, b));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [devices, q, filter, view.sort, byMac, notes]);

  const groups = useMemo(() => {
    if (!view.group) return [{ key: 'all', label: '', items: rows }];
    const m = new Map<string, any[]>();
    for (const d of rows) {
      const k = d.connected ? d.source?.location ?? 'Unknown eero' : 'Offline';
      if (!m.has(k)) m.set(k, []);
      m.get(k)!.push(d);
    }
    return [...m.entries()].sort(([a], [b]) => Number(a === 'Offline') - Number(b === 'Offline') || a.localeCompare(b)).map(([key, items]) => ({ key, label: key, items }));
  }, [rows, view.group]);

  const maxUsed = useMemo(() => Math.max(1, ...rows.map((d) => used(d) ?? 0)), [rows, byMac]); // eslint-disable-line react-hooks/exhaustive-deps
  const current = devices?.find((d) => d.mac === selected) ?? null;
  const cols = live ? 6 : 5;

  return (
    <div className="page">
      <PageHeader title="Devices" subtitle={devices ? `${counts.online} online · ${counts.all} known` : 'Everything on your network'}
        actions={<Button icon={Activity} loading={liveBusy} variant={live ? 'primary' : 'secondary'} onClick={refreshLive}
          title="Asks eero for fresh per-device speeds (takes about 12 seconds, at most once a minute)">
          {liveBusy ? (liveWait ? `eero reports in ${liveWait}s…` : 'Measuring…') : live ? 'Refresh live speeds' : 'Live speeds'}
        </Button>} />

      <div className="grid g-4">
        <DvTile icon={Smartphone} tone="accent" label="Online" value={devices ? counts.online : '—'} sub={devices ? `of ${counts.all} known` : ' '} active={filter === 'online'} onClick={() => setFilter('online')} />
        <DvTile icon={Wifi} label="On Wi‑Fi" value={devices ? counts.wireless : '—'} active={filter === 'wireless'} onClick={() => setFilter('wireless')}
          sub={devices && counts.wireless ? (
            <span className="dv-bands">
              <span className="dv-bandbar">{counts.bands.filter((x) => x.n).map((x) => <i key={x.b} style={{ flex: x.n, background: x.color }} title={`${x.b}: ${x.n}`} />)}</span>
              {counts.bands.filter((x) => x.n).map((x) => <span key={x.b}><i style={{ background: x.color }} />{x.b.replace(' GHz', '')} · {x.n}</span>)}
            </span>
          ) : 'No wireless devices'} />
        <DvTile icon={Cable} label="Wired" value={devices ? counts.wired : '—'} sub="Ethernet to an eero" active={filter === 'wired'} onClick={() => setFilter('wired')} />
        <DvTile icon={counts.blocked ? ShieldBan : Pause} tone={counts.paused || counts.blocked ? 'warn' : undefined} label={counts.blocked ? 'Paused · blocked' : 'Paused'}
          value={devices ? (counts.blocked ? <>{counts.paused}<small>· {counts.blocked}</small></> : counts.paused) : '—'}
          sub={counts.paused ? 'Internet paused' : 'Nothing paused'} active={filter === 'paused' || filter === 'blocked'}
          onClick={() => setFilter(counts.paused || !counts.blocked ? 'paused' : 'blocked')} />
      </div>

      <Card pad={false} className="mt-16">
        <div className="toolbar dv-toolbar">
          <div className="search" style={{ flex: '1 1 220px', maxWidth: 320 }}>
            <Search size={15} />
            <Input placeholder="Search name, IP, MAC, maker, note…" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          <Segmented<Filter> value={filter} onChange={setFilter} options={[
            { value: 'online', label: 'Online', count: counts.online },
            { value: 'all', label: 'All', count: counts.all },
            { value: 'offline', label: 'Offline', count: counts.offline },
            ...(counts.guest ? [{ value: 'guest' as Filter, label: 'Guest', count: counts.guest }] : []),
            ...(counts.blocked ? [{ value: 'blocked' as Filter, label: 'Blocked', count: counts.blocked }] : []),
          ]} />
          <span style={{ flex: 1 }} />
          <label className="dv-sort">
            <span>Sort</span>
            <Select value={view.sort} onChange={(v) => setView({ sort: v as Sort })} options={[
              { value: 'name', label: 'Name' }, { value: 'usage', label: 'Data used' }, { value: 'signal', label: 'Signal' }, { value: 'ip', label: 'IP address' },
            ]} />
          </label>
          <Button size="sm" variant={view.group ? 'primary' : 'secondary'} icon={Router} onClick={() => setView({ group: !view.group })} title="Group devices by the eero they’re connected to">By eero</Button>
        </div>
        {error && !devices ? <ErrorState error={error} onRetry={refetch} /> : !devices ? (
          <div style={{ padding: 16, display: 'grid', gap: 10 }}>{[0, 1, 2, 3, 4].map((i) => <Skeleton key={i} h={40} />)}</div>
        ) : rows.length === 0 ? <Empty icon={Smartphone} title="No devices match">Try a different filter or search.</Empty> : (
          <TableWrap label="Devices">
            <table className="table dv-table">
              <thead>
                <tr>
                  <th>Device</th><th>Connection</th><th className="col-opt">IP address</th>
                  {live && <th className="num">Live ↓ / ↑ Mbps</th>}
                  <th className="dv-usage-h">Data (24h)</th><th className="actions"><span className="sr-only">Internet</span></th>
                </tr>
              </thead>
              <tbody>
                {groups.map((g) => (
                  <Fragment key={g.key}>
                    {view.group && (
                      <tr className="dv-group"><td colSpan={cols}>
                        <span className="row" style={{ gap: 8 }}>{g.key === 'Offline' ? <Eye size={13} /> : <Router size={13} />}<b>{g.label}</b><span className="muted">{g.items.length} device{g.items.length === 1 ? '' : 's'}</span></span>
                      </td></tr>
                    )}
                    {g.items.map((d) => {
                      const u = used(d);
                      return (
                        <tr key={d.mac} className={cx('clickable', !d.connected && 'dv-off')} onClick={() => setSelected(d.mac)}
                          onContextMenu={(e) => menu.open(e, deviceMenu(d, { from: 'devices', openDetails: () => setSelected(d.mac) }))}>
                          <td>
                            <div className="cell-main">
                              <DeviceIcon d={d} />
                              <div style={{ minWidth: 0 }}>
                                <div className="t dv-name">
                                  <span className="ellipsis">{deviceName(d)}</span>
                                  {notes[noteKey(d.mac)] && (
                                    <span className="dv-note-icon" title={notes[noteKey(d.mac)]} role="img" aria-label={`Note: ${notes[noteKey(d.mac)]}`}>
                                      <StickyNote size={12} aria-hidden="true" />
                                    </span>
                                  )}
                                </div>
                                <div className="s dv-sub">
                                  <span className="ellipsis">{d.manufacturer ?? 'Unknown maker'}</span>
                                  {d.profile?.name && <span className="dv-chip">{d.profile.name}</span>}
                                  {d.is_guest && <span className="dv-chip accent">Guest</span>}
                                  {d.paused && <span className="dv-chip warn">Paused</span>}
                                  {d.blacklisted && <span className="dv-chip bad">Blocked</span>}
                                </div>
                              </div>
                            </div>
                          </td>
                          <td>
                            {!d.connected ? <span className="muted dv-conn-s">Seen {timeAgo(d.last_active)}</span> : (
                              <div className="dv-conn">
                                {d.wireless === false ? <span className="dv-link wired" title="Wired"><Cable size={14} /></span> : <SignalBars bars={signalBars(d)} />}
                                <div style={{ minWidth: 0 }}>
                                  <div className="ellipsis">{view.group ? (d.wireless === false ? 'Wired' : band(d) ?? 'Wi‑Fi') : d.source?.location ?? '—'}</div>
                                  <div className="dv-conn-s">{d.wireless === false ? (view.group ? 'Ethernet' : 'Wired') : [view.group ? null : band(d), signalDbm(d) != null ? `${signalDbm(d)} dBm` : null].filter(Boolean).join(' · ') || 'Wi‑Fi'}</div>
                                </div>
                              </div>
                            )}
                          </td>
                          <td className="col-opt mono dv-ip">{d.ip ?? '—'}</td>
                          {live && <td className="num mono">{liveOf(d) ? `${fmtMbps(liveOf(d)!.down)} / ${fmtMbps(liveOf(d)!.up)}` : d.connected ? '0 / 0' : '—'}</td>}
                          <td className="dv-usage">
                            {u != null ? (
                              <>
                                <span className="mono">{fmtBytes(u)}</span>
                                <span className="dv-ubar"><i style={{ width: `${Math.max(2, (u / maxUsed) * 100)}%` }} /></span>
                              </>
                            ) : <span className="muted">—</span>}
                          </td>
                          <td className="actions" onClick={(e) => e.stopPropagation()}>
                            {d.blacklisted ? null : d.paused ? (<>
                              <PauseLeft timer={timers.get(deviceTimerKey(d))} className="dv-pause-left" />
                              <Button size="sm" variant="primary" icon={Play} loading={busy === `pause:${d.mac}`}
                                onClick={() => run(`pause:${d.mac}`, () => eero.updateDevice(nid!, d, { paused: false }), `${deviceName(d)} resumed.`, () => eero.updateDevice(nid!, d, { paused: true }))}>Resume</Button>
                            </>) : (
                              <Button size="sm" variant="ghost" icon={Pause} className="dv-pause" loading={busy === `pause:${d.mac}`} title={`Pause internet for ${deviceName(d)}`} aria-label={`Pause internet for ${deviceName(d)}`}
                                onClick={() => run(`pause:${d.mac}`, () => eero.updateDevice(nid!, d, { paused: true }), `${deviceName(d)} paused.`, () => eero.updateDevice(nid!, d, { paused: false }))} />
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </TableWrap>
        )}
      </Card>
      <DeviceDrawer device={current} onClose={() => setSelected(null)} />
      {menu.element}
    </div>
  );
}

function DvTile({ icon: Icon, label, value, sub, tone, active, onClick }: { icon: any; label: string; value: ReactNode; sub?: ReactNode; tone?: string; active?: boolean; onClick(): void }) {
  return (
    <button type="button" className={cx('stat ov-tile ov-link', active && 'dv-active')} onClick={onClick} aria-pressed={active}>
      <div className="stat-top">
        <span>{label}</span>
        <span className={cx('stat-icon', tone && `tone-${tone}`)}><Icon size={15} /></span>
      </div>
      <div className="stat-value">{value}</div>
      <div className="stat-sub">{sub}</div>
    </button>
  );
}

/**
 * Wake-on-LAN for an offline device: Zero+ sends the "wake up" packet from this PC across the
 * home network. Works for wired devices that have Wake-on-LAN switched on.
 */
export function useWake() {
  const { toast, mode } = useApp();
  const [busy, setBusy] = useState(false);
  const wake = async (d: any) => {
    if (mode === 'demo' || !bridge?.app.wake) return toast('Wake-on-LAN works with a real network in the desktop app.', 'info');
    setBusy(true);
    try {
      const r = await bridge.app.wake(d.mac);
      if (!r.ok) throw new Error(r.error.message);
      toast(`Wake-up signal sent to ${deviceName(d)}. It can take up to a minute to come online.`, 'good');
    } catch (e: any) {
      toast(e?.message || 'Couldn’t send the wake-up signal.', 'bad');
    } finally {
      setBusy(false);
    }
  };
  return { wake, busy };
}

export function WakeButton({ d, compact }: { d: any; compact?: boolean }) {
  const { wake: send, busy } = useWake();
  const wired = d.wireless === false || d.connection_type === 'wired';
  const wake = () => send(d);
  return (
    <div className={compact ? undefined : 'dv-wake'}>
      <Button icon={Power} variant={compact ? 'secondary' : 'primary'} size={compact ? 'sm' : undefined} loading={busy} onClick={wake}>Wake up</Button>
      {!compact && <span>{wired ? 'Sends a Wake-on-LAN signal. The device needs Wake-on-LAN switched on.' : 'Wake-on-LAN usually only works over Ethernet, so this Wi‑Fi device may not respond.'}</span>}
    </div>
  );
}

/**
 * The right-click menu for a device, shared by the device list and the network map.
 * Every change has an Undo on its toast; blocking still asks first.
 */
export function useDeviceMenu() {
  const { nid, go, toast } = useApp();
  const { run } = useAction();
  const guard = useGuard();
  const { wake } = useWake();
  const copy = (label: string, text?: string) => { if (text) appApi.copy(text).then(() => toast(`${label} copied.`, 'good'), () => {}); };
  return (d: any, opts: { from: 'devices' | 'map'; openDetails(): void }): MenuItem[] => {
    const name = deviceName(d);
    const pausable = !d.blacklisted;
    return [
      { label: 'Details', icon: Info, onSelect: opts.openDetails },
      opts.from === 'devices'
        ? { label: 'Show on network map', icon: Share2, onSelect: () => { requestFocus('map', d.mac); go('map'); } }
        : { label: 'Show in device list', icon: Smartphone, onSelect: () => { requestFocus('devices', d.mac); go('devices'); } },
      'separator',
      ...(pausable ? [{
        label: d.paused ? 'Resume internet' : 'Pause internet', icon: d.paused ? Play : Pause,
        onSelect: () => { const was = !!d.paused; run(`pause:${d.mac}`, () => eero.updateDevice(nid!, d, { paused: !was }), `${name} ${was ? 'resumed' : 'paused'}.`, () => eero.updateDevice(nid!, d, { paused: was })); },
      } as MenuItem] : []),
      ...(pausable && !d.paused ? PAUSE_CHOICES.map((c) => ({
        label: c.label, icon: Timer,
        onSelect: () => timedPause(run, `pause:${d.mac}`, deviceTarget(nid!, d, name), c.id, () => eero.updateDevice(nid!, d, { paused: true }), () => eero.updateDevice(nid!, d, { paused: false })),
      } as MenuItem)) : []),
      ...(!d.connected && d.mac ? [{ label: 'Wake up', icon: Power, onSelect: () => wake(d), hint: 'Wake-on-LAN' } as MenuItem] : []),
      { label: 'Copy IP address', icon: ClipboardCopy, disabled: !d.ip, onSelect: () => copy('IP address', d.ip) },
      { label: 'Copy MAC address', icon: ClipboardCopy, disabled: !d.mac, onSelect: () => copy('MAC address', d.mac) },
      'separator',
      d.blacklisted
        ? { label: 'Unblock', icon: Ban, onSelect: () => run('block', () => eero.unblockDevice(nid!, d), `${name} unblocked.`, () => eero.blockDevice(nid!, d)) }
        : { label: 'Block device…', icon: Ban, danger: true, onSelect: async () => {
          if (await guard({ title: `Block ${name}?`, body: 'This device will be kicked off and can’t rejoin your network until you unblock it.', confirmLabel: 'Block device', danger: true }))
            run('block', () => eero.blockDevice(nid!, d), `${name} blocked.`, () => eero.unblockDevice(nid!, d));
        } },
    ];
  };
}

/** Daily data alert limits offered for a device, in GB. */
const DATA_LIMITS = [1, 2, 5, 10, 25, 50, 100, 250];

/** "Tell me when this device uses more than 50 GB in a day" (eero Plus; checked every half hour). */
function DataAlertRow({ d }: { d: any }) {
  const { prefs, updatePrefs, toast } = useApp();
  const { data: net } = useNetwork();
  const plus = net?.premium_status === 'active';
  const key = noteKey(d.mac);
  const rules = prefs.dataAlerts ?? [];
  const current = rules.find((r) => noteKey(r.mac) === key)?.gb ?? 0;
  const off = !prefs.alertsEnabled || prefs.alertDeviceData === false;
  const set = async (gb: number) => {
    const others = rules.filter((r) => noteKey(r.mac) !== key);
    await updatePrefs({ dataAlerts: gb ? [...others, { mac: d.mac, name: deviceName(d), gb }] : others });
    toast(gb ? `You’ll get an alert when ${deviceName(d)} uses more than ${gb} GB in a day.` : 'Data alert removed.', 'good');
  };
  return (
    <div className="watch-row">
      <div>
        <div style={{ fontWeight: 580 }}>Daily data alert</div>
        <div className="muted" style={{ fontSize: 12.5 }}>
          {!plus ? 'Needs eero Plus: eero only shares per-device data with it.'
            : off ? 'Desktop alerts or data alerts are switched off in Settings → Application.'
            : 'Desktop alert when it uses more than this in a day (since midnight). Checked every half hour.'}
        </div>
      </div>
      <Select value={current} disabled={!plus && !current} onChange={(v) => set(Number(v))} label="Daily data alert"
        options={[{ value: 0, label: 'Off' }, ...(DATA_LIMITS.includes(current) || !current ? [] : [{ value: current, label: `${current} GB` }]), ...DATA_LIMITS.map((n) => ({ value: n, label: `Over ${n} GB` }))]} />
    </div>
  );
}

function DeviceDrawer({ device: d, onClose }: { device: any; onClose(): void }) {
  const timers = usePauseTimers();
  const { nid, go, prefs, updatePrefs } = useApp();
  const watching = !!d && prefs.watched.some((w) => w.mac === d.mac);
  const { byMac } = useUsage24h();
  const u = d ? byMac.get(macKey(d)) : undefined;
  const { data: profiles } = useProfiles();
  const { run, busy } = useAction();
  const guard = useGuard();
  const [name, setName] = useState<string | null>(null);
  const nick = name ?? d?.nickname ?? '';
  const close = () => { setName(null); onClose(); };
  const status = d?.blacklisted ? ['bad', 'Blocked'] : d?.paused ? ['warn', 'Paused'] : d?.connected ? ['good', 'Online'] : [undefined, 'Offline'];
  const dbm = d ? signalDbm(d) : null;

  return (
    <Drawer open={!!d} title="Device" onClose={close}>
      {d && (
        <>
          <div className="dv-hero">
            <span className="dv-hero-ico"><DeviceIcon d={d} size={22} /></span>
            <div style={{ minWidth: 0, flex: 1 }}>
              <h3 className="ellipsis">{deviceName(d)}</h3>
              <div className="muted ellipsis" style={{ fontSize: 12.5 }}>{d.manufacturer ?? 'Unknown maker'}{d.hostname && d.hostname !== deviceName(d) ? ` · ${d.hostname}` : ''}</div>
            </div>
            <Badge tone={status[0] as any}>{status[1]}</Badge>
          </div>

          <div className="dv-facts">
            <div className="ov-fact"><span>Connected to</span><b className="ellipsis">{d.connected ? d.source?.location ?? 'eero' : `Seen ${timeAgo(d.last_active)}`}</b></div>
            <div className="ov-fact"><span>{d.wireless === false ? 'Link' : 'Signal'}</span>
              <b className="row" style={{ gap: 6 }}>{d.wireless === false ? <><Cable size={13} />Wired</> : d.connected ? <><SignalBars bars={signalBars(d)} size={12} />{dbm != null ? `${dbm} dBm` : band(d) ?? 'Wi‑Fi'}</> : '—'}</b>
            </div>
            <div className="ov-fact"><span>Data (24h)</span><b className="mono">{u ? fmtBytes(u.down + u.up) : '—'}</b></div>
          </div>

          {!d.connected && <WakeButton d={d} />}
          <div className="dv-actions">
            <Button icon={d.paused ? Play : Pause} variant={d.paused ? 'primary' : 'secondary'} loading={busy === 'pause'} disabled={d.blacklisted}
              onClick={() => { const was = !!d.paused; run('pause', () => eero.updateDevice(nid!, d, { paused: !was }), was ? 'Internet resumed.' : 'Internet paused.', () => eero.updateDevice(nid!, d, { paused: was })); }}>
              {d.paused ? 'Resume internet' : 'Pause internet'}
            </Button>
            {!d.paused && !d.blacklisted && (
              <PauseForSelect label={`Pause ${deviceName(d)} for a while`} disabled={busy === 'pause'}
                onPick={(c) => timedPause(run, 'pause', deviceTarget(nid!, d, deviceName(d)), c, () => eero.updateDevice(nid!, d, { paused: true }), () => eero.updateDevice(nid!, d, { paused: false }))} />
            )}
            {d.paused && <PauseLeft timer={timers.get(deviceTimerKey(d))} />}
            <Button icon={Ban} variant="danger" loading={busy === 'block'} onClick={async () => {
              if (d.blacklisted) return run('block', () => eero.unblockDevice(nid!, d), 'Device unblocked.', () => eero.blockDevice(nid!, d));
              if (await guard({ title: `Block ${deviceName(d)}?`, body: 'This device will be kicked off and can’t rejoin your network until you unblock it.', confirmLabel: 'Block device', danger: true }))
                run('block', () => eero.blockDevice(nid!, d), 'Device blocked.', () => eero.unblockDevice(nid!, d));
            }}>{d.blacklisted ? 'Unblock' : 'Block device'}</Button>
            <Button icon={Pin} variant="ghost" onClick={() => { close(); go('reservations'); }}>Reserve an IP for this device</Button>
          </div>

          <h4 className="dv-section">Last 7 days</h4>
          <DeviceTimeline d={d} />

          <h4 className="dv-section">Your note</h4>
          <DeviceNote d={d} />

          <h4 className="dv-section">Settings</h4>
          <Field label="Nickname" hint="Shown everywhere in Zero+ and the eero app.">
            <div className="row">
              <Input value={nick} placeholder={d.hostname ?? 'Name this device'} onChange={(e) => setName(e.target.value)} />
              <Button variant="primary" disabled={nick === (d.nickname ?? '') || !nick.trim()} loading={busy === 'nick'}
                onClick={async () => { if (await run('nick', () => eero.updateDevice(nid!, d, { nickname: nick.trim() }), 'Device renamed.')) setName(null); }}>Save</Button>
            </div>
          </Field>
          <div className="grid g-2" style={{ gap: 10, marginTop: 14 }}>
            <Field label="Device type">
              <Select value={d.device_type ?? 'generic'} onChange={(v) => run('type', () => eero.updateDevice(nid!, d, { device_type: v }), 'Device type updated.')}
                options={DEVICE_TYPES.some((t) => t.value === (d.device_type ?? 'generic')) ? DEVICE_TYPES : [...DEVICE_TYPES, { value: d.device_type, label: d.device_type }]} />
            </Field>
            <Field label="Profile">
              <Select value={d.profile?.url ?? ''} onChange={(v) => { const before = d.profile?.url ?? null; run('profile', () => eero.setDeviceProfile(nid!, d, v || null), 'Profile updated.', () => eero.setDeviceProfile(nid!, d, before)); }}
                options={[{ value: '', label: 'No profile' }, ...(profiles ?? []).map((p) => ({ value: p.url, label: p.name }))]} />
            </Field>
          </div>
          <div className="watch-row">
            <div>
              <div style={{ fontWeight: 580 }}>Watch this device</div>
              <div className="muted" style={{ fontSize: 12.5 }}>Desktop alert when it arrives home or leaves, and shown under “Who’s home” on the Overview.</div>
            </div>
            <Toggle checked={watching} label="Watch this device" onChange={(v) => updatePrefs({
              watched: v ? [...prefs.watched.filter((w) => w.mac !== d.mac), { mac: d.mac, name: deviceName(d) }] : prefs.watched.filter((w) => w.mac !== d.mac),
            })} />
          </div>
          <DataAlertRow d={d} />

          <h4 className="dv-section">Details</h4>
          <KV items={[
            ['IP address', d.ip ? <span className="row" style={{ justifyContent: 'flex-end' }}><span className="mono">{d.ip}</span><CopyButton text={d.ip} /></span> : '—'],
            // oxlint-disable-next-line react/jsx-key -- KV rows are keyed inside <KV>
            ['MAC address', <span className="row" style={{ justifyContent: 'flex-end' }}><span className="mono">{d.mac}</span><CopyButton text={d.mac} /></span>],
            // oxlint-disable-next-line react/jsx-key -- KV rows are keyed inside <KV>
            ['Hostname', <span className="mono">{d.hostname ?? '—'}</span>],
            ['Connection', d.wireless === false ? <span className="row"><Cable size={13} />Wired</span> : <span className="row"><Wifi size={13} />{band(d) ?? 'Wi‑Fi'}</span>],
            ['Link rate', d.connectivity?.rx_bitrate ?? '—'],
            ['Data (24h)', u ? `↓ ${fmtBytes(u.down)} · ↑ ${fmtBytes(u.up)}` : '—'],
            ['Network', d.is_guest ? 'Guest' : 'Main'],
            ['First seen', timeAgo(d.first_active)],
          ]} />
        </>
      )}
    </Drawer>
  );
}
