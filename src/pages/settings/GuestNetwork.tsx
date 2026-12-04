import { useEffect, useState } from 'react';
import { LockOpen, Share2, ShieldCheck, Sparkles, Users } from 'lucide-react';
import { useAction, useApp, useDevices, useGuard, useNetwork, useWpa3PerBand } from '../../state';
import { eero } from '../../lib/api';
import { deviceName, generatePassword } from '../../lib/format';
import { Badge, Button, Card, CopyButton, Field, Input, KV, PageHeader, PasswordInput, SettingRow, Skeleton, Toggle } from '../../components/ui';
import { DeviceIcon } from '../../components/DeviceIcon';
import { WifiQrButton } from '../../components/WifiQr';
import { GuestForSelect, GuestLeft, guestLeftLabel, guestTimed } from '../../components/PauseFor';
import { guestTimerKey, pauseTimers, usePauseTimers } from '../../lib/pauseTimers';

const SEC = (v?: string) => ({ wpa2: 'WPA2', wpa2_wpa3: 'WPA2 + WPA3', wpa3: 'WPA3' } as Record<string, string>)[String(v ?? '').toLowerCase()] ?? '—';

export default function GuestNetwork() {
  const { nid } = useApp();
  const { data: net } = useNetwork();
  const { data: devices } = useDevices();
  const { data: wpa3 } = useWpa3PerBand();
  const { run, busy } = useAction();
  const guard = useGuard();
  const g = net?.guest_network;
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  // oxlint-disable-next-line react-hooks/exhaustive-deps -- reset the form only when the saved values change, not on every refresh
  useEffect(() => { if (g) { setName(g.name ?? ''); setPassword(g.password ?? ''); } }, [g?.name, g?.password]);
  const guests = (devices ?? []).filter((d) => d.is_guest && d.connected);
  const open = g && !g.password;
  const timers = usePauseTimers();
  const timer = g?.enabled && nid ? timers.get(guestTimerKey(nid)) : undefined;

  if (!net) return <div className="page"><PageHeader title="Guest network" /><Card><Skeleton h={220} /></Card></div>;
  const nameErr = !name.trim() ? 'Give the guest network a name.' : name.trim() === net.name ? 'Must be different from your main network name.' : name.length > 32 ? 'At most 32 characters.' : null;
  const pwErr = password.length < 8 ? 'Use 8 to 63 characters.' : password.length > 63 ? 'Use 8 to 63 characters.' : null;
  const kickGuests = (what: string) => g?.enabled && guests.length
    ? guard({ title: `Change the guest ${what}?`, body: `${guests.length} guest${guests.length === 1 ? ' is' : 's are'} disconnected and must rejoin.`, confirmLabel: 'Change', danger: true })
    : Promise.resolve(true);

  return (
    <div className="page">
      <PageHeader title="Guest network" subtitle={g?.enabled ? `${g.name} is on${timer ? ` · ${guestLeftLabel(timer.until).replace(/^Off/, 'off')}` : ''}` : 'Off, so guests can’t join'} />

      <Card title="Guest access" icon={Users}>
        <SettingRow title="Guest network" desc="Guests get internet but can’t see or reach the devices on your main network.">
          <Toggle checked={!!g?.enabled} disabled={busy === 'enabled'} label="Guest network" onChange={async (v) => {
            if (!v && guests.length && !(await guard({ title: 'Turn off the guest network?', body: `${guests.length} guest${guests.length === 1 ? ' is' : 's are'} disconnected at once.`, confirmLabel: 'Turn off', danger: true }))) return;
            run('enabled', () => eero.setGuestEnabled(nid!, v), v ? 'Guest network is on.' : 'Guest network is off.');
          }} />
        </SettingRow>
        <SettingRow title="Guest Wi‑Fi timer" desc={timer
          ? 'Zero+ turns the guest network off when the time is up, even with its window closed.'
          : g?.enabled ? 'Have Zero+ turn the guest network off by itself later.' : 'Turn the guest network on for a while. Zero+ turns it off again by itself.'}>
          <div className="row" style={{ gap: 8 }}>
            {timer && <GuestLeft timer={timer} />}
            {timer
              ? <Button size="sm" variant="ghost" loading={busy === 'keep'} onClick={() => run('keep', () => pauseTimers.cancel(timer.key), 'The guest network stays on.')}>Keep it on</Button>
              : <GuestForSelect on={!!g?.enabled} disabled={busy === 'enabled' || busy === 'gtimer'} onPick={(c) => guestTimed(run, 'gtimer', nid!, g?.name ?? '', !!g?.enabled, c)} />}
          </div>
        </SettingRow>
      </Card>

      <Card title="Name & password" icon={Share2} subtitle={g?.enabled ? 'Changing these disconnects guests.' : 'Off, so saving disconnects no one.'}>
        <Field label="Guest network name" error={name !== g?.name ? nameErr : null}>
          <div className="row">
            <Input value={name} maxLength={32} onChange={(e) => setName(e.target.value)} />
            <Button variant="primary" disabled={name === g?.name || !!nameErr} loading={busy === 'name'}
              onClick={async () => { if (await kickGuests('name')) run('name', () => eero.setGuestName(nid!, !!g?.enabled, name.trim()), 'Guest name saved.'); }}>Save</Button>
          </div>
        </Field>
        <Field label="Guest password" error={password !== (g?.password ?? '') && password ? pwErr : null}>
          <div className="row">
            <div style={{ flex: 1 }}><PasswordInput value={password} onChange={setPassword} placeholder={open ? 'Open network (no password)' : ''} /></div>
            <Button icon={Sparkles} onClick={() => setPassword(generatePassword())}>Generate</Button>
            <Button variant="primary" disabled={password === (g?.password ?? '') || !!pwErr} loading={busy === 'pw'}
              onClick={async () => { if (await kickGuests('password')) run('pw', () => eero.setGuestPassword(nid!, password), 'Guest password saved.'); }}>Save</Button>
          </div>
        </Field>
        {!open && (
          <Button className="mt-8" variant="ghost" icon={LockOpen} loading={busy === 'open'} onClick={async () => {
            if (await guard({ title: 'Make the guest network open?', body: 'Anyone nearby could join without a password. Guests stay separated from your devices.', confirmLabel: 'Remove password', danger: true }))
              run('open', () => eero.setGuestPassword(nid!, null), 'Guest network is now open.');
          }}>Remove password (open network)</Button>
        )}
        {g?.enabled && (
          <div className="share-card mt-16">
            <div style={{ flex: 1 }}>
              <div className="muted" style={{ fontSize: 12 }}>Share with guests</div>
              <div className="big">{g.name}</div>
              <div className="mono muted">{g.password || 'No password'}</div>
            </div>
            <div className="row" style={{ flexWrap: 'wrap', justifyContent: 'flex-end' }}>
              <WifiQrButton ssid={g.name} password={g.password} size="sm" />
              <CopyButton text={`Wi‑Fi: ${g.name}\nPassword: ${g.password || '(none)'}`} label="Copy details" />
            </div>
          </div>
        )}
      </Card>

      <div className="grid g-2">
        <Card title="Security" icon={ShieldCheck} subtitle="The guest network uses the main network’s security per band.">
          <KV items={[
            ['2.4 GHz', open ? 'Open' : SEC(wpa3?.band_2_4_ghz)],
            ['5 GHz', open ? 'Open' : SEC(wpa3?.band_5_ghz)],
            ['6 GHz', open ? 'Open' : 'WPA3'],
          ]} />
        </Card>
        <Card title={`Guests online (${guests.length})`} icon={Users}>
          {guests.length === 0 ? <span className="muted">No guests are connected right now.</span> : (
            <div className="feed">
              {guests.map((d) => <div key={d.mac} className="feed-item"><DeviceIcon d={d} size={14} /><span>{deviceName(d)}</span><span className="when mono">{d.ip}</span></div>)}
            </div>
          )}
          {open && <div className="mt-8"><Badge tone="warn">Open network</Badge></div>}
        </Card>
      </div>
    </div>
  );
}
