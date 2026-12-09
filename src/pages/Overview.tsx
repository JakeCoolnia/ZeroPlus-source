import { useMemo, type ReactNode } from 'react';
import { ArrowDown, ArrowUp, BarChart3, ChevronRight, Gauge, Globe, Home, Power, Router, Smartphone, Users, Wifi, WifiOff, Zap, type LucideIcon } from 'lucide-react';
import { useAction, useApp, useDevices, useEeros, useGuard, useNetwork, useProfiles, useUsage24h } from '../state';
import { eero } from '../lib/api';
import { deviceName, fmtBytes, fmtNum, isOnline, speedValue, timeAgo } from '../lib/format';
import { Badge, Button, Card, Empty, PageHeader, Skeleton, StatusDot, Toggle, cx } from '../components/ui';
import { DeviceIcon } from '../components/DeviceIcon';
import { guestTimerKey, profileTimerKey, usePauseTimers } from '../lib/pauseTimers';
import { GuestForSelect, GuestLeft, PauseLeft, guestTimed } from '../components/PauseFor';
import { WeeklySummaryCard } from '../components/WeeklySummary';
import { UpdateBanner } from '../components/UpdateProgress';
import { updateRun, useUpdateRun } from '../lib/updateRun';

export default function Overview() {
  const upd = useUpdateRun();
  const { nid, go, speedtest, prefs } = useApp();
  const watching = (prefs.watched ?? []).length > 0;
  const { data: net, loading } = useNetwork();
  const { data: eeros } = useEeros();
  const { data: devices } = useDevices();
  const { data: profiles } = useProfiles();
  const usage = useUsage24h();
  const { run, busy } = useAction();
  const timers = usePauseTimers();
  const guard = useGuard();

  const stats = useMemo(() => {
    const online = devices?.filter((d) => d.connected) ?? [];
    return {
      online: online.length,
      offline: (devices?.length ?? 0) - online.length,
      wired: online.filter((d) => d.wireless === false).length,
      eerosOnline: eeros?.filter((e) => isOnline(e.status)).length ?? 0,
      byMac: new Map((devices ?? []).map((d) => [String(d.mac).toLowerCase(), d])),
    };
  }, [devices, eeros]);
  const used24h = useMemo(() => usage.top.reduce((a, r) => a + r.down + r.up, 0), [usage.top]);

  const ispUp = net?.health?.internet?.isp_up !== false;
  const allEeros = !!eeros && stats.eerosOnline === eeros.length;
  const down = speedValue(net?.speed?.down);
  const up = speedValue(net?.speed?.up);
  const top = usage.top.slice(0, 6);
  const maxUse = Math.max(1, ...top.map((r) => r.down + r.up));
  const guestOn = !!net?.guest_network?.enabled;
  const guestTimer = guestOn && nid ? timers.get(guestTimerKey(nid)) : undefined;

  return (
    <div className="page overview">
      <PageHeader
        title="Overview"
        subtitle={net ? `${net.nickname_label || net.name} · ${net.geo_ip?.isp ?? 'Internet'}` : 'Loading your network…'}
        actions={<>
          <Button icon={Gauge} loading={speedtest.running} onClick={speedtest.run}>Run speed test</Button>
          <Button icon={Power} variant="ghost" loading={busy === 'reboot'} onClick={async () => {
            if (await guard({ title: 'Restart your network?', body: 'Every eero will restart. Devices go offline for a few minutes.', confirmLabel: 'Restart network', danger: true }))
              run('reboot', () => eero.rebootNetwork(nid!), 'Network restart started.');
          }}>Restart</Button>
        </>}
      />

      {upd.run && upd.run.nid === String(nid) && <UpdateBanner run={upd.run} now={upd.now} onOpen={() => go('updates')} onDismiss={() => { updateRun.dismiss().catch(() => {}); }} />}

      <section className={cx('card ov-hero', !ispUp && 'down')}>
        <div className="ov-hero-status">
          {loading || !net ? <Skeleton h={96} /> : (
            <>
              <div className="hero-status">
                <div className={cx('orb', ispUp ? 'good' : 'bad')}>{ispUp ? <Globe size={24} /> : <WifiOff size={24} />}</div>
                <div style={{ minWidth: 0 }}>
                  <h2>{ispUp ? 'Your network is online' : 'Internet connection is down'}</h2>
                  <p className="muted">
                    {ispUp
                      ? `${allEeros ? 'All eeros healthy' : `${stats.eerosOnline} of ${eeros?.length ?? '–'} eeros online`} · ${stats.online} device${stats.online === 1 ? '' : 's'} connected`
                      : 'Check your modem and the cable to your gateway eero.'}
                  </p>
                </div>
              </div>
              <div className="ov-facts">
                <Fact label="Public IP" value={net.ip_settings?.public_ip ?? net.wan_ip ?? '—'} mono />
                <Fact label="Gateway" value={net.gateway_ip ?? net.lease?.dhcp?.router ?? '—'} mono />
                <Fact label="Wi‑Fi" value={net.name} />
                <Fact label="Provider" value={net.geo_ip?.isp ?? '—'} />
              </div>
              {net.premium_status === 'active' && <Badge tone="accent">eero Plus</Badge>}
            </>
          )}
        </div>
        <div className="ov-hero-speed">
          <SpeedBlock icon={ArrowDown} label="Download" v={down} plan={prefs.planDown} running={speedtest.running} />
          <SpeedBlock icon={ArrowUp} label="Upload" v={up} plan={prefs.planUp} running={speedtest.running} />
          <div className="ov-tested">
            <span>{speedtest.running ? 'Testing now…' : `Tested ${timeAgo(net?.speed?.date)}`}</span>
            <button className="linklike" onClick={() => go('internet')}>{prefs.planDown ? 'Speed history' : 'Set your plan'}</button>
          </div>
        </div>
      </section>

      <div className="grid g-4 mt-16">
        <Tile icon={Smartphone} tone="accent" label="Devices online" onClick={() => go('devices')}
          value={devices ? stats.online : '—'} sub={devices ? `${stats.offline} offline${stats.wired ? ` · ${stats.wired} wired` : ''}` : ' '} />
        <Tile icon={Router} tone={eeros ? (allEeros ? 'good' : 'warn') : undefined} label="eeros online" onClick={() => go('eeros')}
          value={eeros ? <>{stats.eerosOnline}<small>/ {eeros.length}</small></> : '—'} sub={eeros ? (allEeros ? 'All healthy' : 'Some need attention') : ' '} />
        <Tile icon={BarChart3} label="Data used today" onClick={() => go('activity')}
          value={usage.loading ? '—' : usage.error ? 'n/a' : fmtBytes(used24h)}
          sub={usage.error ? 'Needs eero Plus' : top[0] ? `Most: ${deviceName(stats.byMac.get(top[0].mac) ?? { nickname: top[0].name, mac: top[0].mac })}` : 'Last 24 hours'} />
        <div className={cx('stat ov-tile', guestOn && 'on')}>
          <div className="stat-top">
            <span>Guest network</span>
            <span className={cx('stat-icon', guestOn && 'tone-good')}><Wifi size={15} /></span>
          </div>
          <div className="row-between" style={{ marginTop: 6 }}>
            <div className="stat-value" style={{ marginTop: 0 }}>{net ? (guestOn ? 'On' : 'Off') : '—'}</div>
            <Toggle checked={guestOn} disabled={!net || busy === 'guest'} label="Guest network"
              onChange={(v) => run('guest', () => eero.setGuestEnabled(nid!, v), v ? 'Guest network turned on.' : 'Guest network turned off.')} />
          </div>
          <div className="stat-sub ov-guest-sub">
            {guestTimer ? <GuestLeft timer={guestTimer} /> : <span className="ellipsis">{net?.guest_network?.name ?? ' '}</span>}
            {net && !guestTimer && <GuestForSelect className="compact" on={guestOn} disabled={busy === 'guest' || busy === 'gtimer'}
              onPick={(c) => guestTimed(run, 'gtimer', nid!, net.guest_network?.name ?? '', guestOn, c)} />}
          </div>
        </div>
      </div>

      <div className="grid g-main mt-16">
        <Card className="fill" title="Mesh" icon={Router} subtitle="How your eeros connect" actions={<Button size="sm" variant="ghost" onClick={() => go('map')}>Network map</Button>}>
          {!eeros ? <Skeleton h={200} /> : <Topology eeros={eeros} devices={devices ?? []} isp={net?.geo_ip?.isp} />}
        </Card>
        <Card className="fill" title="Top devices" icon={Zap} subtitle="Data used in the last 24 hours" actions={<Button size="sm" variant="ghost" onClick={() => go('devices')}>All devices</Button>}>
          {usage.loading ? <Skeleton h={200} /> : top.length === 0 ? (
            <Empty title="Usage isn’t available">{usage.error ? 'eero only reports per-device usage on networks with eero Plus.' : 'No data used in the last 24 hours.'}</Empty>
          ) : (
            <div className="ov-top">
              {top.map((r) => {
                const d = stats.byMac.get(r.mac) ?? { mac: r.mac, nickname: r.name };
                const total = r.down + r.up;
                return (
                  <div key={r.mac} className="ov-top-row">
                    <DeviceIcon d={d} size={15} />
                    <div className="ov-top-main">
                      <div className="row-between" style={{ gap: 10 }}>
                        <span className="ellipsis" style={{ fontWeight: 560 }}>{deviceName(d)}</span>
                        <span className="mono muted" style={{ fontSize: 12 }}>{fmtBytes(total)}</span>
                      </div>
                      <div className="ov-bar"><i style={{ width: `${(total / maxUse) * 100}%` }} /></div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Card>
      </div>

      {!watching && <WhosHomeHint />}
      <div className={cx('grid mt-16', watching && 'g-2')}>
        {watching && <WhosHome devices={devices} byMac={stats.byMac} />}
        <Card title="Profiles" icon={Users} subtitle="Pause the internet for a group of devices"
          actions={<Button size="sm" variant="ghost" onClick={() => go('profiles')}>Manage</Button>}>
          {!profiles ? <Skeleton h={60} /> : profiles.length === 0 ? (
            <span className="muted" style={{ fontSize: 13 }}>No profiles yet. Create one on the Profiles page to pause or filter a group of devices.</span>
          ) : (
            <div className="ov-list">
              {profiles.map((p) => {
                const n = devices?.filter((d) => d.profile?.url === p.url).length ?? p.devices?.length ?? 0;
                return (
                  <div key={p.url} className="ov-list-row">
                    <span className={cx('ov-avatar', p.paused && 'paused')}>{String(p.name).slice(0, 1).toUpperCase()}</span>
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <b className="ellipsis">{p.name}</b>
                      <span>{p.paused ? 'Paused' : 'Online'} · {n} device{n === 1 ? '' : 's'} {p.paused && <PauseLeft timer={timers.get(profileTimerKey(p))} />}</span>
                    </div>
                    <Toggle checked={!p.paused} disabled={busy === `pause:${p.url}`} label={`${p.name} internet`}
                      onChange={(on) => run(`pause:${p.url}`, () => eero.updateProfile(nid!, p, { paused: !on }), on ? `${p.name} resumed.` : `${p.name} paused.`, () => eero.updateProfile(nid!, p, { paused: on }))} />
                  </div>
                );
              })}
            </div>
          )}
        </Card>
      </div>

      <WeeklySummaryCard />
    </div>
  );
}

function Fact({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="ov-fact">
      <span>{label}</span>
      <b className={cx('ellipsis', mono && 'mono')} title={value}>{value}</b>
    </div>
  );
}

function SpeedBlock({ icon: Icon, label, v, plan, running }: { icon: LucideIcon; label: string; v: { value: number | null; units: string }; plan: number; running: boolean }) {
  const mbps = v.value == null ? null : v.units.toLowerCase().startsWith('g') ? v.value * 1000 : v.value;
  const pct = plan > 0 && mbps != null ? Math.min(100, Math.round((mbps / plan) * 100)) : null;
  const tone = pct == null ? 'accent' : pct >= 85 ? 'good' : pct >= 60 ? 'warn' : 'bad';
  return (
    <div className={cx('speed-big', running && 'running')}>
      <span className="lbl"><Icon size={13} /> {label}</span>
      <span className="val">{fmtNum(v.value)}<small>{v.units}</small></span>
      <div className="ov-plan">
        <div className="meter"><div className={cx('meter-fill', `tone-${tone}`)} style={{ width: `${pct ?? 0}%` }} /></div>
        <span>{pct != null ? `${pct}% of ${fmtNum(plan)} plan` : 'No plan set'}</span>
      </div>
    </div>
  );
}

function Tile({ icon: Icon, label, value, sub, tone, onClick }: { icon: LucideIcon; label: string; value: ReactNode; sub?: ReactNode; tone?: string; onClick(): void }) {
  return (
    <button type="button" className="stat ov-tile ov-link" onClick={onClick}>
      <div className="stat-top">
        <span>{label}</span>
        <span className={cx('stat-icon', tone && `tone-${tone}`)}><Icon size={15} /></span>
      </div>
      <div className="stat-value">{value}</div>
      <div className="stat-sub ellipsis">{sub}<ChevronRight size={13} className="ov-chev" /></div>
    </button>
  );
}

/** Watched devices (Devices → a device → Watch) and whether each is home right now. */
/** Until a phone is watched, "Who's home" is a one-line tip instead of an empty card. */
function WhosHomeHint() {
  const { go } = useApp();
  return (
    <div className="ov-hint mt-16">
      <span className="ov-empty-icon"><Home size={16} /></span>
      <span><b>Who’s home:</b> turn on <b>Watch this device</b> for a phone, and Zero+ shows here who’s home and alerts you when they arrive or leave.</span>
      <Button size="sm" variant="ghost" onClick={() => go('devices')}>Choose devices</Button>
    </div>
  );
}

function WhosHome({ devices, byMac }: { devices?: any[]; byMac: Map<string, any> }) {
  const { prefs, go } = useApp();
  const watched = prefs.watched ?? [];
  const rows = watched.map((w) => {
    const d = byMac.get(String(w.mac).toLowerCase());
    return { w, d, home: !!d?.connected };
  }).sort((a, b) => Number(b.home) - Number(a.home));
  const homeCount = rows.filter((r) => r.home).length;
  return (
    <Card title="Who’s home" icon={Home} subtitle={`${homeCount} of ${watched.length} home`}
      actions={<Button size="sm" variant="ghost" onClick={() => go('devices')}>Manage</Button>}>
      {!devices ? <Skeleton h={60} /> : (
        <div className="ov-list">
          {rows.map(({ w, d, home }) => (
            <div key={w.mac} className={cx('ov-list-row', !home && 'away')}>
              <DeviceIcon d={d ?? { mac: w.mac }} size={15} status={false} />
              <div style={{ minWidth: 0, flex: 1 }}>
                <b className="ellipsis">{d ? deviceName(d) : w.name}</b>
                <span>{home ? `Home · ${d?.source?.location ?? 'eero'}` : d?.last_active ? `Away · seen ${timeAgo(d.last_active)}` : 'Away'}</span>
              </div>
              <StatusDot tone={home ? 'good' : 'off'} />
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}

export function Topology({ eeros, devices, isp }: { eeros: any[]; devices: any[]; isp?: string }) {
  const gw = eeros.find((e) => e.gateway) ?? eeros[0];
  const sats = eeros.filter((e) => e !== gw);
  const counts = useMemo(() => {
    const m = new Map<string, number>();
    for (const d of devices) if (d.connected && d.source?.url) m.set(d.source.url, (m.get(d.source.url) ?? 0) + 1);
    return m;
  }, [devices]);
  const count = (e: any) => counts.get(e.url) || e.connected_clients_count || 0;
  return (
    <div className="topo">
      <div className="topo-node net"><span className="ti"><Globe size={15} /></span><div><b>Internet</b><small>{isp ?? 'ISP'}</small></div></div>
      <div className="topo-v" />
      {gw && <Node e={gw} n={count(gw)} gw />}
      {sats.length > 0 && (
        <div className="topo-row">
          {sats.length > 1 && <span className="bar-h" style={{ left: `calc(${50 / sats.length}% )`, right: `calc(${50 / sats.length}% )` }} />}
          {sats.map((s) => <div key={s.url} className="topo-branch"><Node e={s} n={count(s)} /></div>)}
        </div>
      )}
    </div>
  );
}

function Node({ e, n, gw }: { e: any; n: number; gw?: boolean }) {
  return (
    <div className={cx('topo-node', gw && 'gw')}>
      <span className="ti"><Router size={15} /></span>
      <div style={{ flex: 1, minWidth: 0 }}>
        <b>{e.location || e.serial}</b>
        <small>{gw ? 'Gateway' : e.wired ? 'Wired backhaul' : 'Wireless backhaul'}</small>
      </div>
      <span className="topo-count" title={`${n} device${n === 1 ? '' : 's'} connected`}><Smartphone size={11} />{n}</span>
      <StatusDot tone={isOnline(e.status) ? 'good' : 'bad'} />
    </div>
  );
}
