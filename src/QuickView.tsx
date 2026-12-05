import { useCallback, useEffect, useRef, useState } from 'react';
import { ExternalLink, Gauge, Loader2, RefreshCw, Router, Smartphone, Sparkles, Users, Wifi, WifiOff, X } from 'lucide-react';
import { appApi, auth, bridge, eero, getMode, macKey, setMode, withSharedData } from './lib/api';
import { applyTheme } from './lib/theme';
import { deviceName, isOnline, speedValue, timeAgo } from './lib/format';
import { Toggle, cx } from './components/ui';
import { BrandMark } from './components/BrandMark';
import { guestTarget, guestTimerKey, guestUntil, pauseTimers, profileTarget, profileTimerKey, remainingLabel, untilFor, usePauseTimers } from './lib/pauseTimers';
import { GuestForSelect, PauseForSelect, guestLeftLabel } from './components/PauseFor';
import { UpdateQuickRow } from './components/UpdateProgress';
import { useUpdateRun } from './lib/updateRun';

/**
 * The tray quick view: a small pop-up by the tray icon (see main.cjs toggleQuickView) with the
 * network at a glance. It reuses answers the background monitor just got from eero where it can,
 * so opening it rarely costs an extra request.
 */
type Data = {
  name: string;
  internetUp: boolean;
  isp: string | null;
  eerosOnline: number;
  eerosTotal: number;
  offlineEeros: string[];
  devicesOnline: number;
  devicesTotal: number;
  newDevices: { key: string; name: string; at: number }[];
  profiles: any[];
  /** null when this network has no guest network settings. */
  guest: { enabled: boolean; name: string } | null;
  speed: { down: number | null; up: number | null; units: string; date: string | null };
};

const DAY = 86_400_000;
const demo = typeof location !== 'undefined' && location.hash.includes('demo');

/** Devices Zero+ first saw in the last day (ignoring the very first check, when every device is new). */
async function recentNewDevices(devices: any[]): Promise<Data['newDevices']> {
  if (getMode() === 'demo') {
    const d = devices.find((x) => x.connected);
    return d ? [{ key: macKey(d.mac), name: deviceName(d), at: Date.now() - 42 * 60_000 }] : [];
  }
  const r = await bridge?.app.timeline?.().catch(() => null);
  const tl: Record<string, { first: number; name?: string }> = r && r.ok ? (r.data as any)?.devices ?? {} : {};
  const firsts = Object.values(tl).map((e) => e.first).filter(Boolean);
  if (!firsts.length) return [];
  const started = Math.min(...firsts);
  const byKey = new Map(devices.map((d) => [macKey(d.mac), d]));
  return Object.entries(tl)
    .filter(([, e]) => e.first - started > 2 * 3_600_000 && Date.now() - e.first < DAY)
    .map(([key, e]) => ({ key, name: byKey.get(key) ? deviceName(byKey.get(key)) : e.name || 'Unknown device', at: e.first }))
    .sort((a, b) => b.at - a.at)
    .slice(0, 3);
}

export default function QuickView() {
  const [state, setState] = useState<'loading' | 'signedOut' | 'ready' | 'error'>('loading');
  const [data, setData] = useState<Data | null>(null);
  const [nid, setNid] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const timers = usePauseTimers();
  const upd = useUpdateRun();
  const [speedRunning, setSpeedRunning] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const loadSeq = useRef(0);

  const load = useCallback(async (fresh = false) => {
    const seq = ++loadSeq.current;
    setRefreshing(true);
    try {
      const prefs = await appApi.getPrefs().catch(() => null);
      if (prefs) applyTheme(prefs.theme, prefs.accent, prefs.accentCustom);
      if (demo) setMode('demo');
      else {
        const st = await auth.status().catch(() => null);
        if (!st?.signedIn) { if (seq === loadSeq.current) setState('signedOut'); return; }
      }
      const account: any = await eero.account();
      const nets: any[] = account?.networks?.data ?? account?.networks ?? [];
      const ids = nets.map((n) => String(n.url ?? '').split('/').pop()).filter(Boolean) as string[];
      const id = prefs?.lastNetworkId && ids.includes(String(prefs.lastNetworkId)) ? String(prefs.lastNetworkId) : ids[0];
      if (!id) throw new Error('No eero network found on this account.');
      // The network status is always asked fresh; the lists may reuse the monitor's recent answers.
      const net: any = await eero.network(id);
      const read = () => Promise.all([eero.eeros(id), eero.devices(id), eero.profiles(id)]);
      const [eeros, devices, profiles] = (await (fresh ? read() : withSharedData(read, 55_000))) as [any[], any[], any[]];
      const newDevices = await recentNewDevices(devices);
      const down = speedValue(net?.speed?.down), up = speedValue(net?.speed?.up);
      if (seq !== loadSeq.current) return;
      setNid(id);
      setData({
        name: net?.name ?? 'Your network',
        internetUp: net?.health?.internet?.isp_up !== false && net?.status !== 'red',
        isp: net?.geo_ip?.isp ?? null,
        eerosOnline: eeros.filter((e) => isOnline(e.status)).length,
        eerosTotal: eeros.length,
        offlineEeros: eeros.filter((e) => !isOnline(e.status)).map((e) => e.location || e.serial || 'eero'),
        devicesOnline: devices.filter((d) => d.connected).length,
        devicesTotal: devices.length,
        newDevices,
        profiles,
        guest: net?.guest_network ? { enabled: !!net.guest_network.enabled, name: String(net.guest_network.name ?? '') } : null,
        speed: { down: down.value, up: up.value, units: down.units || 'Mbps', date: net?.speed?.date ?? null },
      });
      setError(null);
      setState('ready');
    } catch (e: any) {
      if (seq !== loadSeq.current) return;
      if (e?.status === 401) { setState('signedOut'); setData(null); return; }
      setError(e?.message || 'Couldn’t reach eero.');
      setState((s) => (s === 'ready' ? 'ready' : 'error'));
    } finally {
      if (seq === loadSeq.current) setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    document.title = 'Zero+ quick view';
    document.body.classList.add('quick-body');
    load();
    const off = bridge?.quick?.onShown(() => load());
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') bridge?.quick?.close(); };
    window.addEventListener('keydown', onKey);
    return () => { off?.(); window.removeEventListener('keydown', onKey); };
  }, [load]);

  // A timed pause ended while the pop-up is open: show the profile as back on.
  const timerCount = useRef(-1);
  useEffect(() => {
    if (timerCount.current >= 0 && timers.size < timerCount.current) load(true);
    timerCount.current = timers.size;
  }, [timers, load]);

  const openMain = (page?: string) => bridge?.quick?.openMain(page);

  /** Pause a profile for a while: pause it now, and Zero+ resumes it when the time is up. */
  const pauseFor = async (p: any, choiceId: string) => {
    if (!nid) return;
    if (!(await setPaused(p, true))) return;
    await pauseTimers.set(profileTarget(nid, p), untilFor(choiceId)).catch((e) => setError(e?.message || 'Couldn’t start the timer.'));
  };

  const setPaused = async (p: any, paused: boolean): Promise<boolean> => {
    if (!nid) return false;
    setBusy(p.url);
    setData((d) => d && { ...d, profiles: d.profiles.map((x) => (x.url === p.url ? { ...x, paused } : x)) });
    try {
      await eero.updateProfile(nid, p, { paused });
      return true;
    } catch (e: any) {
      setError(e?.message || 'That didn’t work.');
      setData((d) => d && { ...d, profiles: d.profiles.map((x) => (x.url === p.url ? { ...x, paused: !paused } : x)) });
      return false;
    } finally {
      setBusy(null);
    }
  };

  /** Guest network on or off (switching it by hand ends its timer). */
  const setGuest = async (enabled: boolean): Promise<boolean> => {
    if (!nid) return false;
    setBusy('guest');
    setData((d) => d && d.guest && { ...d, guest: { ...d.guest, enabled } });
    try {
      await eero.setGuestEnabled(nid, enabled);
      return true;
    } catch (e: any) {
      setError(e?.message || 'That didn’t work.');
      setData((d) => d && d.guest && { ...d, guest: { ...d.guest, enabled: !enabled } });
      return false;
    } finally {
      setBusy(null);
    }
  };

  /** Guest network on for a while (or, if it's on, off after a while): Zero+ turns it off by itself. */
  const guestFor = async (choiceId: string) => {
    if (!nid || !data?.guest) return;
    if (!data.guest.enabled && !(await setGuest(true))) return;
    await pauseTimers.set(guestTarget(nid, data.guest.name), guestUntil(choiceId)).catch((e) => setError(e?.message || 'Couldn’t start the timer.'));
  };

  const runSpeedTest = async () => {
    if (!nid || speedRunning) return;
    setSpeedRunning(true);
    setError(null);
    try {
      const before = data?.speed.date;
      await eero.speedtest(nid);
      if (getMode() === 'live') {
        // eero runs the test in the cloud; check until the result changes (about a minute).
        for (let i = 0; i < 20; i++) {
          await new Promise((r) => setTimeout(r, 4000));
          const n: any = await eero.network(nid);
          if (n?.speed?.date && n.speed.date !== before) break;
        }
      }
      await load(true);
    } catch (e: any) {
      setError(e?.message || 'The speed test didn’t start.');
    } finally {
      setSpeedRunning(false);
    }
  };

  return (
    <div className="quick">
      <header className="quick-head">
        <BrandMark size={22} />
        <div className="quick-title">
          <b>{data?.name ?? 'Zero+'}</b>
          <span>{demo ? 'Demo network' : 'Quick view'}</span>
        </div>
        <button className="icon-btn" onClick={() => load(true)} aria-label="Refresh" title="Refresh" disabled={refreshing || state === 'signedOut'}>
          <RefreshCw size={15} className={cx(refreshing && 'spin')} />
        </button>
        <button className="icon-btn" onClick={() => bridge?.quick?.close()} aria-label="Close" title="Close (Esc)"><X size={16} /></button>
      </header>

      <div className="quick-body-scroll">
        {state === 'loading' && <div className="quick-center"><Loader2 size={22} className="spin" /></div>}
        {state === 'signedOut' && (
          <div className="quick-center">
            <p>Sign in to Zero+ to see your network here.</p>
            <button className="btn btn-primary" onClick={() => openMain()}><span>Open Zero+</span></button>
          </div>
        )}
        {state === 'error' && (
          <div className="quick-center">
            <WifiOff size={22} />
            <p>{error}</p>
            <button className="btn btn-secondary" onClick={() => load(true)}><span>Try again</span></button>
          </div>
        )}
        {state === 'ready' && data && (
          <>
            <button className={cx('quick-status', data.internetUp ? 'good' : 'bad')} onClick={() => openMain('internet')}>
              <span className="quick-orb">{data.internetUp ? <Wifi size={18} /> : <WifiOff size={18} />}</span>
              <span>
                <b>{data.internetUp ? 'Internet is online' : 'Internet is down'}</b>
                <small>{data.internetUp ? (data.isp ? `Through ${data.isp}` : 'Everything looks fine') : 'Your eero can’t reach the internet'}</small>
              </span>
            </button>

            {upd.run && upd.run.nid === String(nid) && <UpdateQuickRow run={upd.run} now={upd.now} onOpen={() => openMain('updates')} />}

            <div className="quick-tiles">
              <button className={cx('quick-tile', data.offlineEeros.length > 0 && 'bad')} onClick={() => openMain('eeros')}>
                <Router size={15} />
                <b>{data.eerosOnline}/{data.eerosTotal}</b>
                <small>{data.offlineEeros.length ? `${data.offlineEeros[0]} offline` : 'eeros online'}</small>
              </button>
              <button className="quick-tile" onClick={() => openMain('devices')}>
                <Smartphone size={15} />
                <b>{data.devicesOnline}</b>
                <small>devices online</small>
              </button>
            </div>

            {data.newDevices.length > 0 && (
              <section className="quick-section">
                <h4>New today</h4>
                {data.newDevices.map((d) => (
                  <button key={d.key} className="quick-row" onClick={() => openMain('devices')}>
                    <Sparkles size={13} /><span className="quick-row-name">{d.name}</span><small>{timeAgo(new Date(d.at).toISOString())}</small>
                  </button>
                ))}
              </section>
            )}

            {data.guest && (() => {
              const gt = data.guest.enabled && nid ? timers.get(guestTimerKey(nid)) : undefined;
              return (
                <section className="quick-section">
                  <h4><Wifi size={12} /> Guest Wi‑Fi</h4>
                  <div className="quick-row">
                    <span className="quick-row-name">{data.guest.name || 'Guest network'}</span>
                    <small>{data.guest.enabled ? (gt ? guestLeftLabel(gt.until) : 'On') : 'Off'}</small>
                    {!gt && <GuestForSelect className="compact" on={data.guest.enabled} disabled={busy === 'guest'} onPick={guestFor} />}
                    <Toggle checked={data.guest.enabled} label="Guest network" disabled={busy === 'guest'} onChange={(on) => setGuest(on)} />
                  </div>
                </section>
              );
            })()}

            <section className="quick-section">
              <h4><Users size={12} /> Profiles</h4>
              {!data.profiles.length ? <p className="quick-muted">No profiles yet. Make one in Zero+ to pause a group of devices.</p> : data.profiles.map((p) => (
                <div key={p.url} className="quick-row">
                  <span className="quick-row-name">{p.name}</span>
                  <small>{p.paused ? (timers.get(profileTimerKey(p)) ? remainingLabel(timers.get(profileTimerKey(p))!.until) : 'Paused') : 'Online'}</small>
                  {!p.paused && <PauseForSelect className="compact" label={`Pause ${p.name} for a while`} disabled={busy === p.url} onPick={(c) => pauseFor(p, c)} />}
                  <Toggle checked={!p.paused} label={`${p.name} internet`} disabled={busy === p.url} onChange={(on) => setPaused(p, !on)} />
                </div>
              ))}
            </section>

            <section className="quick-section">
              <h4><Gauge size={12} /> Speed</h4>
              <div className="quick-speed">
                <span>
                  <span className="quick-speed-nums">{data.speed.down != null ? <><b>{Math.round(data.speed.down)}</b> ↓ <b>{Math.round(data.speed.up ?? 0)}</b> ↑ {data.speed.units}</> : 'No speed test yet'}</span>
                  {data.speed.date && <small>{timeAgo(data.speed.date)}</small>}
                </span>
                <button className="btn btn-secondary btn-sm" onClick={runSpeedTest} disabled={speedRunning}>
                  {speedRunning ? <Loader2 size={14} className="spin" /> : <Gauge size={14} />}<span>{speedRunning ? 'Testing…' : 'Run test'}</span>
                </button>
              </div>
            </section>
            {error && <p className="quick-error" role="alert">{error}</p>}
          </>
        )}
      </div>

      <footer className="quick-foot">
        <button className="btn btn-ghost" onClick={() => openMain()}><ExternalLink size={15} /><span>Open Zero+</span></button>
      </footer>
    </div>
  );
}
