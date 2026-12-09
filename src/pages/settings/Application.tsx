import { useEffect, useRef, useState } from 'react';
import { BrandMark } from '../../components/BrandMark';
import { Bell, CircleCheck, Cpu, Download, FolderOpen, LogOut, Palette, Pipette, RefreshCw, Rocket, RotateCcw, Settings2, Sparkles, UserRound, Trash2 } from 'lucide-react';
import { useApp, useGuard } from '../../state';
import { clearSavedData } from '../../lib/query';
import { resetNotes } from '../../lib/notes';
import { appApi, bridge, isDesktop, unwrap, type AppInfo, type Prefs, type UpdaterState } from '../../lib/api';
import { fmtBytes, timeAgo } from '../../lib/format';
import { ACCENT_PRESETS, applyTheme, isHex } from '../../lib/theme';
import { RELEASES } from '../../lib/releases';
import { WhatsNewDialog } from '../../components/WhatsNew';
import { Badge, Button, Card, Input, KV, Meter, Notice, PageHeader, Segmented, Select, SettingRow, Toggle, cx } from '../../components/ui';

export default function Application() {
  const { prefs, updatePrefs, toast, signOut, account, mode } = useApp();
  const guard = useGuard();
  // The colour picker fires continuously while dragging: preview live, save once it settles.
  const saveTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const pendingHex = useRef<string | null>(null);
  const saveCustom = () => {
    clearTimeout(saveTimer.current);
    if (pendingHex.current) updatePrefs({ accent: 'custom', accentCustom: pendingHex.current });
    pendingHex.current = null;
  };
  // Leaving the page straight after picking a colour still saves it.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => saveCustom, []);
  const setCustom = (hex: string) => {
    applyTheme(prefs.theme, 'custom', hex);
    pendingHex.current = hex;
    clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(saveCustom, 350);
  };
  const [info, setInfo] = useState<AppInfo | null>(null);
  const [showNews, setShowNews] = useState(false);
  const [upd, setUpd] = useState<UpdaterState>({ status: 'idle' });
  const [checking, setChecking] = useState(false);

  useEffect(() => {
    appApi.info().then(setInfo).catch(() => {});
    if (!bridge) return;
    unwrap(bridge.updater.state()).then(setUpd).catch(() => {});
    return bridge.updater.onEvent(setUpd);
  }, []);

  const check = async () => {
    if (!bridge) return;
    setChecking(true);
    try {
      await unwrap(bridge.updater.check());
    } catch (e: any) {
      toast(e.message, 'info');
    } finally {
      setChecking(false);
    }
  };
  const download = async () => { try { await unwrap(bridge!.updater.download()); } catch (e: any) { toast(e.message, 'bad'); } };
  const install = async () => { try { await unwrap(bridge!.updater.install()); } catch (e: any) { toast(e.message, 'bad'); } };

  const statusText: Record<UpdaterState['status'], string> = {
    idle: 'No update check has run yet.',
    checking: 'Checking for updates…',
    available: `Version ${upd.version} is available.`,
    none: 'You’re on the latest version.',
    downloading: `Downloading update… ${Math.round(upd.percent ?? 0)}%`,
    downloaded: `Version ${upd.version} is ready to install.`,
    error: upd.message ?? 'The update check failed.',
  };

  return (
    <div className="page">
      <PageHeader title="Application" subtitle="Zero+ version, updates and preferences" />

      <section className="card version-hero">
<BrandMark size={56} />
        <div style={{ flex: 1 }}>
          <h2>Zero+ <span className="mono" style={{ fontSize: 15, color: 'var(--muted)' }}>v{info?.version ?? '—'}</span>
            {info && <Badge tone={info.packaged ? 'good' : 'warn'}>{info.packaged ? 'Installed build' : isDesktop ? 'Development build' : 'Browser preview'}</Badge>}
            <Badge>{prefs.updateChannel === 'beta' ? 'Beta channel' : 'Stable channel'}</Badge>
          </h2>
          <p>A desktop control center for eero networks · {info?.platform === 'win32' ? 'Windows' : info?.platform} {info?.arch}</p>
        </div>
        <div className="row" style={{ flexWrap: 'wrap', justifyContent: 'flex-end' }}>
          <Button icon={Sparkles} onClick={() => setShowNews(true)}>What’s new</Button>
          <Button variant="primary" icon={RefreshCw} loading={checking || upd.status === 'checking'} disabled={!isDesktop} onClick={check}>Check for updates</Button>
        </div>
        {showNews && <WhatsNewDialog mode="history" version={info?.version ?? RELEASES[0].version} releases={RELEASES} onClose={() => setShowNews(false)} />}
      </section>

      <div className="grid g-main">
        <Card title="App updates" icon={Download}>
          <div className="status-line">
            {upd.status === 'none' ? <CircleCheck size={18} style={{ color: 'var(--good)' }} /> : <Download size={18} className="muted" />}
            <div style={{ flex: 1 }}>
              <div style={{ fontWeight: 580 }}>{statusText[upd.status]}</div>
              {upd.at && <div className="muted" style={{ fontSize: 12 }}>Last checked {timeAgo(upd.at)}</div>}
            </div>
            {upd.status === 'available' && <Button variant="primary" icon={Download} onClick={download}>Download</Button>}
            {upd.status === 'downloaded' && <Button variant="primary" icon={RotateCcw} onClick={install}>Restart to update</Button>}
          </div>
          {upd.status === 'downloading' && (
            <div className="mt-16">
              <Meter value={upd.percent ?? 0} />
              <div className="muted mt-8" style={{ fontSize: 12 }}>{fmtBytes(upd.bytesPerSecond)}/s · {fmtBytes(upd.total)} total</div>
            </div>
          )}
          {info?.packaged && info.updatesConfigured === false && (
            <div className="mt-16"><Notice tone="info">This build has no update server set up, so install new versions by running the new installer.</Notice></div>
          )}
          {info && !info.packaged && (
            <div className="mt-16"><Notice tone="info">Automatic updates work in the installed app. In development, run <span className="mono">npm run dist</span> to build an installer.</Notice></div>
          )}
          <div className="mt-16">
            <SettingRow title="Check for updates automatically" desc="Checks at launch and every few hours.">
              <Toggle checked={prefs.autoCheckUpdates} onChange={(v) => updatePrefs({ autoCheckUpdates: v })} label="Auto check" />
            </SettingRow>
            <SettingRow title="Download updates in the background" desc="Updates install the next time you quit Zero+.">
              <Toggle checked={prefs.autoDownloadUpdates} onChange={(v) => updatePrefs({ autoDownloadUpdates: v })} label="Auto download" />
            </SettingRow>
            <SettingRow title="Update channel" desc="Beta gets new features first and may be less stable.">
              <Segmented value={prefs.updateChannel} onChange={(v) => updatePrefs({ updateChannel: v })} options={[{ value: 'stable', label: 'Stable' }, { value: 'beta', label: 'Beta' }]} />
            </SettingRow>
          </div>
        </Card>

        <Card title="Version info" icon={Cpu}>
          <KV items={[
            // oxlint-disable-next-line react/jsx-key -- KV rows are keyed inside <KV>
            ['Zero+', <span className="mono">{info?.version ?? '—'}</span>],
            // oxlint-disable-next-line react/jsx-key -- KV rows are keyed inside <KV>
            ['Electron', <span className="mono">{info?.electron ?? '—'}</span>],
            // oxlint-disable-next-line react/jsx-key -- KV rows are keyed inside <KV>
            ['Chromium', <span className="mono">{info?.chrome ?? '—'}</span>],
            // oxlint-disable-next-line react/jsx-key -- KV rows are keyed inside <KV>
            ['Node.js', <span className="mono">{info?.node ?? '—'}</span>],
            // oxlint-disable-next-line react/jsx-key -- KV rows are keyed inside <KV>
            ['V8', <span className="mono">{info?.v8 ?? '—'}</span>],
            // oxlint-disable-next-line react/jsx-key -- KV rows are keyed inside <KV>
            ['OS', <span className="mono">{info ? `${info.platform} ${info.osRelease} (${info.arch})` : '—'}</span>],
            ['Locale', info?.locale],
            // oxlint-disable-next-line react/jsx-key -- KV rows are keyed inside <KV>
            ['Licence', <button className="linklike" onClick={() => appApi.openExternal('https://www.gnu.org/licenses/gpl-3.0.html')}>GNU GPL v3.0 or later</button>],
            // oxlint-disable-next-line react/jsx-key -- KV rows are keyed inside <KV>
            ['Project', <button className="linklike" onClick={() => appApi.openExternal('https://github.com/JakeCoolnia/ZeroPlus')}>github.com/JakeCoolnia/ZeroPlus</button>],
          ]} />
          <p className="muted" style={{ fontSize: 12, margin: '12px 0 0', lineHeight: 1.5 }}>
            Zero+ is free software: you can redistribute and modify it under the terms of the GNU General Public License, version 3 or later. It comes with no warranty. Copyright © 2026 JakeCoolnia.
          </p>
        </Card>
      </div>

      <Card title="Appearance" icon={Palette} subtitle="How Zero+ looks on this PC" className="mt-16">
        <SettingRow title="Theme" desc={prefs.theme === 'system' ? 'Follows Windows: light or dark, switching automatically.' : prefs.theme === 'oled' ? 'Pure black backgrounds, great on OLED screens.' : prefs.theme === 'light' ? 'Bright backgrounds for well-lit rooms.' : 'The classic Zero+ look.'}>
          <Segmented<Prefs['theme']> value={prefs.theme} onChange={(v) => updatePrefs({ theme: v })}
            options={[{ value: 'dark', label: 'Dark' }, { value: 'light', label: 'Light' }, { value: 'oled', label: 'OLED black' }, { value: 'system', label: 'Match Windows' }]} />
        </SettingRow>
        <SettingRow title="Accent colour" desc="Used for buttons, highlights and charts. Zero+ adjusts it so text stays readable in every theme.">
          <div className="accent-pick">
            {ACCENT_PRESETS.map((a) => (
              <button key={a.id} type="button" className={prefs.accent === a.id ? 'active' : ''} style={{ background: a.color }} aria-label={a.label} title={a.label} onClick={() => updatePrefs({ accent: a.id })} />
            ))}
            <label className={cx('accent-custom', prefs.accent === 'custom' && 'active')} title="Pick your own colour">
              <input type="color" aria-label="Custom accent colour" value={isHex(prefs.accentCustom) ? prefs.accentCustom : '#3d9bff'}
                onChange={(e) => setCustom(e.target.value)} />
              <span style={prefs.accent === 'custom' && isHex(prefs.accentCustom) ? { background: prefs.accentCustom } : undefined}><Pipette size={13} /></span>
            </label>
          </div>
        </SettingRow>
      </Card>

      <div className="grid g-2">
        <Card title="Preferences" icon={Settings2}>
          <SettingRow title="Auto-refresh" desc="How often Zero+ pulls fresh data from eero.">
            <Select value={prefs.refreshInterval} onChange={(v) => updatePrefs({ refreshInterval: Number(v) })}
              options={[{ value: 0, label: 'Off' }, { value: 30, label: 'Every 30 seconds' }, { value: 60, label: 'Every minute' }, { value: 300, label: 'Every 5 minutes' }]} />
          </SettingRow>
          <SettingRow title="Confirm risky actions" desc="Ask before restarts, blocks, deletes and Wi‑Fi changes.">
            <Toggle checked={prefs.confirmDangerous} onChange={(v) => updatePrefs({ confirmDangerous: v })} label="Confirm" />
          </SettingRow>
          <SettingRow title="Graphics acceleration" desc="Turn off if Zero+ flickers, shows display glitches or crashes on this PC. Takes effect after a restart.">
            <Toggle checked={prefs.hardwareAcceleration} disabled={!isDesktop} label="Graphics acceleration" onChange={(v) => {
              updatePrefs({ hardwareAcceleration: v, gpuAutoDisabledAt: '' });
              toast(`Graphics acceleration ${v ? 'on' : 'off'} after a restart.`, 'info', { label: 'Restart now', run: () => { bridge?.app.relaunch(); } });
            }} />
          </SettingRow>
          {!prefs.hardwareAcceleration && prefs.gpuAutoDisabledAt && (
            <div className="gpu-auto-notice">
              <Notice tone="warn" title="Turned off automatically">
                Zero+’s graphics crashed {new Date(prefs.gpuAutoDisabledAt).toLocaleDateString()}, which usually points to a graphics driver problem, so acceleration was switched off. Updating your graphics driver may fix it; then you can turn this back on.
              </Notice>
            </div>
          )}
        </Card>

        <Card title="Account & data" icon={UserRound}>
          <SettingRow title={mode === 'demo' ? 'Demo account' : account?.name ?? 'eero account'} desc={mode === 'demo' ? 'You’re exploring sample data. Nothing is sent to eero.' : account?.email?.value ?? account?.phone?.value}>
            <Button icon={LogOut} onClick={signOut}>{mode === 'demo' ? 'Exit demo' : 'Sign out'}</Button>
          </SettingRow>
          <SettingRow title="App data folder" desc={info?.userData ?? 'Settings and your encrypted session live here.'}>
            <Button icon={FolderOpen} disabled={!isDesktop} onClick={() => bridge?.app.openDataFolder()}>Open</Button>
          </SettingRow>
          <SettingRow title="Keep history for" desc="How long Zero+ keeps its outage log and speed test results on this PC.">
            <Select value={prefs.historyDays} onChange={(v) => updatePrefs({ historyDays: Number(v) })}
              options={[{ value: 30, label: '30 days' }, { value: 90, label: '90 days' }, { value: 365, label: 'A year' }]} />
          </SettingRow>
          <SettingRow title="Clear data recorded on this PC" desc="Deletes the outage log, speed history, device timelines, notes and saved network data. Keeps your settings and sign-in.">
            <Button icon={Trash2} variant="danger" disabled={!isDesktop || mode === 'demo'} onClick={async () => {
              if (!(await guard({ title: 'Clear everything Zero+ recorded?', body: 'This deletes the outage log, speed test history, device timelines, your device notes and the saved copy of your network data on this PC. It can’t be undone. Export a backup first if you might need them.', confirmLabel: 'Clear data', danger: true }))) return;
              await bridge?.app.clearLocalData?.();
              clearSavedData(); resetNotes();
              toast('Data recorded on this PC cleared.', 'good');
            }}>Clear…</Button>
          </SettingRow>
          <SettingRow title="Restart Zero+" desc="Reloads the app completely.">
            <Button icon={RotateCcw} disabled={!isDesktop} onClick={() => bridge?.app.relaunch()}>Restart</Button>
          </SettingRow>
        </Card>
      </div>

      <Card title="Background & alerts" icon={Bell} subtitle="Zero+ checks your network every 2 minutes, even while its window is closed, and shows Windows notifications."
        actions={isDesktop && <>
          <Button size="sm" onClick={() => bridge?.app.testNotification()}>Send test alert</Button>
          <Button size="sm" variant="ghost" onClick={async () => { await bridge?.app.checkNow(); toast('Checked your network.', 'good'); }}>Check now</Button>
        </>}>
        {!isDesktop && <Notice tone="info">Alerts and the tray icon work in the desktop app.</Notice>}
        <div className="grid g-2" style={{ gap: '0 28px' }}>
          <div>
            <SettingRow title="Keep running in the tray" desc="Closing the window hides Zero+ to the system tray so alerts keep working. Quit from the tray icon.">
              <Toggle checked={prefs.keepInTray} onChange={(v) => updatePrefs({ keepInTray: v })} label="Keep in tray" />
            </SettingRow>
            <SettingRow title="Clicking the tray icon" desc="Quick view shows internet, eeros, devices, profile pausing and a speed test in a small pop-up. Right-click the icon for more.">
              <Select value={prefs.trayClick ?? 'quick'} onChange={(v) => updatePrefs({ trayClick: v as 'quick' | 'window' })}
                options={[{ value: 'quick', label: 'Opens quick view' }, { value: 'window', label: 'Opens Zero+' }]} />
            </SettingRow>
            <SettingRow title="Start when I sign in to Windows" desc="Opens hidden in the tray so alerts start right away.">
              <Toggle checked={prefs.startAtLogin} onChange={(v) => updatePrefs({ startAtLogin: v })} label="Start at login" />
            </SettingRow>
            <SettingRow title="Desktop alerts" desc="Master switch for the alerts on the right.">
              <Toggle checked={prefs.alertsEnabled} onChange={(v) => updatePrefs({ alertsEnabled: v })} label="Alerts" />
            </SettingRow>
            <SettingRow title="Quiet hours" desc="No network alerts between these times, for example overnight. The tray icon still shows problems.">
              <Toggle checked={prefs.quietHours} disabled={!prefs.alertsEnabled} onChange={(v) => updatePrefs({ quietHours: v })} label="Quiet hours" />
            </SettingRow>
            {prefs.quietHours && prefs.alertsEnabled && (
              <>
                <div className="quiet-times">
                  <label>From <Input type="time" value={prefs.quietStart} aria-label="Quiet hours start" onChange={(e) => e.target.value && updatePrefs({ quietStart: e.target.value })} /></label>
                  <label>to <Input type="time" value={prefs.quietEnd} aria-label="Quiet hours end" onChange={(e) => e.target.value && updatePrefs({ quietEnd: e.target.value })} /></label>
                </div>
                <SettingRow title="Still tell me if the internet goes down" desc="Lets the most important alert through during quiet hours.">
                  <Toggle checked={prefs.quietAllowInternet} onChange={(v) => updatePrefs({ quietAllowInternet: v })} label="Allow internet alerts" />
                </SettingRow>
              </>
            )}
          </div>
          <div>
            {([
              ['alertInternet', 'Internet down or back up'],
              ['alertEeroOffline', 'An eero goes offline or comes back'],
              ['alertNewDevice', 'A new device joins'],
              ['alertPresence', 'Watched devices arrive or leave'],
              ['alertDataCap', 'Data allowance 80% and 100% used'],
              ['alertEeroUpdate', 'An eeroOS update is ready to install'],
              ['weeklySummary', 'Weekly summary on Monday morning'],
            ] as const).map(([k, label]) => (
              <SettingRow key={k} title={label}>
                <Toggle checked={!!prefs[k]} disabled={!prefs.alertsEnabled} onChange={(v) => updatePrefs({ [k]: v } as any)} label={label} />
              </SettingRow>
            ))}
            <SettingRow title="A device passes its daily data limit"
              desc={(prefs.dataAlerts ?? []).length ? `Set on ${prefs.dataAlerts.length} device${prefs.dataAlerts.length === 1 ? '' : 's'}: ${prefs.dataAlerts.slice(0, 3).map((r) => `${r.name} (${r.gb} GB)`).join(', ')}${prefs.dataAlerts.length > 3 ? '…' : ''}. Change a limit in the device’s panel.` : 'Set a limit in a device’s panel on the Devices page (needs eero Plus).'}>
              <Toggle checked={prefs.alertDeviceData !== false} disabled={!prefs.alertsEnabled} onChange={(v) => updatePrefs({ alertDeviceData: v })} label="A device passes its daily data limit" />
            </SettingRow>
            <SettingRow title="Internet is slower than usual" desc={prefs.planDown > 0 ? `When a speed test gets less than this share of your ${prefs.planDown} Mbps plan.` : 'Enter your plan’s speeds on the Internet page to use this.'}>
              <div className="row" style={{ gap: 8 }}>
                <Select label="Alert below this share of your plan" value={prefs.slowSpeedPct ?? 50} disabled={!prefs.alertsEnabled || !prefs.alertSlowSpeed || !(prefs.planDown > 0)} onChange={(v) => updatePrefs({ slowSpeedPct: Number(v) })}
                  options={[25, 50, 70].map((n) => ({ value: n, label: `Under ${n}%` }))} />
                <Toggle checked={!!prefs.alertSlowSpeed} disabled={!prefs.alertsEnabled} onChange={(v) => updatePrefs({ alertSlowSpeed: v })} label="Internet is slower than usual" />
              </div>
            </SettingRow>
          </div>
        </div>
      </Card>

      {/* Developer notes: only in a development build, never in the installed app. */}
      {info && !info.packaged && <Card title="Publishing updates" icon={Rocket} subtitle="How to push a new version to every installed copy (shown in development builds only)">
        <ol style={{ margin: 0, paddingLeft: 20, color: 'var(--text-2)', lineHeight: 1.9 }}>
          <li>Set <span className="mono">build.publish.owner</span> and <span className="mono">repo</span> in <span className="mono">package.json</span> to your GitHub repository.</li>
          <li>Raise <span className="mono">version</span> in <span className="mono">package.json</span> (for example 1.0.0 → 1.1.0).</li>
          <li>Run the release command with a GitHub token that can create releases:</li>
        </ol>
        <div className="code mt-8">{'$env:GH_TOKEN = "<your token>"\nnpm run release'}</div>
        <p className="muted mt-8" style={{ fontSize: 12.5 }}>Installed copies find the new GitHub Release on their next check, download it, and install it when restarted.</p>
      </Card>}
    </div>
  );
}
