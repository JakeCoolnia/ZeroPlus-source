import { useEffect, useState } from 'react';
import { Clock, KeyRound, Radio, Share2, ShieldCheck, Sparkles, Tag, Wifi } from 'lucide-react';
import { useAction, useApp, useDevices, useEeros, useGuard, useNetwork, useWpa3PerBand } from '../../state';
import { appApi, eero } from '../../lib/api';
import { band, generatePassword, passwordStrength } from '../../lib/format';
import { Badge, Button, Card, Field, Input, KV, Notice, PageHeader, PasswordInput, Select, SettingRow, Skeleton, Toggle } from '../../components/ui';
import { WifiQrButton } from '../../components/WifiQr';

const BANDS = ['2.4', '5', '6'] as const;
const BAND_INFO: Record<string, { title: string; desc: string }> = {
  '2.4': { title: '2.4 GHz', desc: 'Longest range, older devices' },
  '5': { title: '5 GHz', desc: 'Speed for most devices' },
  '6': { title: '6 GHz', desc: 'Fastest, newest devices' },
};
const SECURITY_OPTIONS = [
  { value: 'wpa2', label: 'Standard (WPA2)' },
  { value: 'wpa2_wpa3', label: 'Hybrid (WPA2 + WPA3)' },
  { value: 'wpa3', label: 'Enhanced (WPA3)' },
];
const securityLabel = (v?: string | null) => SECURITY_OPTIONS.find((o) => o.value === String(v ?? '').toLowerCase())?.label ?? (v ? String(v).toUpperCase() : '—');
const bandOfKey = (k: string) => (/2_?4/i.test(k) ? '2.4' : /6/i.test(k) ? '6' : /5/i.test(k) ? '5' : null);

export default function WifiNetwork() {
  const { nid } = useApp();
  const { data: net } = useNetwork();
  const { data: eeros } = useEeros();
  const { data: devices } = useDevices();
  const { data: wpa3 } = useWpa3PerBand();
  const { run, busy } = useAction();
  const guard = useGuard();

  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [nickname, setNickname] = useState('');
  const [sec24, setSec24] = useState('');
  const [sec5, setSec5] = useState('');
  // oxlint-disable-next-line react-hooks/exhaustive-deps -- reset the form only when the saved values change, not on every refresh
  useEffect(() => { if (net) { setName(net.name ?? ''); setPassword(net.password ?? ''); setNickname(net.nickname_label ?? ''); } }, [net?.name, net?.password, net?.nickname_label]);
  // oxlint-disable-next-line react-hooks/exhaustive-deps -- reset the form only when the saved values change, not on every refresh
  useEffect(() => { if (wpa3) { setSec24(wpa3.band_2_4_ghz ?? ''); setSec5(wpa3.band_5_ghz ?? ''); } }, [wpa3?.band_2_4_ghz, wpa3?.band_5_ghz]);

  // Bands: radios per eero (channel/width) and devices per band.
  const radios = (eeros ?? []).flatMap((e) =>
    Object.entries(e.radio_channel_stats ?? {}).map(([k, s]: [string, any]) => ({ band: bandOfKey(k), channel: s?.channel, width: s?.channel_width, util: s?.channel_utilization, eero: e.location })),
  );
  const wireless = (devices ?? []).filter((d) => d.connected && d.wireless !== false);
  const bandCards = BANDS.map((b) => {
    const r = radios.filter((x) => x.band === b);
    const clients = wireless.filter((d) => band(d) === `${b} GHz`).length;
    const uniq = (xs: any[]) => [...new Set(xs.filter((x) => typeof x === 'number' && x > 0))].sort((x, y) => x - y);
    return { band: b, present: r.length > 0, clients, widths: uniq(r.map((x) => x.width)), channels: uniq(r.map((x) => x.channel)) };
  }).filter((b) => b.present);
  const secOf = (b: string) => (b === '2.4' ? wpa3?.band_2_4_ghz : b === '5' ? wpa3?.band_5_ghz : wpa3?.band_6_ghz ?? 'wpa3') ?? (net?.wpa3 ? 'wpa2_wpa3' : 'wpa2');
  const wpa2Only = wireless.filter((d) => String(d.auth ?? '').toLowerCase() === 'wpa2' && ['2.4', '5'].some((b) => band(d) === `${b} GHz` && secOf(b) === 'wpa2_wpa3'));

  const strength = passwordStrength(password);
  const nameErr = !name.trim() ? 'Give your network a name.' : name.length > 32 ? 'At most 32 characters.' : null;
  const pwErr = password.length < 8 ? 'Wi‑Fi passwords need at least 8 characters.' : password.length > 63 ? 'At most 63 characters.' : null;
  const hide5g = net?.temporary_flags?.hide_5g;
  const hide5gOn = !!(typeof hide5g === 'object' && hide5g ? hide5g.value && (!hide5g.expires_on || Date.parse(hide5g.expires_on) > Date.now()) : hide5g);

  const disrupt = (what: string) => guard({
    title: `Change the Wi‑Fi ${what}?`,
    body: `All ${wireless.length} wireless devices disconnect and must rejoin with the new ${what}. Wired devices and the guest network stay up.`,
    confirmLabel: `Change ${what}`, danger: true,
  });

  if (!net) return <div className="page"><PageHeader title="Wi‑Fi network" /><Card><Skeleton h={260} /></Card></div>;

  return (
    <div className="page">
      <PageHeader title="Wi‑Fi network" subtitle={`${net.name} · ${wireless.length} wireless devices`}
        actions={<>
          <WifiQrButton ssid={net.name} password={net.password} label="Show QR code" />
          <Button icon={Share2} onClick={async () => { await appApi.copy(`Wi‑Fi: ${net.name}\nPassword: ${net.password ?? ''}`); }}>Copy Wi‑Fi details</Button>
        </>} />

      <Card title="Wi‑Fi bands" icon={Radio} subtitle="eero picks channels and widths automatically. Every band shares one network name.">
        {!eeros ? <Skeleton h={120} /> : (
          <div className="grid g-3" style={{ gap: 12 }}>
            {bandCards.map((b) => (
              <div key={b.band} className="eero-metric" style={{ padding: 14 }}>
                <div className="row-between">
                  <b style={{ margin: 0 }}>{BAND_INFO[b.band].title}</b>
                  <Badge tone={hide5gOn && b.band !== '2.4' ? 'warn' : 'good'}>{hide5gOn && b.band !== '2.4' ? 'Hidden' : 'On'}</Badge>
                </div>
                <span>{BAND_INFO[b.band].desc}</span>
                <div className="stat-value" style={{ fontSize: 24, marginTop: 8 }}>{b.clients}<small>devices</small></div>
                <KV items={[
                  ['Width', b.widths.length ? b.widths.map((w) => `${w} MHz`).join(', ') : '—'],
                  ['Channels', b.channels.join(', ') || '—'],
                  ['Share', wireless.length ? `${Math.round((b.clients / wireless.length) * 100)}% of devices` : '—'],
                  ['Security', securityLabel(secOf(b.band))],
                ]} />
              </div>
            ))}
          </div>
        )}
      </Card>

      <Card title="Network name" icon={Wifi}>
        <Field label="Network name (SSID)" error={name !== net.name ? nameErr : null} hint="Shared by every band.">
          <div className="row">
            <Input value={name} maxLength={32} onChange={(e) => setName(e.target.value)} />
            <Button variant="primary" disabled={name === net.name || !!nameErr} loading={busy === 'name'}
              onClick={async () => { if (await disrupt('name')) run('name', () => eero.setWifiName(nid!, name.trim()), 'Wi‑Fi name changed.'); }}>Save</Button>
          </div>
        </Field>
      </Card>

      <Card title="Password" icon={KeyRound}>
        <Field label="Wi‑Fi password" error={password !== (net.password ?? '') ? pwErr : null}>
          <div className="row">
            <div style={{ flex: 1 }}><PasswordInput value={password} onChange={setPassword} /></div>
            <Button icon={Sparkles} onClick={() => setPassword(generatePassword())}>Generate</Button>
            <Button variant="primary" disabled={password === (net.password ?? '') || !!pwErr} loading={busy === 'pw'}
              onClick={async () => { if (await disrupt('password')) run('pw', () => eero.setWifiPassword(nid!, password), 'Wi‑Fi password changed.'); }}>Save</Button>
          </div>
          <div className={`pw-meter l${strength.level}`}><i /><i /><i /><i /></div>
          <span className="field-hint">{strength.label}.</span>
        </Field>
      </Card>

      <Card title="Security per band" icon={ShieldCheck} subtitle="6 GHz always uses WPA3. Changing security restarts your eeros.">
        {!wpa3 ? <Notice tone="info">This network doesn’t report per-band security (older eeroOS). WPA3 is {net.wpa3 ? 'on' : 'off'}.</Notice> : (
          <>
            <SettingRow title="2.4 GHz security" desc="Smart home gadgets often need WPA2 here.">
              <Select value={sec24} onChange={setSec24} options={SECURITY_OPTIONS} />
            </SettingRow>
            <SettingRow title="5 GHz security" desc={wpa2Only.length ? `${wpa2Only.map((d) => d.nickname || d.hostname).join(', ')} joined with WPA2 only, so they need WPA2 or Hybrid.` : 'Hybrid lets WPA2-only devices keep working.'}>
              <Select value={sec5} onChange={setSec5} options={SECURITY_OPTIONS} />
            </SettingRow>
            <SettingRow title="6 GHz security" desc="Always WPA3, set by eero."><Badge tone="good">Enhanced (WPA3)</Badge></SettingRow>
            {(sec24 !== wpa3.band_2_4_ghz || sec5 !== wpa3.band_5_ghz) && (
              <div className="row mt-16" style={{ justifyContent: 'flex-end' }}>
                <Button variant="ghost" onClick={() => { setSec24(wpa3.band_2_4_ghz); setSec5(wpa3.band_5_ghz); }}>Discard</Button>
                <Button variant="primary" loading={busy === 'sec'} onClick={async () => {
                  const moveToWpa3 = (sec24 === 'wpa3' && wpa3.band_2_4_ghz !== 'wpa3') || (sec5 === 'wpa3' && wpa3.band_5_ghz !== 'wpa3');
                  const ok = await guard({
                    title: 'Change Wi‑Fi security?', danger: true, confirmLabel: 'Change and restart',
                    body: <>eero restarts to apply this, so every device drops for a few minutes.{moveToWpa3 && ' Devices that only support WPA2 won’t be able to connect on WPA3-only bands.'}</>,
                  });
                  if (!ok) return;
                  const patch: any = {};
                  if (sec24 !== wpa3.band_2_4_ghz) patch.band_2_4_ghz = sec24;
                  if (sec5 !== wpa3.band_5_ghz) patch.band_5_ghz = sec5;
                  run('sec', () => eero.setWifiSecurity(nid!, patch), 'Security updated. Your eeros are restarting.');
                }}>Save security</Button>
              </div>
            )}
          </>
        )}
      </Card>

      <Card title="Radios" icon={Radio}>
        <SettingRow title="2.4 GHz only" desc="Hides 5 and 6 GHz for a while so a stubborn smart home gadget can find your Wi‑Fi during setup. It turns back on by itself.">
          <Toggle checked={hide5gOn} disabled={busy === 'hide5g'} label="2.4 GHz only"
            onChange={(v) => run('hide5g', () => eero.setHide5g(nid!, v), v ? '5 and 6 GHz hidden for now.' : 'All bands back on.')} />
        </SettingRow>
        {hide5gOn && typeof hide5g === 'object' && hide5g?.expires_on && <p className="muted" style={{ fontSize: 12.5 }}>Turns back on at {new Date(hide5g.expires_on).toLocaleTimeString()}.</p>}
        <SettingRow title="Client steering" desc="Nudges devices to the best eero and band automatically.">
          <Toggle checked={net.band_steering !== false} disabled={busy === 'steer'} label="Client steering"
            onChange={(v) => run('steer', () => eero.updateSettings(nid!, { band_steering: v }), `Client steering ${v ? 'on' : 'off'}.`)} />
        </SettingRow>
      </Card>

      <Card title="Network details" icon={Tag}>
        <Field label="Network nickname" hint="A name for this network in Zero+ and the eero app. Your Wi‑Fi name doesn’t change.">
          <div className="row">
            <Input value={nickname} placeholder="e.g. Home" onChange={(e) => setNickname(e.target.value)} />
            <Button variant="primary" disabled={nickname === (net.nickname_label ?? '')} loading={busy === 'nick'}
              onClick={() => run('nick', () => eero.setNickname(nid!, nickname.trim()), 'Nickname saved.')}>Save</Button>
          </div>
        </Field>
        <div className="mt-16">
          <SettingRow title={<span className="row"><Clock size={14} className="muted" />Time zone</span>} desc="Profile schedules, power saving and updates follow this time zone. Change it in the eero app.">
            <span className="mono">{net.timezone?.value ?? '—'}</span>
          </SettingRow>
        </div>
      </Card>
    </div>
  );
}
