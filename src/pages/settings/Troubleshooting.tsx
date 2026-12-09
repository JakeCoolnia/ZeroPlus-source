import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Activity, ArrowRight, Bug, ClipboardCopy, Gauge, HeartPulse, Lightbulb, LifeBuoy, Power, RefreshCw, Router, ScrollText, Stethoscope, Trash2, Unplug, WifiOff, Wrench, Zap } from 'lucide-react';
import { useAction, useAlive, useApp, useDevices, useEeros, useGuard, useNetwork, useSupport, useUpdates, useUsage24h } from '../../state';
import { appApi, bridge, eero, isDesktop, unwrap, type ApiLogEntry, type ErrorLogEntry, type NetcheckResult } from '../../lib/api';
import { deviceName, isOnline, signalBars, speedValue, timeAgo } from '../../lib/format';
import { redactValue } from '../../lib/redact';
import { Badge, Button, Card, Empty, KV, PageHeader, Select, SettingRow, StatusDot, cx } from '../../components/ui';
import { LEDS, PROBLEMS, daysText, type Ctx } from './troubleshooting-guides';
const SYMPTOMS = [
  { value: 'connection_drops', label: 'My connection drops' },
  { value: 'internet_slow', label: 'Internet is slow' },
  { value: 'internet_offline', label: 'Internet is offline' },
  { value: 'eeros_red', label: 'An eero light is red' },
];
const PENDING = /^(not_started|running|in_progress|pending|started|queued|scheduled|diagnosing)$/i;
const DAY = 86400e3;

type Tone = 'good' | 'warn' | 'bad' | 'off';
interface Check { id: string; tone: Tone; title: string; detail: string; fix?: { label: string; run(): void } }

/** eero's cloud diagnostics: POST {net}/diagnostics, then read it until it finishes. */
function useDiagnostics() {
  const { nid, toast } = useApp();
  const [symptom, setSymptom] = useState('connection_drops');
  const [result, setResult] = useState<any>(null);
  const [running, setRunning] = useState(false);
  const alive = useAlive();
  useEffect(() => { if (nid) eero.diagnostics(nid).then(setResult).catch(() => {}); }, [nid]);
  const run = async (s = symptom) => {
    setSymptom(s);
    setRunning(true);
    try {
      await eero.runDiagnostics(nid!, s);
      let r: any = null;
      for (let i = 0; i < 30; i++) {
        await new Promise((res) => setTimeout(res, 3000));
        if (!alive.current) return; // page closed: stop polling
        r = await eero.diagnostics(nid!);
        if (!PENDING.test(String(r?.status ?? ''))) break;
      }
      setResult(r);
      toast(PENDING.test(String(r?.status ?? '')) ? 'eero is still diagnosing. Check back in a minute.' : 'Diagnostics finished.', 'good');
    } catch (e: any) {
      toast(e?.message || 'Diagnostics failed.', 'bad');
    } finally {
      setRunning(false);
    }
  };
  return { symptom, setSymptom, result, running, run };
}

export default function Troubleshooting() {
  const { nid, speedtest, refreshAll, toast, mode, account, go, prefs, confirm } = useApp();
  const { data: net } = useNetwork();
  const { data: eeros } = useEeros();
  const { data: devices } = useDevices();
  const { data: updates } = useUpdates();
  const usage = useUsage24h();
  const { run, busy } = useAction();
  const guard = useGuard();
  const diag = useDiagnostics();
  const diagRef = useRef<HTMLDivElement>(null);
  const [checks, setChecks] = useState<NetcheckResult[] | null>(null);
  const [checking, setChecking] = useState(false);
  const [log, setLog] = useState<ApiLogEntry[]>([]);
  const [appErrors, setAppErrors] = useState<ErrorLogEntry[]>([]);
  const [problem, setProblem] = useState<string | null>(null);

  const loadLog = () => appApi.apiLog().then(setLog).catch(() => {});
  useEffect(() => {
    if (bridge?.app.errorLog) unwrap(bridge.app.errorLog()).then(setAppErrors).catch(() => {});
    loadLog();
    const t = setInterval(() => { if (document.visibilityState === 'visible') loadLog(); }, 5000);
    return () => clearInterval(t);
  }, []);

  const runChecks = async () => {
    setChecking(true);
    try { setChecks(await appApi.netcheck()); } catch (e: any) { toast(e.message, 'bad'); } finally { setChecking(false); }
  };
  const restartNetwork = async () => {
    if (await guard({ title: 'Restart your network?', body: 'Every eero restarts. Devices go offline for a few minutes.', confirmLabel: 'Restart network', danger: true }))
      run('reboot', () => eero.rebootNetwork(nid!), 'Network restart started.');
  };
  const runDiag = (s: string) => { diagRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }); diag.run(s); };

  // ---- What Zero+ can tell from the data it already has ----
  const facts = useMemo(() => {
    const down = speedValue(net?.speed?.down), up = speedValue(net?.speed?.up);
    const mbps = (v: { value: number | null; units: string }) => (v.value == null ? null : /^g/i.test(v.units) ? v.value * 1000 : v.value);
    const sats = (eeros ?? []).filter((e) => !e.gateway);
    return {
      ispUp: net ? net.health?.internet?.isp_up !== false : null,
      gateway: (eeros ?? []).find((e) => e.gateway),
      offline: (eeros ?? []).filter((e) => !isOnline(e.status)),
      weakMesh: sats.filter((e) => !e.wired && typeof e.mesh_quality_bars === 'number' && e.mesh_quality_bars <= 2),
      wiredSats: sats.filter((e) => e.wired).length,
      down: mbps(down), up: mbps(up), speedAge: net?.speed?.date ? Date.now() - Date.parse(net.speed.date) : null,
      weakDevices: (devices ?? []).filter((d) => d.connected && d.wireless !== false && signalBars(d) <= 1),
      paused: (devices ?? []).filter((d) => d.paused || d.blacklisted),
      // The gateway eero's own restart time is the real one (the network-wide field lags behind updates).
      uptime: (() => {
        const t = Date.parse((eeros ?? []).find((e) => e.gateway)?.last_reboot ?? net?.last_reboot ?? '');
        return Number.isFinite(t) ? Date.now() - t : null;
      })(),
      apiErrors: log.filter((l) => l.status === 0 || l.status >= 500).length,
      // eero's usage list sometimes has only a MAC, so take the name from the device list.
      topUser: usage.top[0] && {
        ...usage.top[0],
        name: (() => { const d = (devices ?? []).find((x) => String(x.mac).toLowerCase() === usage.top[0].mac); return d ? deviceName(d) : usage.top[0].name; })(),
      },
    };
  }, [net, eeros, devices, log, usage.top]);

  const health: Check[] = useMemo(() => {
    if (!net || !eeros) return [];
    const out: Check[] = [];
    out.push(facts.ispUp
      ? { id: 'isp', tone: 'good', title: 'Internet connection', detail: `Online through ${net.geo_ip?.isp ?? 'your provider'}.` }
      : { id: 'isp', tone: 'bad', title: 'Internet connection', detail: 'Your gateway eero can’t reach the internet. Check your modem or provider.', fix: { label: 'What to do', run: () => setProblem('down') } });
    out.push(!facts.offline.length
      ? { id: 'eeros', tone: 'good', title: 'eeros', detail: eeros.length === 1 ? 'Your eero is online.' : eeros.length === 2 ? 'Both eeros are online.' : `All ${eeros.length} eeros are online.` }
      : { id: 'eeros', tone: 'bad', title: 'eeros', detail: `${facts.offline.map((e) => e.location).join(', ')} ${facts.offline.length === 1 ? 'is' : 'are'} offline.`, fix: { label: 'What to do', run: () => setProblem('red') } });
    const sats = eeros.filter((e) => !e.gateway);
    if (sats.length) {
      out.push(!facts.weakMesh.length
        ? { id: 'mesh', tone: 'good', title: 'Mesh links', detail: facts.wiredSats === sats.length ? 'Every extra eero is wired by Ethernet, the best kind of link.' : 'Every eero has a good link back to the gateway.' }
        : { id: 'mesh', tone: 'warn', title: 'Mesh links', detail: `${facts.weakMesh.map((e) => `${e.location} (${e.mesh_quality_bars}/5)`).join(', ')} ${facts.weakMesh.length === 1 ? 'has' : 'have'} a weak link to the rest of the mesh.`, fix: { label: 'How to fix', run: () => setProblem('weak') } });
    }
    out.push(updates?.has_update
      ? { id: 'fw', tone: 'warn', title: 'eeroOS', detail: 'An update is available. Updates often fix bugs and stability problems.', fix: { label: 'Open updates', run: () => go('updates') } }
      : { id: 'fw', tone: 'good', title: 'eeroOS', detail: 'Your eeros are up to date.' });
    if (facts.down != null) {
      const pct = prefs.planDown ? Math.round((facts.down / prefs.planDown) * 100) : null;
      const stale = facts.speedAge != null && facts.speedAge > 7 * DAY;
      out.push(pct != null && pct < 60
        ? { id: 'speed', tone: 'warn', title: 'Speed', detail: `Last test got ${Math.round(facts.down)} Mbps, ${pct}% of your ${prefs.planDown} Mbps plan.`, fix: { label: 'What to do', run: () => setProblem('slow') } }
        : stale
          ? { id: 'speed', tone: 'warn', title: 'Speed', detail: `The last speed test was ${timeAgo(net.speed?.date)}. Run a new one for a fair picture.`, fix: { label: 'Run test', run: () => speedtest.run() } }
          : { id: 'speed', tone: 'good', title: 'Speed', detail: `${Math.round(facts.down)} / ${Math.round(facts.up ?? 0)} Mbps ${timeAgo(net.speed?.date)}${pct != null ? `, ${pct}% of your plan` : ''}.` });
    }
    out.push(!facts.weakDevices.length
      ? { id: 'wifi', tone: 'good', title: 'Device signal', detail: 'No connected devices have a weak signal.' }
      : { id: 'wifi', tone: 'warn', title: 'Device signal', detail: `${facts.weakDevices.length} device${facts.weakDevices.length === 1 ? ' has' : 's have'} a weak signal: ${facts.weakDevices.slice(0, 3).map(deviceName).join(', ')}${facts.weakDevices.length > 3 ? '…' : ''}.`, fix: { label: 'How to fix', run: () => setProblem('weak') } });
    if (facts.uptime != null) {
      out.push(facts.uptime > 45 * DAY
        ? { id: 'up', tone: 'warn', title: 'Last restart', detail: `${daysText(facts.uptime)} ago. A restart can clear up slowness that builds over time.`, fix: { label: 'Restart', run: restartNetwork } }
        : { id: 'up', tone: 'good', title: 'Last restart', detail: `${daysText(facts.uptime)} ago.` });
    }
    if (checks) {
      const bad = checks.filter((c) => !c.ok);
      out.push(!bad.length
        ? { id: 'pc', tone: 'good', title: 'This PC', detail: 'Reaches eero and the internet normally.' }
        : { id: 'pc', tone: 'bad', title: 'This PC', detail: `Couldn’t reach ${bad.map((c) => c.label).join(', ')}.`, fix: { label: 'What to do', run: () => setProblem('down') } });
    }
    return out;
  }, [net, eeros, updates, facts, prefs.planDown, checks]); // eslint-disable-line react-hooks/exhaustive-deps

  const issues = health.filter((c) => c.tone === 'bad' || c.tone === 'warn').length;

  // Emails and phone numbers are hidden, so the report is safe to paste somewhere public.
  const report = () => JSON.stringify(redactValue({
    generated: new Date().toISOString(),
    mode,
    network: net && { name: net.name, status: net.status, isp_up: net.health?.internet?.isp_up, isp: net.geo_ip?.isp, speed: { down: speedValue(net.speed?.down), up: speedValue(net.speed?.up), date: net.speed?.date }, last_reboot: net.last_reboot, wpa3: net.wpa3, band_steering: net.band_steering, upnp: net.upnp, ipv6: net.ipv6_upstream, sqm: net.sqm },
    health: health.map((c) => ({ check: c.title, result: c.tone, detail: c.detail })),
    eeros: eeros?.map((e) => ({ location: e.location, model: e.model, firmware: e.os_version, status: e.status, gateway: !!e.gateway, wired: !!e.wired, mesh_bars: e.mesh_quality_bars, clients: e.connected_clients_count, last_reboot: e.last_reboot })),
    devices: { total: devices?.length, online: devices?.filter((d) => d.connected).length, weak_signal: facts.weakDevices.length },
    connectivity: checks,
    recentApiErrors: log.filter((l) => l.status === 0 || l.status >= 400).slice(0, 15),
    // Errors inside Zero+ itself (errors.log), newest last, without long stack traces.
    recentAppErrors: appErrors.slice(-10).map((e) => ({ at: e.at, where: e.where, message: e.message, stack: e.stack?.split(/\r?\n/).slice(0, 4).join(' | ') })),
    accountNetworks: account?.networks?.count,
  }), null, 2);

  /**
   * Opens a new bug report on GitHub with the version, Windows and eero models filled in. The
   * diagnostic report goes on the clipboard (not in the link) so you can check it before pasting.
   */
  const reportProblem = async () => {
    const proceed = await confirm({
      title: 'Bug reports on GitHub are public',
      body: <>Anyone can read what you post there. <b>Don’t include your email address, phone number, passwords or sign-in codes.</b> Your diagnostic report is copied for you with emails and phone numbers already hidden; check it before you paste.</>,
      confirmLabel: 'Open GitHub',
    });
    if (!proceed) return;
    const info = await appApi.info().catch(() => null);
    const build = Number(String(info?.osRelease ?? '').split('.')[2]) || 0;
    const q = new URLSearchParams({
      template: 'bug_report.yml',
      version: info?.version ?? '',
      windows: build >= 22000 ? 'Windows 11' : build ? 'Windows 10' : 'Other',
      eero: [...new Set((eeros ?? []).map((e: any) => e.model).filter(Boolean))].join(', '),
    });
    await appApi.copy(report()).catch(() => {});
    await appApi.openExternal(`https://github.com/JakeCoolnia/ZeroPlus/issues/new?${q}`).catch(() => {});
    toast('Your diagnostic report is copied (emails and phone numbers hidden). Paste it into the “Diagnostic report” box after checking it; it includes your network’s name.', 'info');
  };

  return (
    <div className="page">
      <PageHeader title="Troubleshooting" subtitle="Find out what’s wrong and how to fix it"
        actions={<>
          <Button icon={Bug} onClick={reportProblem}>Report a problem</Button>
          <Button icon={ClipboardCopy} onClick={async () => { await appApi.copy(report()); toast('Diagnostic report copied. Paste it into a support chat.', 'good'); }}>Copy diagnostic report</Button>
        </>} />

      {/* ---------- Health check ---------- */}
      <section className={cx('card ts-health', issues ? 'warn' : 'good')}>
        <div className="ts-health-head">
          <span className={cx('orb', !health.length ? 'good' : health.some((c) => c.tone === 'bad') ? 'bad' : issues ? 'warn' : 'good')}>
            {health.some((c) => c.tone === 'bad') ? <WifiOff size={22} /> : <Stethoscope size={22} />}
          </span>
          <div style={{ flex: 1, minWidth: 0 }}>
            <h2>{!health.length ? 'Checking your network…' : issues ? `${issues} thing${issues === 1 ? '' : 's'} to look at` : 'Everything looks healthy'}</h2>
            <p className="muted">Zero+ checks your eeros, connection, signal and updates using the data eero reports. Nothing is changed.</p>
          </div>
          {isDesktop && <Button size="sm" icon={Activity} loading={checking} onClick={runChecks}>{checks ? 'Re-check this PC' : 'Also check this PC'}</Button>}
        </div>
        <div className="ts-checks">
          {health.map((c) => (
            <div key={c.id} className={cx('ts-check', c.tone)}>
              <StatusDot tone={c.tone} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <b>{c.title}</b>
                <span>{c.detail}</span>
              </div>
              {c.fix && <Button size="sm" variant="ghost" onClick={c.fix.run}>{c.fix.label}<ArrowRight size={13} /></Button>}
            </div>
          ))}
        </div>
      </section>

      {/* ---------- Guided troubleshooter ---------- */}
      <div className="section-title"><Wrench size={14} />What’s going wrong?</div>
      <div className="ts-problems">
        {PROBLEMS.map((p) => (
          <button key={p.id} type="button" className={cx('ts-problem', problem === p.id && 'active')} onClick={() => setProblem(problem === p.id ? null : p.id)} aria-pressed={problem === p.id}>
            <span className="ts-problem-ico"><p.icon size={17} /></span>
            <span>{p.label}</span>
          </button>
        ))}
      </div>
      {problem && (() => {
        const p = PROBLEMS.find((x) => x.id === problem)!;
        const ctx: Ctx = { facts, net, prefs, go, speedtest, restartNetwork, runDiag, busy };
        const seen = p.seen?.(ctx).filter(Boolean) as ReactNode[] | undefined;
        return (
          <section className="card ts-guide">
            <div className="ts-guide-head">
              <span className="ts-problem-ico big"><p.icon size={20} /></span>
              <div style={{ flex: 1, minWidth: 0 }}><h3>{p.label}</h3><p className="muted">{p.intro}</p></div>
              <Button size="sm" variant="ghost" onClick={() => setProblem(null)}>Close</Button>
            </div>
            <div className="ts-guide-body">
              <div>
                {seen && seen.length > 0 && (
                  <div className="ts-block">
                    <div className="ts-block-title">What Zero+ sees</div>
                    <ul className="ts-seen">{seen.map((s, i) => <li key={i}>{s}</li>)}</ul>
                  </div>
                )}
                <div className="ts-block">
                  <div className="ts-block-title">Try in Zero+</div>
                  <div className="ts-actions">{p.actions(ctx)}</div>
                </div>
              </div>
              <div className="ts-block">
                <div className="ts-block-title">Things to try yourself</div>
                <ol className="ts-steps">{p.steps.map((s, i) => <li key={i}>{s}</li>)}</ol>
              </div>
            </div>
          </section>
        );
      })()}

      {/* ---------- Tools ---------- */}
      <div className="section-title"><Zap size={14} />Tools</div>
      <div className="grid g-2">
        <Card title="Quick fixes" icon={Stethoscope}>
          <SettingRow title="Run a speed test" desc={`eero measures at your gateway, so it shows what your provider delivers. Last: ${net ? `${Math.round(speedValue(net.speed?.down).value ?? 0) || '—'} / ${Math.round(speedValue(net.speed?.up).value ?? 0) || '—'} Mbps, ${timeAgo(net.speed?.date)}` : '—'}.`}>
            <Button icon={Gauge} loading={speedtest.running} onClick={speedtest.run}>Test</Button>
          </SettingRow>
          <SettingRow title="Restart network" desc="Restarts every eero together. Fixes most slowdowns and drops; about 3–5 minutes offline.">
            <Button icon={Power} variant="danger" loading={busy === 'reboot'} onClick={restartNetwork}>Restart</Button>
          </SettingRow>
          <SettingRow title="Reload all data" desc="Fetches fresh data from eero now, if something in Zero+ looks out of date.">
            <Button icon={RefreshCw} onClick={async () => { await refreshAll(); toast('Data refreshed.', 'good'); }}>Reload</Button>
          </SettingRow>
        </Card>

        <Card title="Restart a single eero" icon={Router} subtitle="For one eero that’s red or misbehaving">
          {(eeros ?? []).map((e) => (
            <SettingRow key={e.url} title={<span className="row"><StatusDot tone={isOnline(e.status) ? 'good' : 'bad'} />{e.location}{e.gateway && <Badge>Gateway</Badge>}</span>}
              desc={`${e.model} · ${e.wired ? 'wired' : typeof e.mesh_quality_bars === 'number' ? `mesh ${e.mesh_quality_bars}/5` : 'wireless'} · last restart ${timeAgo(e.last_reboot)}`}>
              <Button size="sm" icon={Power} loading={busy === `r:${e.url}`} onClick={async () => {
                if (await guard({ title: `Restart ${e.location}?`, body: e.gateway ? 'This is your gateway. Your whole network goes offline while it restarts.' : 'Devices on this eero switch to another one or drop briefly.', confirmLabel: 'Restart', danger: true }))
                  run(`r:${e.url}`, () => eero.rebootEero(e.url), `${e.location} is restarting.`);
              }}>Restart</Button>
            </SettingRow>
          ))}
        </Card>
      </div>

      <div className="grid g-main mt-16">
        <div ref={diagRef} style={{ minWidth: 0 }}><CloudDiagnostics diag={diag} /></div>
        <SupportCard />
      </div>

      {/* ---------- Reference ---------- */}
      <div className="section-title"><Lightbulb size={14} />eero lights & reset button</div>
      <div className="grid g-2">
        <Card title="What the light means" icon={Lightbulb}>
          <div className="ts-leds">
            {LEDS.map((l) => (
              <div key={l.label} className="ts-led">
                <span className={cx('ts-led-dot', l.cls)} />
                <div><b>{l.label}</b><span>{l.meaning}</span></div>
              </div>
            ))}
          </div>
        </Card>
        <Card title="Using the reset button" icon={Unplug} subtitle="Last resort, for an eero that won’t come back">
          <div className="ts-resets">
            <div className="ts-reset">
              <span className="ts-reset-n">1</span>
              <div><b>Unplug and plug back in</b><span>Pull the power for 10 seconds. This is safe and fixes most stuck eeros.</span></div>
            </div>
            <div className="ts-reset">
              <span className="ts-reset-n">2</span>
              <div><b>Soft reset (hold about 7 seconds)</b><span>Hold the reset pin until the light flashes yellow. It clears that eero’s network settings but keeps it on your account; it rejoins once set up again in the eero app.</span></div>
            </div>
            <div className="ts-reset danger">
              <span className="ts-reset-n">3</span>
              <div><b>Hard reset (hold about 15 seconds)</b><span>Hold until the light flashes red. Factory-resets that eero and removes it from your network. On the gateway, the whole network has to be set up again.</span></div>
            </div>
          </div>
          <div className="up-hint">
            <Lightbulb size={15} />
            <span>Before using the reset pin, try <b>Restart a single eero</b> above and <b>Diagnose with eero</b>. After any reset, finish setting the eero up in the eero app. A paperclip or SIM tool fits the reset hole on the back.</span>
          </div>
        </Card>
      </div>

      {/* ---------- Advanced ---------- */}
      <div className="section-title"><ScrollText size={14} />Advanced</div>
      <Card title="Connection check from this PC" icon={Activity}
        subtitle="Looks up and opens the eero cloud and two popular sites from this computer. Slow DNS (over ~100 ms) or failures point to a DNS or internet problem rather than Wi‑Fi."
        actions={<Button size="sm" icon={Activity} loading={checking} disabled={!isDesktop} onClick={runChecks}>Run check</Button>} pad={false}>
        {!checks ? (
          <Empty icon={Activity} title={isDesktop ? 'Not run yet' : 'Desktop app only'}>{isDesktop ? 'Checks whether this computer can reach eero and the wider internet.' : 'Connection checks run from the Zero+ desktop app.'}</Empty>
        ) : (
          <table className="table">
            <thead><tr><th>Target</th><th>Address</th><th className="num">DNS lookup</th><th className="num">HTTPS</th><th>Result</th></tr></thead>
            <tbody>
              {checks.map((c) => (
                <tr key={c.host}>
                  <td style={{ fontWeight: 560 }}>{c.label}<div className="muted mono" style={{ fontSize: 11.5 }}>{c.host}</div></td>
                  <td className="mono">{c.address ?? '—'}</td>
                  <td className={cx('num mono', c.dnsMs != null && c.dnsMs > 100 && 'ts-slow')}>{c.dnsMs != null ? `${c.dnsMs} ms` : '—'}</td>
                  <td className={cx('num mono', c.httpMs != null && c.httpMs > 800 && 'ts-slow')}>{c.httpMs != null ? `${c.httpMs} ms` : '—'}</td>
                  <td>{c.ok ? <Badge tone="good">Reachable</Badge> : <Badge tone="bad">{c.error ?? 'Failed'}</Badge>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>

      <Card title="eero API log" icon={ScrollText} subtitle="Recent requests Zero+ sent to eero. Red rows show where a setting failed to save and why."
        actions={isDesktop && <Button size="sm" variant="ghost" icon={Trash2} onClick={async () => { await appApi.clearApiLog(); loadLog(); }}>Clear</Button>} pad={false}>
        {log.length === 0 ? (
          <Empty icon={ScrollText} title={mode === 'demo' ? 'Demo mode doesn’t call eero' : 'No requests yet'}>{mode === 'demo' ? 'Sign in with your eero account to see real API traffic here.' : 'Requests appear here as you use the app.'}</Empty>
        ) : (
          <div className="table-wrap" style={{ maxHeight: 360, overflowY: 'auto' }}>
            <table className="table">
              <thead><tr><th>Time</th><th>Method</th><th>Path</th><th className="num">Status</th><th className="num">Time</th><th>Error</th></tr></thead>
              <tbody>
                {log.map((l) => (
                  <tr key={l.id}>
                    <td className="muted mono">{new Date(l.time).toLocaleTimeString()}</td>
                    <td className="mono">{l.method}</td>
                    <td className="mono" style={{ maxWidth: 420, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{l.path}</td>
                    <td className={`num log-status ${l.status >= 200 && l.status < 300 ? 'log-ok' : 'log-err'}`}>{l.status || 'ERR'}</td>
                    <td className="num mono muted">{l.ms} ms</td>
                    <td className="mono muted">{l.error ?? ''}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}

function CloudDiagnostics({ diag }: { diag: ReturnType<typeof useDiagnostics> }) {
  const { result, running, symptom, setSymptom, run } = diag;
  const results: any[] = Array.isArray(result?.results) ? result.results : [];
  const area = result?.issue_area && !/^(none|no_?issues?|ok|good|null)$/i.test(result.issue_area) ? result.issue_area : null;
  return (
    <Card title="Diagnose with eero" icon={HeartPulse} subtitle="eero’s cloud tests your network for the problem you pick. Nothing restarts.">
      <div className="row">
        <Select value={symptom} onChange={setSymptom} options={SYMPTOMS} label="Problem to diagnose" />
        <Button variant="primary" icon={HeartPulse} loading={running} onClick={() => run()}>{running ? 'Diagnosing…' : 'Run'}</Button>
      </div>
      <div className="mt-16">
        {!result || result.status === 'not_started' ? <span className="muted" style={{ fontSize: 13 }}>No diagnostics run yet.</span> : (
          <>
            <div className="row" style={{ marginBottom: 8 }}>
              <Badge tone={PENDING.test(String(result.status)) ? 'warn' : area ? 'bad' : 'good'}>{String(result.status).replace(/_/g, ' ')}</Badge>
              {area && <span>Problem area: <b>{String(area).replace(/_/g, ' ')}</b></span>}
            </div>
            {/timed_?out|fail|error/i.test(String(result.status)) && !results.length && (
              <p className="muted" style={{ fontSize: 12.5, margin: '4px 0 0' }}>eero’s cloud couldn’t finish this check. That’s on eero’s side; try again in a few minutes.</p>
            )}
            {results.map((r, i) => (
              <div key={i} className="feed-item">
                <StatusDot tone={/pass|good|ok|success/i.test(r.status) ? 'good' : /warn/i.test(r.status) ? 'warn' : /fail|bad|problem/i.test(r.status) ? 'bad' : 'off'} />
                <div style={{ flex: 1 }}><b>{r.name}</b>{r.detail && <div className="muted" style={{ fontSize: 12 }}>{r.detail}</div>}</div>
                <span className="when">{r.status}</span>
              </div>
            ))}
          </>
        )}
      </div>
    </Card>
  );
}

function SupportCard() {
  const { data: s } = useSupport();
  const email = s && (/^mailto:/i.test(s.email_web_form_url ?? '') ? String(s.email_web_form_url).replace(/^mailto:/i, '').split('?')[0] : s.email_web_form_url);
  return (
    <Card title="Get help" icon={LifeBuoy} subtitle={s?.name ? `Support for this network: ${s.name}` : 'When nothing else works'}>
      <KV items={[
        ['Phone', s?.support_phone ?? '—'],
        ['Email', email ?? '—'],
        ['Help site', s?.help_url ? <button className="linklike" onClick={() => appApi.openExternal(s.help_url)}>Open</button> : '—'],
      ]} />
      <p className="muted" style={{ fontSize: 12.5, margin: '12px 0 0' }}>Copy the diagnostic report (top of this page) and paste it into your support chat. It has no passwords.</p>
    </Card>
  );
}
