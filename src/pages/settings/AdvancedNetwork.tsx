import { createContext, useContext, useState, type ReactNode } from 'react';
import { Battery, BookOpen, ChevronDown, Globe, Home, Info, KeyRound, Network, Pencil, Plug, Plus, Radio, Server, ShieldCheck, SlidersHorizontal, ThumbsUp, Trash2, TriangleAlert } from 'lucide-react';
import { useAcCompat, useAction, useApp, useFastTransition, useGuard, useNetwork, usePowerSchedules, useProfiles, useThread } from '../../state';
import { DAY_NAMES, eero, eeroMore } from '../../lib/api';
import { capable, isValidIp, routerMode, timeAgo, wanType } from '../../lib/format';
import { SETTING_INFO } from '../../lib/settingInfo';
import { Badge, BetaBadge, Button, Card, CopyButton, Field, Input, KV, Modal, Notice, PageHeader, PasswordInput, Segmented, SettingRow, Skeleton, Toggle, cx } from '../../components/ui';

const RESTART = <Badge tone="warn" title="eero restarts every eero to apply this (about 8 minutes offline).">Restarts eeros</Badge>;

/** 2403:5803:8f43:0:0:0:0:0/64 → 2403:5803:8f43::/64 */
function compactV6(s: string) {
  const [addr, len] = s.split('/');
  if (!addr || !addr.includes(':')) return s;
  const groups = addr.split(':').map((g) => g.replace(/^0+(?=.)/, ''));
  let best = [-1, 0], cur = [-1, 0];
  groups.forEach((g, i) => {
    if (g === '0') { cur = cur[0] < 0 ? [i, 1] : [cur[0], cur[1] + 1]; if (cur[1] > best[1]) best = cur; } else cur = [-1, 0];
  });
  const out = best[1] > 1 ? `${groups.slice(0, best[0]).join(':')}::${groups.slice(best[0] + best[1]).join(':')}` : groups.join(':');
  return len ? `${out}/${len}` : out;
}

/** "Explain all" on the page header opens every explanation at once. */
const ExplainAll = createContext(false);

/** A setting row with a "What does this do?" link that opens a plain-English explanation. */
function Setting({ id, title, badge, desc, extra, children }: { id: string; title: ReactNode; badge?: ReactNode; desc?: ReactNode; extra?: ReactNode; children?: ReactNode }) {
  const all = useContext(ExplainAll);
  const [open, setOpen] = useState(false);
  const info = SETTING_INFO[id];
  const shown = open || all;
  return (
    <SettingRow title={title} badge={badge} desc={<>
      {desc}
      {info && !all && (
        <button type="button" className="info-toggle" aria-expanded={shown} onClick={() => setOpen((o) => !o)}>
          <Info size={12} />{shown ? 'Hide explanation' : 'What does this do?'}<ChevronDown size={12} className={cx('info-chev', shown && 'open')} />
        </button>
      )}
      {info && shown && (
        <div className="info-panel">
          <p>{info.what}</p>
          {info.when && <p><b>When to change it:</b> {info.when}</p>}
          {info.watch && <p className="info-watch"><TriangleAlert size={12} /><span>{info.watch}</span></p>}
          {extra}
          {info.rec && <span className="info-rec"><ThumbsUp size={11} />Recommended: {info.rec}</span>}
        </div>
      )}
    </>}>{children}</SettingRow>
  );
}

export default function AdvancedNetwork() {
  const { nid } = useApp();
  const { data: net } = useNetwork();
  const { data: ft } = useFastTransition();
  const { data: ac } = useAcCompat();
  const { data: schedules } = usePowerSchedules();
  const { data: thread } = useThread();
  const { data: profiles } = useProfiles();
  const { run, busy } = useAction();
  const guard = useGuard();
  const [modal, setModal] = useState<null | 'wan' | 'dhcp' | 'dns' | 'schedule'>(null);
  const [showCreds, setShowCreds] = useState(false);
  const [explainAll, setExplainAll] = useState(false);
  const plus = net?.premium_status === 'active';
  const bridged = String(net?.connection?.mode ?? '').toLowerCase().startsWith('bridge');

  const restartGuard = (title: string) => guard({ title, body: 'eero restarts every eero to apply this. Your network is offline for about 8 minutes.', confirmLabel: 'Apply and restart', danger: true });
  const toggle = (key: string, label: string, restart = false) => async (v: boolean) => {
    if (restart && !(await restartGuard(`Turn ${label} ${v ? 'on' : 'off'}?`))) return;
    run(key, () => eero.updateSettings(nid!, { [key]: v }), `${label} ${v ? 'on' : 'off'}.`);
  };

  if (!net) return <div className="page"><PageHeader title="Advanced network" /><Card><Skeleton h={300} /></Card></div>;
  const dnsServers = net.dns?.mode === 'custom' ? (net.dns?.custom?.ips ?? []) : [];
  // eero refuses (403) power saving on hardware without it, so follow its capability flags.
  const canPower = capable(net, 'power_saving') !== false;
  const canPowerSchedule = canPower && capable(net, 'scheduled_power_saving') !== false;
  const hasZigbee = capable(net, 'smart_home_hub') === true || capable(net, 'zigbee') === true;
  const prefix = compactV6(String(net.ipv6_lease?.prefix ?? ''));
  const prefixLen = Number(prefix.split('/')[1]) || null;
  // Ad blocking can be on for the whole network or only for chosen profiles.
  const ab = net.premium_dns?.ad_block_settings ?? {};
  const abProfiles: string[] = (ab.profiles ?? []).map((u: string) => profiles?.find((p) => p.url === u)?.name ?? 'a profile');
  const adNetwork = net.premium_dns?.dns_policies?.ad_block === true || (!!ab.enabled && !abProfiles.length);
  const adProfilesOnly = !adNetwork && !!ab.enabled && abProfiles.length > 0;
  const changedFromRecommended = [
    !net.sqm && !bridged, net.band_steering === false, !net.dns?.caching, ac?.enabled === true, !!net.power_saving,
  ].filter(Boolean).length;

  return (
    <ExplainAll.Provider value={explainAll}>
    <div className="page">
      <PageHeader title="Advanced network" subtitle={bridged ? 'Your eeros are in bridge mode: another router hands out addresses.' : 'Your eeros are in router mode: they hand out addresses and handle NAT.'}
        actions={<Button icon={BookOpen} variant={explainAll ? 'primary' : 'secondary'} onClick={() => setExplainAll((x) => !x)}>{explainAll ? 'Hide explanations' : 'Explain every setting'}</Button>} />

      <div className="grid g-4">
        <div className="stat"><div className="stat-top"><span>Public IP</span></div><div className="stat-value mono" style={{ fontSize: 17 }}>{net.ip_settings?.public_ip ?? net.wan_ip ?? '—'}</div><div className="stat-sub">{wanType(net)}{net.vlan ? ` · VLAN ${net.vlan}` : ''}</div></div>
        <div className="stat"><div className="stat-top"><span>Addresses (DHCP)</span></div><div className="stat-value" style={{ fontSize: 20 }}>{bridged ? 'Bridged' : net.dhcp?.mode === 'custom' ? 'Custom' : 'Automatic'}</div><div className="stat-sub">{routerMode(net)}</div></div>
        <div className="stat"><div className="stat-top"><span>DNS</span></div><div className="stat-value mono ellipsis" style={{ fontSize: 15 }} title={dnsServers.join(', ')}>{dnsServers.length ? dnsServers.join(', ') : 'Provider (automatic)'}</div><div className="stat-sub">Caching {net.dns?.caching ? 'on' : 'off'}</div></div>
        <div className="stat"><div className="stat-top"><span>IPv6</span></div><div className="stat-value" style={{ fontSize: 20 }}>{net.ipv6_upstream ? 'On' : 'Off'}</div><div className="stat-sub mono">{net.ipv6_upstream && prefix ? prefix : ' '}</div></div>
      </div>

      {changedFromRecommended > 0 && (
        <div className="mt-16"><Notice tone="info">{changedFromRecommended} setting{changedFromRecommended === 1 ? ' is' : 's are'} different from what most homes use. Open “What does this do?” on a setting to see the recommendation.</Notice></div>
      )}

      <Card title="Internet" icon={Globe} subtitle={`${net.ip_settings?.public_ip ?? ''} on ${net.geo_ip?.isp ?? 'your provider'}`} className="mt-16">
        <Setting id="ipv6" title="IPv6" badge={RESTART} desc="Public IPv6 addresses for devices that support them."
          extra={prefix ? <p><b>Your network:</b> your provider gives you <span className="mono">{prefix}</span>{prefixLen && prefixLen <= 60 ? ', which is plenty for every eero network.' : '.'}</p> : null}>
          <Toggle checked={!!net.ipv6_upstream} disabled={busy === 'ipv6_upstream'} onChange={toggle('ipv6_upstream', 'IPv6', true)} label="IPv6" />
        </Setting>
        {net.ipv6_upstream && 'enable_ndproxy' in net && (
          <Setting id="ndproxy" title="IPv6 neighbour proxy (ND proxy)" desc="Shares a single /64 IPv6 network from your provider with devices behind eero. Change it in the eero app."
            extra={prefixLen ? <p><b>Your network:</b> eero reports a /{prefixLen} prefix. {prefixLen <= 60 ? 'That’s plenty, so you shouldn’t need this.' : 'If your devices already get IPv6 addresses (check a device’s details), you don’t need this.'}</p> : null}>
            <Badge tone={net.enable_ndproxy ? 'good' : 'neutral'}>{net.enable_ndproxy ? 'On' : 'Off'}</Badge>
          </Setting>
        )}
        <Setting id="wan" title="Provider (WAN) settings" badge={RESTART} desc={`${wanType(net)}${net.vlan ? ` · VLAN ${net.vlan}` : ''}. Only change these if your provider asks you to.`}>
          <Button size="sm" icon={Pencil} onClick={() => setModal('wan')}>Edit…</Button>
        </Setting>
        {'backup_internet_enabled' in net && (
          <Setting id="backup" title="Internet backup" desc="Switches to a backup connection when your main internet goes down. Set it up and change it in the eero app.">
            <Badge tone={net.backup_internet_enabled ? 'good' : 'neutral'}>{net.backup_internet_enabled ? 'On' : 'Off'}</Badge>
          </Setting>
        )}
      </Card>

      <Card title="Network services" icon={Server} subtitle="Addresses, DNS, ports and traffic">
        <Setting id="mode" title="Router or bridge mode" badge={RESTART} desc="Router mode is right for most homes.">
          <select className="input select" aria-label="Router or bridge mode" value={bridged ? 'bridged' : 'nat'} onChange={async (e) => {
            const v = e.target.value;
            if (await restartGuard(v === 'bridged' ? 'Switch to bridge mode?' : 'Switch to router mode?'))
              run('conn', () => eero.setConnectionMode(nid!, v as any), 'Connection mode changed. Your eeros are restarting.');
          }}><option value="nat">Router (NAT)</option><option value="bridged">Bridge</option></select>
        </Setting>
        {!bridged && (
          <>
            <Setting id="dhcp" title="DHCP address range" badge={RESTART} desc={net.dhcp?.mode === 'custom' ? `Custom: ${net.dhcp.custom?.subnet_ip}/${net.dhcp.custom?.subnet_mask}, pool ${net.dhcp.custom?.start_ip} – ${net.dhcp.custom?.end_ip}` : 'eero picks the address range automatically.'}>
              <Badge>{net.dhcp?.mode === 'custom' ? 'Custom' : 'Automatic'}</Badge>
              <Button size="sm" icon={Pencil} onClick={() => setModal('dhcp')}>Edit…</Button>
            </Setting>
            <Setting id="nat" title="NAT port mode" badge={RESTART} desc={net.nat_port_randomization ? 'Randomized: outgoing ports are unpredictable.' : 'Direct: devices keep the ports they choose.'}>
              <select className="input select" aria-label="NAT port mode" value={net.nat_port_randomization ? 'random' : 'direct'} onChange={async (e) => {
                const v = e.target.value;
                if (await restartGuard('Change NAT port mode?')) run('nat', () => eero.updateSettings(nid!, { nat_port_randomization: v === 'random' }), 'NAT port mode changed.');
              }}><option value="direct">Direct</option><option value="random">Randomized</option></select>
            </Setting>
          </>
        )}
        <Setting id="dns" title="DNS servers" badge={RESTART} desc={dnsServers.length ? `Custom: ${dnsServers.join(', ')}${(net.ipv6?.name_servers?.custom ?? []).length ? ` · IPv6 ${net.ipv6.name_servers.custom.join(', ')}` : ''}` : 'Your provider’s DNS servers.'}>
          <Badge>{dnsServers.length ? 'Custom' : 'Automatic'}</Badge>
          <Button size="sm" icon={Pencil} onClick={() => setModal('dns')}>Edit…</Button>
        </Setting>
        <Setting id="caching" title="Local DNS caching" badge={RESTART} desc="eeros remember lookups for faster browsing.">
          <Toggle checked={!!net.dns?.caching} disabled={busy === 'caching'} label="DNS caching" onChange={async (v) => {
            if (await restartGuard(`Turn DNS caching ${v ? 'on' : 'off'}?`))
              run('caching', () => eero.setDns(nid!, { mode: net.dns?.mode === 'custom' ? 'custom' : 'automatic', caching: v, servers: dnsServers, ipv6Servers: net.ipv6?.name_servers?.custom ?? [] }), `DNS caching ${v ? 'on' : 'off'}.`);
          }} />
        </Setting>
        <Setting id="upnp" title="UPnP" desc="Lets consoles and apps open ports on their own.">
          <Toggle checked={!!net.upnp} disabled={busy === 'upnp'} onChange={toggle('upnp', 'UPnP')} label="UPnP" />
        </Setting>
        <Setting id="sqm" title="Optimize for conferencing & gaming (SQM)" desc={net.sqm_managed_by_organization?.managed ? 'Managed by your provider.' : 'Keeps calls and games smooth while others download.'}>
          <Toggle checked={!!net.sqm} disabled={bridged || net.sqm_managed_by_organization?.managed || busy === 'sqm'} onChange={toggle('sqm', 'Smart queue')} label="SQM" />
        </Setting>
        <Setting id="ddns" title="Dynamic DNS" badge={<BetaBadge />} desc={net.ddns?.enabled && net.ddns?.subdomain ? <>Your hostname: <span className="mono">{net.ddns.subdomain}</span></> : 'Keeps a hostname pointed at your public IP.'}>
          {net.ddns?.enabled && net.ddns?.subdomain && <CopyButton text={net.ddns.subdomain} />}
          <Toggle checked={!!net.ddns?.enabled} disabled={busy === 'ddns'} label="Dynamic DNS" onChange={(v) => run('ddns', () => eero.setDdns(nid!, v), `Dynamic DNS ${v ? 'on' : 'off'}.`)} />
        </Setting>
        <Setting id="zts" title="eero Simple Setup" desc="New eeros join on their own when plugged in by Ethernet.">
          <Toggle checked={String(net.auto_setup_mode).toUpperCase() === 'ZTS'} disabled={busy === 'zts'} label="Simple Setup"
            onChange={(v) => run('zts', () => eero.setSimpleSetup(nid!, v), `Simple Setup ${v ? 'on' : 'off'}.`)} />
        </Setting>
      </Card>

      <Card title="Wireless" icon={Radio} subtitle="Steering, roaming and power saving">
        <Setting id="steering" title="Client steering" desc="Moves devices to the best eero and band.">
          <Toggle checked={net.band_steering !== false} disabled={busy === 'band_steering'} onChange={toggle('band_steering', 'Client steering')} label="Client steering" />
        </Setting>
        {ft && (
          <Setting id="ft" title="Fast roaming (802.11r)" desc="Faster hand-over between eeros as you move around.">
            <Toggle checked={!!ft.fast_transition} disabled={busy === 'ft'} label="Fast roaming" onChange={async (v) => {
              if (v && !(await guard({ title: 'Turn on fast roaming?', body: 'A few older devices may not connect with 802.11r on.', confirmLabel: 'Turn on' }))) return;
              run('ft', () => eero.setFastTransition(nid!, v), `Fast roaming ${v ? 'on' : 'off'}.`);
            }} />
          </Setting>
        )}
        {net.mlo_mode != null && capable(net, 'mlo_mode') !== false && (
          <Setting id="mlo" title="Multi-link operation (Wi‑Fi 7)" badge={RESTART} desc="Wi‑Fi 7 devices use several bands at once.">
            <select className="input select" aria-label="Multi-link operation" value={String(net.mlo_mode)} onChange={async (e) => {
              const v = e.target.value;
              if (await restartGuard('Change multi-link operation?')) run('mlo', () => eero.setMlo(nid!, v), 'Multi-link operation updated.');
            }}>
              <option value="disabled">Off</option><option value="multi_link">On</option>
              {!['disabled', 'multi_link'].includes(String(net.mlo_mode)) && <option value={String(net.mlo_mode)}>{String(net.mlo_mode)}</option>}
            </select>
          </Setting>
        )}
        {ac && (
          <Setting id="legacy" title="Legacy compatibility mode" desc="Helps very old Wi‑Fi devices connect.">
            <Toggle checked={!!ac.enabled} disabled={busy === 'ac'} label="Legacy mode" onChange={(v) => run('ac', () => eero.setLegacyMode(nid!, v), `Legacy mode ${v ? 'on' : 'off'}.`)} />
          </Setting>
        )}
        <Setting id="power" title={<span className="row"><Battery size={14} className="muted" />Eco power saving</span>}
          desc={canPower ? 'Lowers power use when the network is quiet.' : 'Not supported on your eero hardware.'}>
          <Toggle checked={!!net.power_saving} disabled={!canPower || busy === 'ps'} label="Power saving" onChange={(v) => run('ps', () => eero.setPowerSaving(nid!, { enable: v }), `Power saving ${v ? 'on' : 'off'}.`)} />
        </Setting>
        <Setting id="powersched" title="Power saving schedule" desc={canPowerSchedule ? 'Saves power only at the times you choose.' : 'Not supported on your eero hardware.'}>
          <Toggle checked={!!net.power_saving_schedule_enabled} disabled={!canPowerSchedule || busy === 'pss'} label="Power saving schedule"
            onChange={(v) => run('pss', () => eero.setPowerSaving(nid!, { power_saving_schedule_enabled: v }), `Power saving schedule ${v ? 'on' : 'off'}.`)} />
          {canPowerSchedule && <Button size="sm" icon={Plus} onClick={() => setModal('schedule')}>Add</Button>}
        </Setting>
        {(schedules ?? []).map((s: any, i: number) => (
          <div key={s.url ?? s.id ?? i} className="feed-item">
            <span className="feed-ico stat-icon"><Battery size={14} /></span>
            <div style={{ flex: 1 }}><b>{s.name ?? 'Power saving'}</b><div className="muted" style={{ fontSize: 12 }}>{(s.days ?? []).map((d: string) => String(d).slice(0, 3)).join(', ')} · {String(s.start_time ?? '').slice(0, 5)} – {String(s.end_time ?? '').slice(0, 5)}{s.enabled === false ? ' · off' : ''}</div></div>
            <Button size="sm" variant="ghost" icon={Trash2} loading={busy === `psd:${i}`} onClick={() => run(`psd:${i}`, () => eero.deletePowerSchedule(nid!, s), 'Schedule removed.')} />
          </div>
        ))}
      </Card>

      <Card title={<span className="row">Security filters {plus ? <Badge tone="accent">eero Plus</Badge> : <Badge>Needs eero Plus</Badge>}</span>} icon={ShieldCheck} subtitle="Filtering for every device on the network">
        <Setting id="malware" title="Block threats" desc="Blocks malware, phishing and scam sites.">
          <Toggle checked={!!net.premium_dns?.dns_policies?.block_malware} disabled={!plus || busy === 'malware'} label="Block threats" onChange={(v) => run('malware', () => eero.setMalware(nid!, v), `Threat blocking ${v ? 'on' : 'off'}.`)} />
        </Setting>
        <Setting id="adblock" title="Ad blocking for the whole network"
          desc={adNetwork ? 'On for every device.' : adProfilesOnly ? <>Off for the network, but on for <b>{abProfiles.join(', ')}</b>.</> : 'Blocks ads and trackers on every device.'}>
          <Toggle checked={adNetwork} disabled={!plus || busy === 'adblock'} label="Ad blocking" onChange={async (v) => {
            if (adProfilesOnly && !(await guard({ title: `Turn ad blocking ${v ? 'on' : 'off'} for everyone?`, body: `Ad blocking is currently on only for ${abProfiles.join(', ')}. eero may replace that with the network-wide setting.`, confirmLabel: v ? 'Turn on for everyone' : 'Turn off' }))) return;
            run('adblock', () => eero.setAdblock(nid!, v), `Ad blocking ${v ? 'on' : 'off'}.`);
          }} />
        </Setting>
      </Card>

      {thread && (
        <Card title="Thread" icon={Network} subtitle="Border router for Matter and smart home accessories">
          <Setting id="thread" title="Thread border router" desc="Thread accessories reach your network through your eeros.">
            <Toggle checked={!!thread.enabled} disabled={busy === 'thread'} label="Thread" onChange={async (v) => {
              if (!v && !(await guard({ title: 'Turn off Thread?', body: 'Thread accessories that rely on your eeros will stop responding.', confirmLabel: 'Turn off', danger: true }))) return;
              run('thread', () => eero.setThread(nid!, v, typeof thread.enable_credential_syncing === 'boolean' ? thread.enable_credential_syncing : undefined), `Thread ${v ? 'on' : 'off'}.`);
            }} />
          </Setting>
          <Setting id="threadsync" title="Share credentials with phones" desc="Lets Apple Home and Google Home add devices to this Thread network.">
            <Toggle checked={!!thread.enable_credential_syncing} disabled={busy === 'tsync'} label="Credential sharing"
              onChange={(v) => run('tsync', () => eero.setThreadCredentialSync(nid!, v, typeof thread.enabled === 'boolean' ? thread.enabled : undefined), `Credential sharing ${v ? 'on' : 'off'}.`)} />
          </Setting>
          <KV items={[
            // oxlint-disable-next-line react/jsx-key -- KV rows are keyed inside <KV>
            ['Network name', <span className="mono">{thread.name ?? '—'}</span>],
            ['Channel', thread.channel ?? '—'],
            // oxlint-disable-next-line react/jsx-key -- KV rows are keyed inside <KV>
            ['PAN ID', <span className="mono">{thread.pan_id ?? '—'}</span>],
            // oxlint-disable-next-line react/jsx-key -- KV rows are keyed inside <KV>
            ['Extended PAN ID', <span className="mono">{thread.xpan_id ?? '—'}</span>],
            // oxlint-disable-next-line react/jsx-key -- KV rows are keyed inside <KV>
            ['Border agent', <span className="mono">{thread.border_agent?.ip ? `${thread.border_agent.ip}:${thread.border_agent.port ?? ''}` : '—'}</span>],
          ]} />
          <div className="row mt-16" style={{ flexWrap: 'wrap' }}>
            <Button size="sm" icon={KeyRound} onClick={async () => {
              if (await guard({ title: 'Show Thread credentials?', body: 'These secrets let anyone add devices to your Thread network. Only reveal them to add an accessory by hand.', confirmLabel: 'Show' })) setShowCreds(true);
            }}>Show credentials…</Button>
            <Button variant="danger" size="sm" loading={busy === 'treset'} onClick={async () => {
              if (await guard({ title: 'Regenerate Thread credentials?', body: 'This makes a new Thread network key. Every Thread accessory must be paired again. This can’t be undone.', confirmLabel: 'Regenerate', danger: true }))
                run('treset', () => eero.resetThread(nid!), 'New Thread credentials created.');
            }}>Regenerate credentials…</Button>
          </div>
        </Card>
      )}

      <Card title="Integrations" icon={Plug} subtitle="Amazon, Alexa and smart home">
        <Setting id="builtin" title="eero Built-in" desc={bridged ? 'Not available in bridge mode.' : `Echo devices extend your mesh.${(net.proxied_nodes?.devices ?? []).length ? ` ${net.proxied_nodes.devices.length} connected.` : ''}`}>
          <Toggle checked={!!net.proxied_nodes?.enabled} disabled={bridged || !net.proxied_nodes || busy === 'builtin'} label="eero Built-in"
            onChange={(v) => run('builtin', () => eero.setBuiltIn(nid!, v), `eero Built-in ${v ? 'on' : 'off'}.`)} />
        </Setting>
        <Setting id="amazon" title="Amazon account" desc={net.amazon_account_linked ? 'Linked: Alexa, eero Built-in and Frustration-Free Setup are available.' : 'Not linked. Link it in the eero app.'}>
          <Badge tone={net.amazon_account_linked ? 'good' : 'neutral'}>{net.amazon_account_linked ? 'Linked' : 'Not linked'}</Badge>
          {net.amazon_account_linked && (
            <Button size="sm" variant="danger" loading={busy === 'unlink'} onClick={async () => {
              if (await guard({ title: 'Unlink Amazon?', body: 'Alexa, eero Built-in and Frustration-Free Setup stop working on this network. Linking again needs Amazon sign-in in the eero app.', confirmLabel: 'Unlink', danger: true }))
                run('unlink', () => eeroMore.unlinkAmazon(nid!), 'Amazon unlinked.');
            }}>Unlink</Button>
          )}
        </Setting>
        <Setting id="zigbee" title="Smart Home Hub (Zigbee)" desc={hasZigbee ? 'Find Zigbee devices that are in pairing mode.' : 'Needs an eero with a Zigbee radio.'}>
          <Button size="sm" disabled={!hasZigbee} loading={busy === 'zigbee'} onClick={() => run('zigbee', () => eeroMore.startZigbeeDiscovery(nid!), 'Looking for Zigbee devices…')}>Discover devices</Button>
        </Setting>
        <Setting id="homekit" title="Apple HomeKit" desc="HomeKit router security for accessories.">
          <Badge>{net.homekit ? (net.homekit.enabled ? 'On' : 'Off') : 'Not available'}</Badge>
        </Setting>
      </Card>

      <div className="grid g-2 mt-16">
        <Card title="Home network" icon={Home}>
          <KV items={[
            ['Router mode', routerMode(net)],
            // oxlint-disable-next-line react/jsx-key -- KV rows are keyed inside <KV>
            ['Gateway eero', <span className="mono">{net.gateway_ip ?? '—'}</span>],
            ['eeros', `${net.online_eeros_count ?? '—'} online${net.offline_eeros_count ? ` · ${net.offline_eeros_count} offline` : ''}${net.pending_eeros_count ? ` · ${net.pending_eeros_count} pending` : ''}`],
            ['Last restart', net.last_reboot ? timeAgo(net.last_reboot) : '—'],
            ['DNS in use', dnsServers.length ? <span className="mono">{dnsServers.join(', ')}</span> : 'Automatic (from provider)'],
            ['Filtering service', net.premium_dns?.dns_provider ? String(net.premium_dns.dns_provider) : '—'],
          ]} />
        </Card>
        <Card title="Internet (WAN)" icon={SlidersHorizontal}>
          <KV items={[
            ['Connection type', wanType(net)],
            // oxlint-disable-next-line react/jsx-key -- KV rows are keyed inside <KV>
            ['Public IP', <span className="mono">{net.ip_settings?.public_ip ?? net.wan_ip}</span>],
            // oxlint-disable-next-line react/jsx-key -- KV rows are keyed inside <KV>
            ['Provider gateway', <span className="mono">{net.lease?.static?.router ?? net.lease?.dhcp?.router ?? '—'}</span>],
            // oxlint-disable-next-line react/jsx-key -- KV rows are keyed inside <KV>
            ['Subnet mask', <span className="mono">{net.lease?.static?.mask ?? net.lease?.dhcp?.mask ?? '—'}</span>],
            ['IPv6 prefix', prefix ? <span className="mono">{prefix}</span> : '—'],
            ['VLAN', net.vlan ?? 'Off'],
          ]} />
        </Card>
      </div>

      <Modal open={showCreds} title="Thread credentials" onClose={() => setShowCreds(false)} width={600} footer={<Button variant="primary" onClick={() => setShowCreds(false)}>Done</Button>}>
        <Notice tone="warn">Keep these private. Anyone with them can add devices to your Thread network.</Notice>
        <div className="mt-16">
          <KV items={[
            ['Network key', thread?.master_key ? <span className="row" style={{ justifyContent: 'flex-end' }}><span className="mono" style={{ overflowWrap: 'anywhere' }}>{thread.master_key}</span><CopyButton text={thread.master_key} /></span> : '—'],
            ['PSKc', thread?.commissioning_credential ? <span className="row" style={{ justifyContent: 'flex-end' }}><span className="mono" style={{ overflowWrap: 'anywhere' }}>{thread.commissioning_credential}</span><CopyButton text={thread.commissioning_credential} /></span> : '—'],
            ['Active dataset', thread?.active_operational_dataset ? <span className="row" style={{ justifyContent: 'flex-end' }}><span className="mono" style={{ overflowWrap: 'anywhere', fontSize: 11 }}>{String(thread.active_operational_dataset).slice(0, 48)}…</span><CopyButton text={thread.active_operational_dataset} /></span> : '—'],
          ]} />
        </div>
      </Modal>

      {modal === 'wan' && <WanModal net={net} onClose={() => setModal(null)} />}
      {modal === 'dhcp' && <DhcpModal net={net} onClose={() => setModal(null)} />}
      {modal === 'dns' && <DnsModal net={net} onClose={() => setModal(null)} />}
      {modal === 'schedule' && <PowerScheduleModal onClose={() => setModal(null)} />}
    </div>
    </ExplainAll.Provider>
  );
}

function useRestartSave(onClose: () => void) {
  const { run, busy } = useAction();
  const guard = useGuard();
  const save = async (title: string, fn: () => Promise<unknown>, done: string) => {
    if (!(await guard({ title, body: 'eero restarts every eero to apply this. Your network is offline for about 8 minutes.', confirmLabel: 'Apply and restart', danger: true }))) return;
    if (await run('modal', fn, done)) onClose();
  };
  return { save, busy: busy === 'modal' };
}

function WanModal({ net, onClose }: { net: any; onClose(): void }) {
  const { nid } = useApp();
  const { save, busy } = useRestartSave(onClose);
  const cur = net.pppoe_enabled ? 'pppoe' : String(net.lease?.mode).toLowerCase() === 'static' ? 'static' : 'dhcp';
  const [mode, setMode] = useState<'dhcp' | 'static' | 'pppoe'>(cur as any);
  const [ip, setIp] = useState(net.lease?.static?.ip ?? '');
  const [mask, setMask] = useState(net.lease?.static?.mask ?? '');
  const [router, setRouter] = useState(net.lease?.static?.router ?? '');
  const [user, setUser] = useState(net.pppoe_username ?? '');
  const [pass, setPass] = useState('');
  const [vlan, setVlan] = useState(net.vlan ? String(net.vlan) : '');
  const vlanOk = !vlan || (/^\d+$/.test(vlan) && +vlan >= 1 && +vlan <= 4094);
  const ok = vlanOk && (mode === 'dhcp' || (mode === 'static' && [ip, mask, router].every(isValidIp)) || (mode === 'pppoe' && user && pass));
  return (
    <Modal open title="ISP settings" onClose={onClose} width={560} footer={<>
      <Button variant="ghost" onClick={onClose}>Cancel</Button>
      <Button variant="primary" disabled={!ok} loading={busy} onClick={() => save('Change ISP settings?', () => eero.setWan(nid!, {
        mode, vlan: vlan ? +vlan : null,
        ...(mode === 'static' ? { static: { ip: ip.trim(), mask: mask.trim(), router: router.trim() } } : {}),
        ...(mode === 'pppoe' ? { pppoe: { username: user.trim(), password: pass } } : {}),
      }), 'ISP settings saved. Your eeros are restarting.')}>Save</Button>
    </>}>
      <Notice tone="warn">Only change these if your ISP gave you different settings. Wrong values take your whole network offline until fixed in the eero app.</Notice>
      <div className="field mt-16"><span className="field-label">Connection type</span>
        <Segmented<'dhcp' | 'static' | 'pppoe'> value={mode} onChange={setMode} options={[{ value: 'dhcp', label: 'Automatic (DHCP)' }, { value: 'static', label: 'Static IP' }, { value: 'pppoe', label: 'PPPoE' }]} />
      </div>
      {mode === 'static' && (
        <div className="grid g-3 mt-16" style={{ gap: 10 }}>
          <Field label="IP address"><Input className="mono" value={ip} onChange={(e) => setIp(e.target.value)} /></Field>
          <Field label="Subnet mask"><Input className="mono" value={mask} onChange={(e) => setMask(e.target.value)} /></Field>
          <Field label="Router"><Input className="mono" value={router} onChange={(e) => setRouter(e.target.value)} /></Field>
        </div>
      )}
      {mode === 'pppoe' && (
        <div className="grid g-2 mt-16" style={{ gap: 10 }}>
          <Field label="User name"><Input value={user} onChange={(e) => setUser(e.target.value)} /></Field>
          <Field label="Password"><PasswordInput value={pass} onChange={setPass} /></Field>
        </div>
      )}
      <div className="mt-16"><Field label="ISP VLAN tag" hint="Leave blank unless your ISP needs one (1–4094)." error={vlanOk ? null : 'Use a number from 1 to 4094.'}>
        <Input className="mono" value={vlan} placeholder="Off" onChange={(e) => setVlan(e.target.value)} />
      </Field></div>
    </Modal>
  );
}

function DhcpModal({ net, onClose }: { net: any; onClose(): void }) {
  const { nid } = useApp();
  const { save, busy } = useRestartSave(onClose);
  const c = net.dhcp?.custom ?? {};
  const [mode, setMode] = useState<'automatic' | 'custom'>(net.dhcp?.mode === 'custom' ? 'custom' : 'automatic');
  const [subnet, setSubnet] = useState(c.subnet_ip ?? '192.168.0.0');
  const [mask, setMask] = useState(c.subnet_mask ?? '255.255.255.0');
  const [start, setStart] = useState(c.start_ip ?? '192.168.0.20');
  const [end, setEnd] = useState(c.end_ip ?? '192.168.0.254');
  const ok = mode === 'automatic' || [subnet, mask, start, end].every(isValidIp);
  return (
    <Modal open title="DHCP" onClose={onClose} width={560} footer={<>
      <Button variant="ghost" onClick={onClose}>Cancel</Button>
      <Button variant="primary" disabled={!ok} loading={busy} onClick={() => save('Change DHCP?', () => eero.setDhcp(nid!, mode === 'automatic' ? { mode } : { mode, subnet_ip: subnet.trim(), subnet_mask: mask.trim(), start_ip: start.trim(), end_ip: end.trim() }), 'DHCP saved. Your eeros are restarting.')}>Save</Button>
    </>}>
      <Segmented<'automatic' | 'custom'> value={mode} onChange={setMode} options={[{ value: 'automatic', label: 'Automatic' }, { value: 'custom', label: 'Custom range' }]} />
      {mode === 'custom' && (
        <>
          <div className="grid g-2 mt-16" style={{ gap: 10 }}>
            <Field label="Subnet"><Input className="mono" value={subnet} onChange={(e) => setSubnet(e.target.value)} /></Field>
            <Field label="Subnet mask"><Input className="mono" value={mask} onChange={(e) => setMask(e.target.value)} /></Field>
            <Field label="Pool start"><Input className="mono" value={start} onChange={(e) => setStart(e.target.value)} /></Field>
            <Field label="Pool end"><Input className="mono" value={end} onChange={(e) => setEnd(e.target.value)} /></Field>
          </div>
          <div className="mt-16"><Notice tone="warn">Every device gets a new address. Reservations and port forwards outside the new range stop working.</Notice></div>
        </>
      )}
    </Modal>
  );
}

function DnsModal({ net, onClose }: { net: any; onClose(): void }) {
  const { nid } = useApp();
  const { save, busy } = useRestartSave(onClose);
  const [mode, setMode] = useState<'automatic' | 'custom'>(net.dns?.mode === 'custom' ? 'custom' : 'automatic');
  const [v4, setV4] = useState<string[]>([net.dns?.custom?.ips?.[0] ?? '', net.dns?.custom?.ips?.[1] ?? '']);
  const [v6, setV6] = useState<string[]>([net.ipv6?.name_servers?.custom?.[0] ?? '', net.ipv6?.name_servers?.custom?.[1] ?? '']);
  const v6ok = (s: string) => !s || /^[0-9a-f:]+$/i.test(s.trim());
  const ok = mode === 'automatic' || (isValidIp(v4[0]) && (!v4[1] || isValidIp(v4[1])) && v6.every(v6ok));
  const preset = (a: string, b: string, c: string, d: string) => { setMode('custom'); setV4([a, b]); setV6([c, d]); };
  return (
    <Modal open title="DNS servers" onClose={onClose} width={560} footer={<>
      <Button variant="ghost" onClick={onClose}>Cancel</Button>
      <Button variant="primary" disabled={!ok} loading={busy} onClick={() => save('Change DNS servers?', () => eero.setDns(nid!, {
        mode, caching: net.dns?.caching ?? null, servers: mode === 'custom' ? v4.filter(Boolean).map((s) => s.trim()) : [], ipv6Servers: mode === 'custom' ? v6.filter(Boolean).map((s) => s.trim()) : [],
      }), 'DNS saved. Your eeros are restarting.')}>Save</Button>
    </>}>
      <Segmented<'automatic' | 'custom'> value={mode} onChange={setMode} options={[{ value: 'automatic', label: 'ISP (automatic)' }, { value: 'custom', label: 'Custom' }]} />
      {mode === 'custom' && (
        <>
          <div className="row mt-16" style={{ flexWrap: 'wrap' }}>
            <span className="muted" style={{ fontSize: 12.5 }}>Presets:</span>
            <Button size="sm" onClick={() => preset('1.1.1.1', '1.0.0.1', '2606:4700:4700::1111', '2606:4700:4700::1001')}>Cloudflare</Button>
            <Button size="sm" onClick={() => preset('8.8.8.8', '8.8.4.4', '2001:4860:4860::8888', '2001:4860:4860::8844')}>Google</Button>
            <Button size="sm" onClick={() => preset('9.9.9.9', '149.112.112.112', '2620:fe::fe', '2620:fe::9')}>Quad9</Button>
          </div>
          <div className="grid g-2 mt-16" style={{ gap: 10 }}>
            <Field label="Primary IPv4" error={v4[0] && !isValidIp(v4[0]) ? 'Not a valid IPv4 address' : null}><Input className="mono" value={v4[0]} onChange={(e) => setV4([e.target.value, v4[1]])} /></Field>
            <Field label="Secondary IPv4" error={v4[1] && !isValidIp(v4[1]) ? 'Not a valid IPv4 address' : null}><Input className="mono" value={v4[1]} onChange={(e) => setV4([v4[0], e.target.value])} /></Field>
            <Field label="Primary IPv6 (optional)"><Input className="mono" value={v6[0]} onChange={(e) => setV6([e.target.value, v6[1]])} /></Field>
            <Field label="Secondary IPv6 (optional)"><Input className="mono" value={v6[1]} onChange={(e) => setV6([v6[0], e.target.value])} /></Field>
          </div>
        </>
      )}
    </Modal>
  );
}

export function ScheduleFields({ value, onChange }: { value: { name: string; days: string[]; start: string; end: string }; onChange(v: any): void }) {
  const toggleDay = (d: string) => onChange({ ...value, days: value.days.includes(d) ? value.days.filter((x) => x !== d) : [...value.days, d] });
  return (
    <>
      <Field label="Name"><Input value={value.name} onChange={(e) => onChange({ ...value, name: e.target.value })} /></Field>
      <div className="field mt-16"><span className="field-label">Days</span>
        <div className="row" style={{ flexWrap: 'wrap' }}>
          {DAY_NAMES.map((d) => <Button key={d} size="sm" variant={value.days.includes(d) ? 'primary' : 'secondary'} onClick={() => toggleDay(d)}>{d.slice(0, 3)}</Button>)}
        </div>
      </div>
      <div className="grid g-2 mt-16" style={{ gap: 10 }}>
        <Field label="Start"><Input type="time" value={value.start} onChange={(e) => onChange({ ...value, start: e.target.value })} /></Field>
        <Field label="End" hint="An end before the start runs past midnight."><Input type="time" value={value.end} onChange={(e) => onChange({ ...value, end: e.target.value })} /></Field>
      </div>
    </>
  );
}

function PowerScheduleModal({ onClose }: { onClose(): void }) {
  const { nid } = useApp();
  const { run, busy } = useAction();
  const [v, setV] = useState({ name: 'Overnight', days: [...DAY_NAMES], start: '23:00', end: '06:00' });
  return (
    <Modal open title="Add power saving schedule" onClose={onClose} footer={<>
      <Button variant="ghost" onClick={onClose}>Cancel</Button>
      <Button variant="primary" disabled={!v.name.trim() || !v.days.length} loading={busy === 'add'}
        onClick={async () => { if (await run('add', () => eero.addPowerSchedule(nid!, { ...v, name: v.name.trim() }), 'Schedule added.')) onClose(); }}>Add schedule</Button>
    </>}>
      <ScheduleFields value={v} onChange={setV} />
    </Modal>
  );
}
