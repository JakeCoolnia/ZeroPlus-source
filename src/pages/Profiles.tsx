import { useEffect, useRef, useState } from 'react';
import { Ban, CalendarClock, Check, Moon, Pencil, Plus, ShieldCheck, Trash2, Users } from 'lucide-react';
import ProfileBlockList, { domainsOf } from './ProfileBlockList';
import { useAction, useApp, useDefaultProfile, useDevices, useGuard, useNetwork, useProfiles } from '../state';
import { ScheduleFields } from './settings/AdvancedNetwork';
import { eero } from '../lib/api';
import { profileTarget, usePauseTimers, profileTimerKey } from '../lib/pauseTimers';
import { PauseForSelect, PauseLeft, timedPause } from '../components/PauseFor';
import { deviceName } from '../lib/format';
import { Badge, BetaBadge, Button, Card, Empty, ErrorState, Field, Input, Modal, PageHeader, SettingRow, Skeleton, Toggle, cx } from '../components/ui';
import { deviceIcon } from '../components/DeviceIcon';

const HUES = ['#6d8bff', '#34d399', '#f472b6', '#fbbf24', '#a78bfa', '#38bdf8', '#fb7185'];
const FILTERS: [string, string, string][] = [
  ['block_pornographic_content', 'Adult content', 'Blocks sites with explicit material'],
  ['block_violent_content', 'Violence', 'Blocks graphic and violent content'],
  ['block_illegal_content', 'Illegal & criminal', 'Blocks piracy, drugs and other illegal content'],
  ['block_social_content', 'Social media', 'Blocks social networks'],
  ['block_gaming_content', 'Gaming', 'Blocks gaming sites and services'],
  ['block_messaging_content', 'Chat & messaging', 'Blocks messaging apps and sites'],
  ['block_streaming_content', 'Streaming', 'Blocks video and music streaming'],
  ['safe_search_enabled', 'SafeSearch', 'Forces safe results on major search engines'],
  ['youtube_restricted', 'YouTube Restricted Mode', 'Hides mature videos on YouTube'],
];

// ---------- Bedtime presets ----------
const WEEK = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
interface Preset { id: string; title: string; detail: string; v: { name: string; days: string[]; start: string; end: string } }
export const BEDTIME_PRESETS: Preset[] = [
  { id: 'school', title: 'School nights', detail: 'Sun–Thu, 9 pm – 7 am', v: { name: 'Bedtime', days: WEEK.slice(0, 5), start: '21:00', end: '07:00' } },
  { id: 'weekend', title: 'Weekend nights', detail: 'Fri–Sat, 11 pm – 8 am', v: { name: 'Weekend bedtime', days: WEEK.slice(5), start: '23:00', end: '08:00' } },
  { id: 'every', title: 'Every night', detail: 'Every day, 10 pm – 6 am', v: { name: 'Bedtime', days: WEEK, start: '22:00', end: '06:00' } },
];
const hhmm = (v: unknown) => String(v ?? '').slice(0, 5);
const dayKey = (days: unknown) => (Array.isArray(days) ? days.map((d) => String(d).slice(0, 3).toLowerCase()).sort().join(',') : '');
/** An existing schedule with the preset's days and times. */
const presetSchedule = (profile: any, p: Preset) => (profile?.schedule ?? []).find((s: any) =>
  hhmm(s.start ?? s.start_time) === p.v.start && hhmm(s.end ?? s.end_time) === p.v.end && dayKey(s.days) === dayKey(p.v.days));

type Run = ReturnType<typeof useAction>['run'];
/**
 * Add a bedtime preset to a profile in one click. Undo removes it again: the schedule eero sent
 * back, or else the matching one in the profile as last loaded.
 */
function addBedtime(run: Run, busyKey: string, profile: any, p: Preset, latest: () => any) {
  let created: any = null;
  return run(busyKey, async () => { const r: any = await eero.addProfileSchedule(profile, p.v); created = r?.data ?? r; },
    `${profile.name}: ${p.title.toLowerCase()} bedtime added (${p.detail}).`,
    async () => {
      const s = created?.url || created?.id ? created : presetSchedule(latest() ?? profile, p);
      if (!s) throw new Error('Couldn’t find that schedule to remove. Remove it under Schedules.');
      await eero.deleteProfileSchedule(profile, s);
    });
}

export default function Profiles() {
  const { nid } = useApp();
  const { data: profiles, error, refetch } = useProfiles();
  // The newest profile list, for Undo after a bedtime preset (the list reloads after the change).
  const profilesRef = useRef(profiles);
  useEffect(() => { profilesRef.current = profiles; }, [profiles]);
  const { data: devices } = useDevices();
  const { data: net } = useNetwork();
  const { run, busy } = useAction();
  const timers = usePauseTimers();
  const guard = useGuard();
  const [editing, setEditing] = useState<any | 'new' | null>(null);
  const [filtersFor, setFiltersFor] = useState<any>(null);
  const [schedulesFor, setSchedulesFor] = useState<any>(null);
  const [blockFor, setBlockFor] = useState<any>(null);
  const { data: unassigned } = useDefaultProfile();
  const unassignedDevices = (devices ?? []).filter((d) => !d.profile);
  const plus = net?.premium_status === 'active';

  const members = (p: any) => {
    const urls = new Set((p.devices ?? []).map((x: any) => x.url));
    return (devices ?? []).filter((d) => urls.has(d.url) || d.profile?.url === p.url);
  };

  return (
    <div className="page">
      <PageHeader title="Profiles" subtitle="Group devices by person or room, then pause or filter them together"
        actions={<Button variant="primary" icon={Plus} onClick={() => setEditing('new')}>New profile</Button>} />

      {error && !profiles ? <Card><ErrorState error={error} onRetry={refetch} /></Card> : !profiles ? (
        <div className="grid g-3">{[0, 1, 2].map((i) => <Card key={i}><Skeleton h={140} /></Card>)}</div>
      ) : profiles.length === 0 ? (
        <Card><Empty icon={Users} title="No profiles yet" action={<Button variant="primary" icon={Plus} onClick={() => setEditing('new')}>Create a profile</Button>}>
          Profiles let you pause internet for a whole group of devices at once, such as at bedtime or dinner.
        </Empty></Card>
      ) : (
        <div className="grid g-3">
          {profiles.map((p, i) => {
            const m = members(p);
            const hue = HUES[i % HUES.length];
            return (
              <section key={p.url} className="card profile-card">
                <div className="profile-head">
                  <div className="profile-av" style={{ background: `color-mix(in srgb, ${hue} 18%, transparent)`, color: hue }}>{p.name?.[0]?.toUpperCase()}</div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <h3>{p.name}</h3>
                    <p>{m.length} device{m.length === 1 ? '' : 's'}{p.paused && ' · Internet paused'} <PauseLeft timer={p.paused ? timers.get(profileTimerKey(p)) : undefined} /></p>
                  </div>
                  <Button size="sm" variant="ghost" icon={Trash2} loading={busy === `del:${p.url}`} title="Delete profile" aria-label={`Delete ${p.name}`} onClick={async () => {
                    if (await guard({ title: `Delete “${p.name}”?`, body: 'Devices in this profile stay on your network. Only the grouping is removed.', confirmLabel: 'Delete profile', danger: true }))
                      run(`del:${p.url}`, () => eero.deleteProfile(nid!, p), 'Profile deleted.');
                  }} />
                  <Toggle checked={!p.paused} label={`${p.name} internet`} disabled={busy === `pause:${p.url}`}
                    onChange={(on) => run(`pause:${p.url}`, () => eero.updateProfile(nid!, p, { paused: !on }), on ? `${p.name} resumed.` : `${p.name} paused.`, () => eero.updateProfile(nid!, p, { paused: on }))} />
                </div>
                {!p.paused && (
                  <div className="profile-pause">
                    <PauseForSelect label={`Pause ${p.name} for a while`} disabled={busy === `pause:${p.url}`}
                      onPick={(c) => timedPause(run, `pause:${p.url}`, profileTarget(nid!, p), c, () => eero.updateProfile(nid!, p, { paused: true }), () => eero.updateProfile(nid!, p, { paused: false }))} />
                  </div>
                )}
                <div className="chips">
                  {m.slice(0, 6).map((d) => {
                    const Icon = deviceIcon(d);
                    return <span key={d.mac} className="chip"><Icon size={13} />{deviceName(d)}</span>;
                  })}
                  {m.length > 6 && <span className="chip">+{m.length - 6} more</span>}
                  {m.length === 0 && <span className="muted" style={{ fontSize: 12.5 }}>No devices yet</span>}
                </div>
                {(p.schedule ?? []).length > 0 ? (
                  <div className="muted" style={{ fontSize: 12.5 }}>
                    <CalendarClock size={12} style={{ verticalAlign: -2 }} /> {(p.schedule as any[]).map((s) => `${s.name ?? 'Pause'} ${String(s.start ?? s.start_time ?? '').slice(0, 5)}–${String(s.end ?? s.end_time ?? '').slice(0, 5)}`).join(' · ')}
                  </div>
                ) : (
                  <button type="button" className="linklike bedtime-quick" disabled={busy === `bed:${p.url}`}
                    title="Adds a scheduled pause on school nights. Undo or change it under Schedules."
                    onClick={() => addBedtime(run, `bed:${p.url}`, p, BEDTIME_PRESETS[0], () => profilesRef.current?.find((x) => x.url === p.url))}>
                    <Moon size={12} aria-hidden /> Add a school-night bedtime (Sun–Thu, 9 pm – 7 am)
                  </button>
                )}
                <div className="profile-actions">
                  <Button size="sm" icon={Pencil} onClick={() => setEditing(p)}>Edit</Button>
                  <Button size="sm" icon={CalendarClock} onClick={() => setSchedulesFor(p)}>
                    Schedules{(p.schedule ?? []).length ? <span className="btn-count">{p.schedule.length}</span> : null}
                  </Button>
                  <Button size="sm" icon={ShieldCheck} onClick={() => setFiltersFor(p)}>Filters</Button>
                  <Button size="sm" icon={Ban} onClick={() => setBlockFor(p)}
                    title={`${domainsOf(p, 'blocked').length} blocked · ${domainsOf(p, 'allowed').length} allowed${plus ? '' : ' (needs eero Plus)'}`}>
                    Domains{domainsOf(p, 'blocked').length + domainsOf(p, 'allowed').length ? <span className="btn-count">{domainsOf(p, 'blocked').length + domainsOf(p, 'allowed').length}</span> : null}
                  </Button>
                </div>
              </section>
            );
          })}
        </div>
      )}

      {unassigned && (
        <Card title="Unassigned" icon={Users} subtitle={`${unassignedDevices.length} devices aren’t in a profile, including TVs and smart home gear.`}
          actions={<>
            <Button size="sm" icon={CalendarClock} onClick={() => setSchedulesFor(unassigned)}>Schedules</Button>
            <Toggle checked={!unassigned.paused} label="Unassigned internet" disabled={busy === 'unassigned'} onChange={async (on) => {
              if (!on && !(await guard({ title: 'Pause every unassigned device?', body: `${unassignedDevices.length} devices lose internet until you resume them, including TVs and smart home gear.`, confirmLabel: 'Pause all', danger: true }))) return;
              run('unassigned', () => eero.updateProfile(nid!, unassigned, { paused: !on }), on ? 'Unassigned devices resumed.' : 'Unassigned devices paused.', () => eero.updateProfile(nid!, unassigned, { paused: on }));
            }} />
          </>}>
          <div className="chips">
            {unassignedDevices.slice(0, 12).map((d) => { const Icon = deviceIcon(d); return <span key={d.mac} className="chip"><Icon size={13} />{deviceName(d)}</span>; })}
            {unassignedDevices.length > 12 && <span className="chip">+{unassignedDevices.length - 12} more</span>}
          </div>
        </Card>
      )}

      {blockFor && <ProfileBlockList profile={(profiles ?? []).find((x) => x.url === blockFor.url) ?? blockFor} profiles={profiles ?? []} onClose={() => setBlockFor(null)} />}

      {schedulesFor && <SchedulesModal profile={(profiles ?? []).find((x) => x.url === schedulesFor.url) ?? (unassigned?.url === schedulesFor.url ? unassigned : schedulesFor)} onClose={() => setSchedulesFor(null)} />}

      {editing && <ProfileEditor profile={editing === 'new' ? null : editing} devices={devices ?? []} members={editing === 'new' ? [] : members(editing)} onClose={() => setEditing(null)} />}

      <Modal open={!!filtersFor} title={<span className="row">Content filters · {filtersFor?.name}<BetaBadge /></span>} onClose={() => setFiltersFor(null)} width={560}
        footer={<Button variant="primary" onClick={() => setFiltersFor(null)}>Done</Button>}>
        {!plus && <div className="notice notice-info" style={{ marginBottom: 14 }}>Content filters need an eero Plus subscription. Without one, eero will reject these changes.</div>}
        {filtersFor && FILTERS.map(([key, title, desc]) => {
          const p = profiles?.find((x) => x.url === filtersFor.url) ?? filtersFor;
          const val = !!(p.filters?.[key] ?? p.unified_content_filters?.dns_policies?.[key]);
          return (
            <SettingRow key={key} title={title} desc={desc}>
              <Toggle checked={val} disabled={busy === key} label={title} onChange={(v) => run(key, () => eero.setProfileFilter(nid!, p, key, v))} />
            </SettingRow>
          );
        })}
      </Modal>
    </div>
  );
}

function SchedulesModal({ profile, onClose }: { profile: any; onClose(): void }) {
  const { run, busy } = useAction();
  const [adding, setAdding] = useState(false);
  const [v, setV] = useState({ name: 'Bedtime', days: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday'], start: '21:00', end: '07:00' });
  const schedules: any[] = profile.schedule ?? [];
  const latest = useRef(profile);
  useEffect(() => { latest.current = profile; }, [profile]);
  const presets = !adding && (
    <div className="bedtime-presets">
      <div className="field-label"><Moon size={13} aria-hidden /> Bedtime presets <span className="muted">· one click, Undo on the message</span></div>
      <div className="bedtime-preset-list">
        {BEDTIME_PRESETS.map((p) => {
          const have = !!presetSchedule(profile, p);
          return (
            <button key={p.id} type="button" className={cx('bedtime-preset', have && 'added')} disabled={have || busy === `preset:${p.id}`}
              onClick={() => addBedtime(run, `preset:${p.id}`, profile, p, () => latest.current)}>
              {have ? <Check size={14} aria-hidden /> : <Moon size={14} aria-hidden />}
              <span><b>{p.title}</b><small>{have ? 'Already added' : p.detail}</small></span>
            </button>
          );
        })}
      </div>
    </div>
  );
  return (
    <Modal open title={`Scheduled pauses · ${profile.name}`} onClose={onClose} width={560}
      footer={adding ? <>
        <Button variant="ghost" onClick={() => setAdding(false)}>Back</Button>
        <Button variant="primary" disabled={!v.name.trim() || !v.days.length} loading={busy === 'add'}
          onClick={async () => { if (await run('add', () => eero.addProfileSchedule(profile, { ...v, name: v.name.trim() }), 'Schedule added.')) setAdding(false); }}>Add schedule</Button>
      </> : <Button variant="primary" icon={Plus} onClick={() => setAdding(true)}>Add a scheduled pause</Button>}>
      {presets}
      {adding ? <ScheduleFields value={v} onChange={setV} /> : schedules.length === 0 ? (
        <Empty icon={CalendarClock} title="No scheduled pauses">Pause this profile’s internet automatically, like at bedtime or dinner. Times use the network’s time zone.</Empty>
      ) : (
        <div className="feed">
          {schedules.map((s, i) => (
            <div key={s.url ?? s.id ?? i} className="feed-item">
              <span className="feed-ico stat-icon"><CalendarClock size={14} /></span>
              <div style={{ flex: 1 }}>
                <b>{s.name ?? 'Scheduled pause'}</b>
                <div className="muted" style={{ fontSize: 12 }}>{(s.days ?? []).map((d: string) => String(d).slice(0, 3)).join(', ')} · {String(s.start ?? s.start_time ?? '').slice(0, 5)} – {String(s.end ?? s.end_time ?? '').slice(0, 5)}{s.enabled === false ? ' · off' : ''}</div>
              </div>
              <Button size="sm" variant="ghost" icon={Trash2} loading={busy === `del:${i}`} onClick={() => run(`del:${i}`, () => eero.deleteProfileSchedule(profile, s), 'Schedule removed.')} />
            </div>
          ))}
        </div>
      )}
    </Modal>
  );
}

function ProfileEditor({ profile, devices, members, onClose }: { profile: any; devices: any[]; members: any[]; onClose(): void }) {
  const { nid } = useApp();
  const { run, busy } = useAction();
  const [name, setName] = useState(profile?.name ?? '');
  const [picked, setPicked] = useState<Set<string>>(new Set(members.map((d) => d.url)));
  const toggle = (url: string) => setPicked((s) => { const n = new Set(s); if (n.has(url)) n.delete(url); else n.add(url); return n; });
  const sorted = [...devices].sort((a, b) => deviceName(a).localeCompare(deviceName(b)));

  const save = async () => {
    // Like Mesh UI: rename and membership are separate PUTs, sent only when they changed.
    const ok = profile
      ? await run('save', async () => {
          if (name.trim() !== profile.name) await eero.updateProfile(nid!, profile, { name: name.trim() });
          const before = new Set(members.map((d) => d.url));
          const same = before.size === picked.size && [...picked].every((u) => before.has(u));
          if (!same) await eero.updateProfile(nid!, profile, { devices: [...picked].map((url) => ({ url })) });
        }, 'Profile saved.')
      : await run('save', () => eero.createProfile(nid!, name.trim(), [...picked]), 'Profile created.');
    if (ok) onClose();
  };

  return (
    <Modal open title={profile ? `Edit ${profile.name}` : 'New profile'} onClose={onClose} width={560}
      footer={<>
        <Button variant="ghost" onClick={onClose}>Cancel</Button>
        <Button variant="primary" loading={busy === 'save'} disabled={!name.trim()} onClick={save}>{profile ? 'Save profile' : 'Create profile'}</Button>
      </>}>
      <Field label="Profile name"><Input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Riley, Kids, Smart home" /></Field>
      <div className="field mt-16">
        <span className="field-label">Devices <span className="muted">({picked.size} selected)</span></span>
        <div className="pick-list">
          {sorted.map((d) => {
            const Icon = deviceIcon(d);
            const other = d.profile?.url && d.profile.url !== profile?.url ? d.profile.name : null;
            return (
              <label key={d.url} className="pick-item">
                <input type="checkbox" checked={picked.has(d.url)} onChange={() => toggle(d.url)} />
                <Icon size={15} className="muted" />
                {deviceName(d)}
                {other && <Badge>{other}</Badge>}
                <small>{d.connected ? 'Online' : 'Offline'}</small>
              </label>
            );
          })}
        </div>
        <span className="field-hint">A device can only be in one profile. Picking one that’s in another profile moves it here.</span>
      </div>
    </Modal>
  );
}
