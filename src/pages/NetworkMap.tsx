import { useLayoutEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent, type WheelEvent as RWheelEvent } from 'react';
import { Cable, Globe, Maximize2, Minus, Pause, Play, Plus, Router, Search, Share2, Smartphone } from 'lucide-react';
import { useAction, useApp, useDevices, useEeros, useNetwork, useUsage24h } from '../state';
import { eero } from '../lib/api';
import { QUALITY, band, deviceName, fmtBytes, isOnline, signalBars, signalDbm, timeAgo } from '../lib/format';
import { Badge, Button, Card, Empty, Input, KV, PageHeader, Segmented, SignalBars, Skeleton, Toggle, cx } from '../components/ui';
import { deviceIcon } from '../components/DeviceIcon';
import { WakeButton, useDeviceMenu } from './Devices';
import { useContextMenu } from '../components/ContextMenu';
import { useFocusTarget } from '../lib/focus';

type BandFilter = 'all' | '2.4' | '5' | '6' | 'wired';
const W = 1200;
const TONE: Record<string, string> = { good: 'var(--good)', warn: 'var(--warn)', bad: 'var(--bad)', wired: 'var(--text-2)', off: 'var(--faint)' };

/** Signal tone for a device: wired, good/warn/bad by bars, or offline. */
function toneOf(d: any) {
  if (!d.connected) return 'off';
  if (d.wireless === false) return 'wired';
  const b = signalBars(d);
  return b >= 3 ? 'good' : b === 2 ? 'warn' : 'bad';
}

export default function NetworkMap() {
  const { nid, go } = useApp();
  const { data: net } = useNetwork();
  const { data: eeros } = useEeros();
  const { data: devices } = useDevices();
  const { byMac } = useUsage24h();
  const { run, busy } = useAction();
  const [showOffline, setShowOffline] = useState(false);
  const [bandF, setBandF] = useState<BandFilter>('all');
  const [q, setQ] = useState('');
  const [selected, setSelected] = useState<{ kind: 'device' | 'eero'; id: string } | null>(null);
  const menu = useContextMenu();
  const deviceMenu = useDeviceMenu();
  // "Show on network map" from the device list or quick search.
  useFocusTarget('map', (mac) => {
    if (devices?.find((x) => x.mac === mac && !x.connected)) setShowOffline(true);
    setBandF('all');
    setSelected({ kind: 'device', id: mac });
  });
  const [hover, setHover] = useState<{ x: number; y: number; text: string[] } | null>(null);
  const [view, setView] = useState({ x: 0, y: 0, k: 1 });
  const drag = useRef<{ x: number; y: number; vx: number; vy: number } | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);

  const visible = useMemo(() => (devices ?? []).filter((d) => {
    if (!showOffline && !d.connected) return false;
    if (bandF === 'wired') return d.wireless === false;
    if (bandF !== 'all') return d.wireless !== false && band(d) === `${bandF} GHz`;
    return true;
  }), [devices, showOffline, bandF]);
  const match = (d: any) => !q.trim() || [deviceName(d), d.ip, d.mac, d.manufacturer].some((v) => String(v ?? '').toLowerCase().includes(q.trim().toLowerCase()));

  // The map area's shape (width ÷ height), so the layout can be stretched to fill it.
  const wrapRef = useRef<HTMLDivElement>(null);
  const [aspect, setAspect] = useState(1.25);
  useLayoutEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const measure = () => {
      const w = el.getBoundingClientRect().width;
      const svgH = Math.max(440, window.innerHeight - 260); // matches .map-svg height
      if (w > 0) setAspect((a) => { const n = Math.max(0.8, Math.min(2.6, w / svgH)); return Math.abs(n - a) > 0.02 ? n : a; });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    window.addEventListener('resize', measure);
    return () => { ro.disconnect(); window.removeEventListener('resize', measure); };
  }, []);

  // Layout: Internet at the top, eeros in a row with the gateway in the middle, and each eero's
  // devices in rings all the way round it (with a gap at the top for the links). The rings are then
  // stretched sideways or downwards so the whole map matches the shape of the area it's shown in.
  const layout = useMemo(() => {
    const list = [...(eeros ?? [])].sort((a, b) => Number(!!b.gateway) - Number(!!a.gateway));
    if (!list.length) return null;
    const gw = list[0];
    const sats = list.slice(1);
    const order = [...sats.slice(0, Math.ceil(sats.length / 2)).reverse(), gw, ...sats.slice(Math.ceil(sats.length / 2))];
    const NODE_GAP = 80;          // room per device along a ring (node + label)
    const GAP = (120 * Math.PI) / 180; // free wedge above each eero for its name and links
    const ARC = 2 * Math.PI - GAP;
    const FIRST_R = 92, RING_STEP = 90;

    // 1) Devices around each eero, as offsets from the eero (circles for now).
    const offsets = new Map<string, { dx: number; dy: number; eero: string }>();
    const reach = new Map<string, number>(); // outermost ring radius per eero
    for (const e of order) {
      const mine = visible.filter((d) => d.source?.url === e.url).sort((a, b) => Number(a.wireless === false) - Number(b.wireless === false) || deviceName(a).localeCompare(deviceName(b)));
      // How many rings are needed, then share the devices across them in proportion to each
      // ring's length, so every ring is evenly filled (no crowded inner ring + sparse outer one).
      const radii: number[] = [];
      for (let cap = 0; cap < mine.length; ) {
        const r = FIRST_R + radii.length * RING_STEP;
        radii.push(r);
        cap += Math.max(4, Math.floor((ARC * r) / NODE_GAP));
      }
      const totalR = radii.reduce((a, b) => a + b, 0);
      const counts = radii.map((r) => Math.floor((mine.length * r) / totalR));
      for (let k = radii.length - 1, left = mine.length - counts.reduce((a, b) => a + b, 0); left > 0; k = (k - 1 + radii.length) % radii.length, left--) counts[k]++;
      let i = 0;
      radii.forEach((r, ring) => {
        const n = counts[ring];
        // One or two devices sit just below the eero; three or more spread evenly round the
        // ring (everything but the top wedge), so each group is a circle rather than a fan.
        let used = n <= 1 ? 0 : n < 5 ? Math.min(ARC, ((n - 1) * NODE_GAP * 1.4) / r) : ARC;
        // Alternate full rings stop half a step short at each end, so their devices sit between
        // the neighbouring ring's devices instead of lining up beside them.
        if (ring % 2 === 1 && n >= 5) used = ARC * (1 - 1 / n);
        for (let j = 0; j < n; j++, i++) {
          const a = Math.PI / 2 + (n === 1 ? 0 : -used / 2 + (used * j) / (n - 1));
          offsets.set(mine[i].mac, { dx: Math.cos(a) * r, dy: Math.sin(a) * r, eero: e.url });
        }
      });
      reach.set(e.url, radii.length ? radii[radii.length - 1] : 0);
    }

    // 2) Stretch factors so the overall shape matches the map area.
    const place = (sx: number, sy: number) => {
      const eeroPos = new Map<string, { x: number; y: number }>();
      const topReach = Math.max(0, ...order.map((e) => (reach.get(e.url) ?? 0) * Math.cos(GAP / 2) * sy));
      const eeroY = 130 + topReach;
      let left = 0;
      for (const e of order) {
        const half = Math.max(110, (reach.get(e.url) ?? 0) * sx + 52);
        eeroPos.set(e.url, { x: left + half, y: eeroY });
        left += half * 2;
      }
      const devPos = new Map<string, { x: number; y: number; eero: string }>();
      for (const [mac, o] of offsets) {
        const p = eeroPos.get(o.eero)!;
        devPos.set(mac, { x: p.x + o.dx * sx, y: p.y + o.dy * sy, eero: o.eero });
      }
      const width = left;
      const bottom = Math.max(eeroY + 70, ...[...devPos.values()].map((p) => p.y + 40));
      return { eeroPos, devPos, width, height: bottom + 10 };
    };
    let sx = 1, sy = 1;
    const base = place(1, 1);
    const shape = base.width / base.height;
    if (shape < aspect) sx = Math.min(2.2, aspect / shape);        // too tall: spread sideways
    else sy = Math.min(1.8, shape / aspect);                       // too wide: spread downwards
    // Spreading one way also changes the other dimension a little; one correction pass is enough.
    const mid = place(sx, sy);
    const shape2 = mid.width / mid.height;
    if (shape2 < aspect * 0.9) sx = Math.min(2.4, sx * (aspect / shape2));
    else if (shape2 > aspect * 1.1) sy = Math.min(2, sy * (shape2 / aspect));
    const { eeroPos, devPos, width, height } = place(sx, sy);

    // Devices whose eero isn't known go in a row underneath.
    const perRow = Math.max(1, Math.floor(width / 64));
    visible.filter((d) => !devPos.has(d.mac)).forEach((d, i) => devPos.set(d.mac, { x: 40 + (i % perRow) * 64, y: height + 30 + Math.floor(i / perRow) * 64, eero: '' }));
    const ys = [...[...devPos.values()].map((p) => p.y + 40), height];
    const h = Math.max(...ys);
    // 3) View box: the content, padded to exactly the area's shape so it sits centred.
    let box = { x: -20, y: 0, w: width + 40, h };
    if (box.w / box.h < aspect) { const w = box.h * aspect; box = { ...box, x: box.x - (w - box.w) / 2, w }; }
    else { const hh = box.w / aspect; box = { ...box, y: box.y - (hh - box.h) / 2, h: hh }; }
    const gwPos = eeroPos.get(gw.url)!;
    return { order, gw, eeroPos, devPos, box, internet: { x: gwPos.x, y: 52 } };
  }, [eeros, visible, aspect]);

  const sel = selected?.kind === 'device' ? devices?.find((d) => d.mac === selected.id) : null;
  const selEero = selected?.kind === 'eero' ? eeros?.find((e) => e.url === selected.id) : null;

  // Pan / zoom
  const box = layout?.box ?? { x: 0, y: 0, w: W, h: 560 };
  const toSvg = (px: number, py: number) => {
    const r = svgRef.current!.getBoundingClientRect();
    // preserveAspectRatio "xMidYMid meet": one scale for both axes, content centred.
    const s = Math.min(r.width / box.w, r.height / box.h);
    const ox = (r.width - box.w * s) / 2, oy = (r.height - box.h * s) / 2;
    return { x: box.x + (px - r.left - ox) / s, y: box.y + (py - r.top - oy) / s };
  };
  const onWheel = (e: RWheelEvent<SVGSVGElement>) => {
    const p = toSvg(e.clientX, e.clientY);
    setView((v) => {
      const k = Math.min(3, Math.max(0.5, v.k * (e.deltaY < 0 ? 1.12 : 1 / 1.12)));
      return { k, x: p.x - ((p.x - v.x) * k) / v.k, y: p.y - ((p.y - v.y) * k) / v.k };
    });
  };
  const onDown = (e: RPointerEvent<SVGSVGElement>) => {
    if (e.button !== 0 || (e.target as Element).closest('[data-node]')) return;
    drag.current = { x: e.clientX, y: e.clientY, vx: view.x, vy: view.y };
    (e.target as Element).setPointerCapture?.(e.pointerId);
  };
  const onMove = (e: RPointerEvent<SVGSVGElement>) => {
    if (!drag.current || !svgRef.current) return;
    const r = svgRef.current.getBoundingClientRect();
    const sx = 1 / Math.min(r.width / box.w, r.height / box.h);
    setView((v) => ({ ...v, x: drag.current!.vx + (e.clientX - drag.current!.x) * sx, y: drag.current!.vy + (e.clientY - drag.current!.y) * sx }));
  };
  const zoom = (f: number) => setView((v) => {
    const mx = box.x + box.w / 2, my = box.y + box.h / 2;
    const k = Math.min(3, Math.max(0.5, v.k * f));
    return { k, x: mx - ((mx - v.x) * k) / v.k, y: my - ((my - v.y) * k) / v.k };
  });
  const showTip = (e: React.MouseEvent, text: string[]) => {
    const r = svgRef.current!.parentElement!.getBoundingClientRect();
    setHover({ x: e.clientX - r.left, y: e.clientY - r.top, text });
  };

  const counts = { online: (devices ?? []).filter((d) => d.connected).length, shown: visible.length };

  return (
    <div className="page">
      <PageHeader title="Network map" subtitle={net ? `${net.nickname_label || net.name} · ${eeros?.length ?? 0} eeros · ${counts.online} devices online` : 'How everything connects'} />

      <div className="grid map-layout">
        <Card pad={false}>
          <div ref={wrapRef} />
          <div className="toolbar">
            <div className="search" style={{ flex: '1 1 180px', maxWidth: 260 }}><Search size={15} /><Input placeholder="Find a device" value={q} onChange={(e) => setQ(e.target.value)} /></div>
            <Segmented<BandFilter> value={bandF} onChange={setBandF} options={[{ value: 'all', label: 'All' }, { value: '2.4', label: '2.4' }, { value: '5', label: '5' }, { value: '6', label: '6 GHz' }, { value: 'wired', label: 'Wired' }]} />
            <label className="row" style={{ gap: 8, fontSize: 12.5, color: 'var(--text-2)' }}><Toggle checked={showOffline} onChange={setShowOffline} label="Show offline" />Offline</label>
            <span style={{ flex: 1 }} />
            <Button size="sm" variant="ghost" icon={Minus} title="Zoom out" onClick={() => zoom(1 / 1.25)} />
            <Button size="sm" variant="ghost" icon={Plus} title="Zoom in" onClick={() => zoom(1.25)} />
            <Button size="sm" variant="ghost" icon={Maximize2} title="Reset view" onClick={() => setView({ x: 0, y: 0, k: 1 })} />
          </div>
          {!layout || !devices ? <div style={{ padding: 16 }}><Skeleton h={480} /></div> : (
            <div className="map-wrap" onMouseLeave={() => setHover(null)}>
              <svg ref={svgRef} viewBox={`${box.x} ${box.y} ${box.w} ${box.h}`} preserveAspectRatio="xMidYMid meet" className="map-svg" onWheel={onWheel} onPointerDown={onDown} onPointerMove={onMove}
                onPointerUp={() => { drag.current = null; }} onClick={(e) => { if (!(e.target as Element).closest('[data-node]')) setSelected(null); }}>
                <defs>
                  <radialGradient id="mapGlow"><stop offset="0%" stopColor="var(--accent)" stopOpacity="0.35" /><stop offset="100%" stopColor="var(--accent)" stopOpacity="0" /></radialGradient>
                </defs>
                <g transform={`translate(${view.x} ${view.y}) scale(${view.k})`}>
                  {/* Internet → gateway */}
                  {(() => { const g = layout.eeroPos.get(layout.gw.url)!; return <line x1={layout.internet.x} y1={layout.internet.y + 28} x2={g.x} y2={g.y - 30} className="map-link" stroke={net?.health?.internet?.isp_up === false ? 'var(--bad)' : 'var(--good)'} strokeWidth={3} />; })()}
                  {/* gateway → other eeros */}
                  {layout.order.filter((e) => e !== layout.gw).map((e) => {
                    const a = layout.eeroPos.get(layout.gw.url)!, b = layout.eeroPos.get(e.url)!;
                    const wired = e.wired || e.connection_type === 'WIRED';
                    const bars = Math.round(((e.mesh_quality_bars ?? 0) / 5) * 4);
                    // Leave each eero straight up through its clear top gap and arc over the device rings.
                    const lift = Math.max(90, a.y - 100);
                    return <path key={e.url} d={`M${a.x},${a.y - 30} C${a.x},${a.y - lift} ${b.x},${b.y - lift} ${b.x},${b.y - 30}`} fill="none" className="map-link"
                      stroke={wired ? 'var(--text-2)' : bars >= 3 ? 'var(--good)' : bars === 2 ? 'var(--warn)' : 'var(--bad)'} strokeWidth={2.5} strokeDasharray={wired ? undefined : '7 6'} />;
                  })}
                  {/* eero → devices */}
                  {visible.map((d) => {
                    const p = layout.devPos.get(d.mac), e = p?.eero ? layout.eeroPos.get(p.eero) : null;
                    if (!p || !e) return null;
                    const t = toneOf(d);
                    const dim = (q && !match(d)) || (selected?.kind === 'eero' && p.eero !== selected.id);
                    return <line key={d.mac} x1={e.x} y1={e.y} x2={p.x} y2={p.y} stroke={TONE[t]} strokeWidth={1.4} opacity={dim ? 0.1 : 0.45} strokeDasharray={d.wireless === false ? undefined : '3 4'} />;
                  })}

                  {/* Internet node */}
                  <g transform={`translate(${layout.internet.x} ${layout.internet.y})`}>
                    <circle r={28} className="map-node" />
                    <svg x={-11} y={-11} width={22} height={22} style={{ color: 'var(--good)' }}><Globe size={22} /></svg>
                    <text y={46} className="map-label strong" textAnchor="middle">{net?.geo_ip?.isp ?? 'Internet'}</text>
                  </g>

                  {/* eeros */}
                  {layout.order.map((e) => {
                    const p = layout.eeroPos.get(e.url)!;
                    const on = isOnline(e.status);
                    const active = selected?.kind === 'eero' && selected.id === e.url;
                    return (
                      <g key={e.url} data-node transform={`translate(${p.x} ${p.y})`} className="map-click"
                        onClick={() => setSelected({ kind: 'eero', id: e.url })}
                        onMouseMove={(ev) => showTip(ev, [e.location, `${e.model} · ${on ? 'online' : 'offline'}`, `${(devices ?? []).filter((d) => d.connected && d.source?.url === e.url).length} devices`])}
                        onMouseLeave={() => setHover(null)}>
                        {active && <circle r={52} fill="url(#mapGlow)" />}
                        <rect x={-30} y={-30} width={60} height={60} rx={18} className={cx('map-eero', e.gateway && 'gw', active && 'active')} />
                        <svg x={-12} y={-12} width={24} height={24} style={{ color: e.gateway ? 'var(--accent)' : 'var(--text)' }}><Router size={24} /></svg>
                        <circle cx={22} cy={-22} r={6} fill={on ? 'var(--good)' : 'var(--bad)'} stroke="var(--panel)" strokeWidth={2} />
                        <text y={-42} className="map-label strong" textAnchor="middle">{e.location}</text>
                      </g>
                    );
                  })}

                  {/* devices */}
                  {visible.map((d) => {
                    const p = layout.devPos.get(d.mac);
                    if (!p) return null;
                    const Icon = deviceIcon(d);
                    const t = toneOf(d);
                    const isSel = selected?.kind === 'device' && selected.id === d.mac;
                    const dim = (q && !match(d)) || (selected?.kind === 'eero' && p.eero !== selected.id);
                    const name = deviceName(d);
                    return (
                      <g key={d.mac} data-node transform={`translate(${p.x} ${p.y})`} className="map-click" opacity={dim ? 0.18 : 1}
                        onClick={() => setSelected({ kind: 'device', id: d.mac })}
                        onContextMenu={(ev) => { setHover(null); setSelected({ kind: 'device', id: d.mac }); menu.open(ev, deviceMenu(d, { from: 'map', openDetails: () => setSelected({ kind: 'device', id: d.mac }) })); }}
                        onMouseMove={(ev) => showTip(ev, [name, d.connected ? (d.wireless === false ? 'Wired' : `${band(d) ?? 'Wi‑Fi'} · ${signalDbm(d) ?? '?'} dBm`) : `Offline · seen ${timeAgo(d.last_active)}`, d.ip ?? ''])}
                        onMouseLeave={() => setHover(null)}>
                        {isSel && <circle r={26} fill="url(#mapGlow)" />}
                        <circle r={17} className={cx('map-dev', isSel && 'active')} stroke={TONE[t]} />
                        <svg x={-9} y={-9} width={18} height={18} style={{ color: d.connected ? 'var(--text)' : 'var(--faint)' }}><Icon size={18} /></svg>
                        {(d.paused || d.blacklisted) && <circle cx={13} cy={-13} r={5} fill={d.blacklisted ? 'var(--bad)' : 'var(--warn)'} stroke="var(--panel)" strokeWidth={2} />}
                        {(view.k >= 0.95 || isSel || (q && match(d))) && <text y={31} className="map-label" textAnchor="middle">{name.length > 13 ? `${name.slice(0, 12)}…` : name}</text>}
                      </g>
                    );
                  })}
                </g>
              </svg>
              {hover && (
                <div className="tooltip" style={{ left: hover.x, top: hover.y - 10 }}>
                  <div className="tt-title" style={{ color: 'var(--text)', fontWeight: 600 }}>{hover.text[0]}</div>
                  {hover.text.slice(1).filter(Boolean).map((t, i) => <div key={i} className="tt-row" style={{ color: 'var(--muted)' }}>{t}</div>)}
                </div>
              )}
              <div className="map-legend">
                <span><i style={{ background: 'var(--good)' }} />Strong</span>
                <span><i style={{ background: 'var(--warn)' }} />Fair</span>
                <span><i style={{ background: 'var(--bad)' }} />Weak</span>
                <span><i style={{ background: 'var(--text-2)' }} />Wired</span>
                <span className="muted">Dashed = wireless · scroll to zoom, drag to move</span>
              </div>
            </div>
          )}
        </Card>

        <Card title={sel ? deviceName(sel) : selEero ? selEero.location : 'Details'} icon={sel ? Smartphone : selEero ? Router : Share2}
          subtitle={sel ? (sel.manufacturer ?? 'Device') : selEero ? `${selEero.model}${selEero.gateway ? ' · Gateway' : ''}` : `${counts.shown} devices shown`}>
          {sel ? (
            <>
              <KV items={[
                ['Status', sel.connected ? <Badge tone="good">Online</Badge> : <Badge>Offline · {timeAgo(sel.last_active)}</Badge>],
                ['Connected to', sel.source?.location ?? '—'],
                ['Connection', sel.wireless === false ? <span className="row"><Cable size={13} />Wired</span> : band(sel) ?? 'Wi‑Fi'],
                ['Signal', sel.wireless === false ? '—' : <span className="row" style={{ justifyContent: 'flex-end' }}><SignalBars bars={signalBars(sel)} />{signalDbm(sel) != null ? `${signalDbm(sel)} dBm · ${QUALITY[signalBars(sel)]}` : '—'}</span>],
                // oxlint-disable-next-line react/jsx-key -- KV rows are keyed inside <KV>
                ['IP address', <span className="mono">{sel.ip ?? '—'}</span>],
                ['Data (24h)', (() => { const u = byMac.get(String(sel.mac).toLowerCase()); return u ? fmtBytes(u.down + u.up) : '—'; })()],
                ['Profile', sel.profile?.name ?? 'None'],
              ]} />
              <div className="map-actions mt-16">
                {!sel.connected && <WakeButton d={sel} compact />}
                <Button icon={sel.paused ? Play : Pause} variant={sel.paused ? 'primary' : 'secondary'} loading={busy === 'pause'} disabled={sel.blacklisted}
                  onClick={() => { const d = sel, was = !!sel.paused; run('pause', () => eero.updateDevice(nid!, d, { paused: !was }), was ? 'Internet resumed.' : 'Internet paused.', () => eero.updateDevice(nid!, d, { paused: was })); }}>{sel.paused ? 'Resume' : 'Pause'}</Button>
                <Button onClick={() => go('devices')}>Open in Devices</Button>
              </div>
            </>
          ) : selEero ? (
            <>
              <KV items={[
                ['Status', isOnline(selEero.status) ? <Badge tone="good">Online</Badge> : <Badge tone="bad">Offline</Badge>],
                ['Backhaul', selEero.gateway ? 'Gateway (wired)' : selEero.wired ? 'Wired' : `Wireless · ${QUALITY[Math.round(((selEero.mesh_quality_bars ?? 0) / 5) * 4)]}`],
                ['Devices', (devices ?? []).filter((d) => d.connected && d.source?.url === selEero.url).length],
                // oxlint-disable-next-line react/jsx-key -- KV rows are keyed inside <KV>
                ['IP address', <span className="mono">{selEero.ip_address ?? '—'}</span>],
                // oxlint-disable-next-line react/jsx-key -- KV rows are keyed inside <KV>
                ['Firmware', <span className="mono">{selEero.os_version ?? '—'}</span>],
              ]} />
              <p className="muted" style={{ fontSize: 12.5, marginTop: 12 }}>Devices on other eeros are dimmed. Click an empty spot on the map to clear.</p>
              <Button className="mt-8" onClick={() => go('eeros')}>Open in eeros</Button>
            </>
          ) : (
            <Empty icon={Share2} title="Click anything on the map">Pick a device or an eero to see its details here. Hover for a quick look, or right-click a device for actions.</Empty>
          )}
        </Card>
      </div>
      {menu.element}
    </div>
  );
}
