import { useRef, useState } from 'react';
import { ArchiveRestore, Download, FileUp, ShieldCheck, Square, Upload } from 'lucide-react';
import { useApp, useNetwork } from '../../state';
import { bridge, eero, eeroMore, getMode, idFromUrl, list, unwrap, type LocalBackup } from '../../lib/api';
import { ApiError } from '../../lib/errors';
import { invalidate } from '../../lib/query';
import { Badge, Button, Card, Empty, KV, Meter, Notice, PageHeader } from '../../components/ui';

/** What a Zero+ backup file holds. Devices are referenced by MAC so they survive eero URL changes. */
interface BackupFile {
  app: 'Zero+' | 'MeshDeck'; format: 1; createdAt: string;
  network: { id: string; name: string; nickname?: string | null };
  reservations: { mac: string; ip: string; description: string }[];
  forwards: { ip: string; gateway_port: string; client_port: string; protocol: string; description: string; enabled: boolean }[];
  ipv6Rules: { deviceMac: string; port: string; protocol: string }[];
  profiles: { name: string; paused: boolean; deviceMacs: string[]; schedules: { name: string; days: string[]; start: string; end: string; enabled: boolean }[]; blocked: string[]; allowed: string[] }[];
  settings: Record<string, unknown>;
  /** Zero+'s own history on this PC: device notes, the outage log and speed results (1.3 and later). */
  zeroplus?: LocalBackup;
}

/** Notes, outages and speed results kept on this PC (desktop app with a real network only). */
async function localHistory(): Promise<LocalBackup | undefined> {
  if (getMode() === 'demo' || !bridge?.app.notes) return undefined;
  const [notes, outages, speedLog] = await Promise.all([
    unwrap(bridge.app.notes()).catch(() => ({})),
    bridge.app.outages ? unwrap(bridge.app.outages()).catch(() => []) : [],
    bridge.app.speedLog ? unwrap(bridge.app.speedLog()).catch(() => []) : [],
  ]);
  return { notes, outages, speedLog };
}

const mac = (m: any) => String(m ?? '').replace(/[:-]/g, '').toLowerCase();
const colonMac = (m: string) => m.replace(/(..)(?=.)/g, '$1:');
const PACE_MS = 700;

async function buildBackup(nid: string): Promise<BackupFile> {
  const [net, reservations, forwards, pinholes, devices, profiles, wpa3, zeroplus] = await Promise.all([
    eero.network(nid), eero.reservations(nid), eero.forwards(nid), eeroMore.pinholes(nid).catch(() => []),
    eero.devices(nid),
    eero.profiles(nid), // real profiles only (eero's Unassigned group is left out)
    eero.wpa3PerBand(nid).catch(() => null),
    localHistory(),
  ]);
  const macOfUrl = (url: string) => mac(devices.find((d) => d.url === url || idFromUrl(d.url) === idFromUrl(url))?.mac ?? idFromUrl(url));
  return {
    app: 'Zero+', format: 1, createdAt: new Date().toISOString(),
    network: { id: nid, name: net?.name, nickname: net?.nickname_label ?? null },
    reservations: reservations.map((r) => ({ mac: mac(r.mac), ip: r.ip, description: r.description ?? '' })),
    forwards: forwards.map((f) => ({ ip: f.ip, gateway_port: String(f.gateway_port), client_port: String(f.client_port), protocol: f.protocol, description: f.description ?? '', enabled: f.enabled !== false })),
    ipv6Rules: pinholes.map((p) => ({ deviceMac: macOfUrl(p.device), port: String(p.port), protocol: p.protocol })),
    profiles: profiles.map((p) => ({
      name: p.name,
      paused: !!p.paused,
      deviceMacs: list(p.devices).map((d: any) => mac(d.mac) || macOfUrl(d.url)).filter(Boolean),
      schedules: list(p.schedule).map((s: any) => ({ name: s.name, days: s.days ?? [], start: s.start ?? s.start_time, end: s.end ?? s.end_time, enabled: s.enabled !== false })),
      blocked: p.premium_dns?.advanced_content_filters?.blocked_list ?? [],
      allowed: p.premium_dns?.advanced_content_filters?.allowed_list ?? [],
    })),
    // For reference only: restore never changes these (several restart every eero).
    settings: {
      wifiName: net?.name, wpa3PerBand: wpa3, bandSteering: net?.band_steering, upnp: net?.upnp, sqm: net?.sqm, ipv6: net?.ipv6_upstream,
      dns: net?.dns ? { mode: net.dns.mode, caching: net.dns.caching, servers: net.dns.custom?.ips ?? [] } : null,
      dhcp: net?.dhcp ?? null, guest: net?.guest_network ? { enabled: net.guest_network.enabled, name: net.guest_network.name } : null,
      timezone: net?.timezone?.value ?? null,
    },
    ...(zeroplus ? { zeroplus } : {}),
  };
}

/** One restore step: a label for the preview and the request that performs it. */
interface Step { group: string; label: string; run: () => Promise<unknown> }

async function planRestore(nid: string, b: BackupFile): Promise<{ steps: Step[]; skipped: string[] }> {
  const [reservations, forwards, pinholes, devices, profiles] = await Promise.all([
    eero.reservations(nid), eero.forwards(nid), eeroMore.pinholes(nid).catch(() => []), eero.devices(nid), eero.profiles(nid),
  ]);
  const steps: Step[] = [];
  const skipped: string[] = [];
  const deviceByMac = new Map(devices.map((d) => [mac(d.mac), d]));

  // Reservations: add any MAC that has none; skip if its IP is taken by another device.
  const reservedMacs = new Set(reservations.map((r) => mac(r.mac)));
  const takenIps = new Map(reservations.map((r) => [r.ip, mac(r.mac)]));
  for (const r of b.reservations ?? []) {
    if (reservedMacs.has(r.mac)) continue;
    if (takenIps.has(r.ip)) { skipped.push(`Reservation ${r.ip} (${r.description || r.mac}): that IP is already reserved for another device`); continue; }
    steps.push({ group: 'Reservations', label: `${r.ip} → ${r.description || colonMac(r.mac)}`, run: () => eero.addReservation(nid, { ip: r.ip, mac: colonMac(r.mac), description: r.description }) });
  }
  // Port forwards: add any (IP, external port, protocol) not already there.
  const fKey = (f: any) => `${f.ip}|${f.gateway_port}|${String(f.protocol).toLowerCase()}`;
  const haveF = new Set(forwards.map(fKey));
  for (const f of b.forwards ?? []) {
    if (haveF.has(fKey(f))) continue;
    steps.push({ group: 'Port forwards', label: `${f.description || 'Forward'} · ${f.gateway_port} → ${f.ip}:${f.client_port} ${f.protocol}`, run: () => eero.addForward(nid, f) });
  }
  // IPv6 rules: need the device on the network now.
  const pKey = (m: string, port: string, proto: string) => `${m}|${port}|${String(proto).toLowerCase()}`;
  const haveP = new Set(pinholes.map((p) => pKey(mac(devices.find((d) => idFromUrl(d.url) === idFromUrl(p.device))?.mac ?? idFromUrl(p.device)), String(p.port), p.protocol)));
  for (const r of b.ipv6Rules ?? []) {
    if (haveP.has(pKey(r.deviceMac, r.port, r.protocol))) continue;
    const d = deviceByMac.get(r.deviceMac);
    if (!d) { skipped.push(`IPv6 rule port ${r.port}: device ${colonMac(r.deviceMac)} isn’t on this network`); continue; }
    steps.push({ group: 'IPv6 rules', label: `${r.port} ${r.protocol} → ${d.nickname || d.hostname || colonMac(r.deviceMac)}`, run: () => eeroMore.addPinhole(nid, d.url, r.protocol, r.port) });
  }
  // Profiles: create missing ones (with the devices that are here now), then add missing schedules and domains.
  const byName = new Map(profiles.map((p) => [String(p.name).toLowerCase(), p]));
  const createdUrls = new Map<string, string>();
  const profileUrl = async (name: string) => {
    const existing = byName.get(name.toLowerCase())?.url ?? createdUrls.get(name.toLowerCase());
    if (existing) return existing;
    const fresh = (await eero.profiles(nid)).find((p) => String(p.name).toLowerCase() === name.toLowerCase());
    if (!fresh) throw new Error(`Profile “${name}” wasn’t found after creating it.`);
    createdUrls.set(name.toLowerCase(), fresh.url);
    return fresh.url;
  };
  for (const p of b.profiles ?? []) {
    const current = byName.get(String(p.name).toLowerCase());
    if (!current) {
      const urls = p.deviceMacs.map((m) => deviceByMac.get(m)?.url).filter(Boolean) as string[];
      const missing = p.deviceMacs.length - urls.length;
      if (missing) skipped.push(`Profile “${p.name}”: ${missing} of its devices ${missing === 1 ? 'isn’t' : 'aren’t'} on this network, so ${missing === 1 ? 'it’s' : 'they’re'} left out`);
      steps.push({ group: 'Profiles', label: `Create “${p.name}” with ${urls.length} device${urls.length === 1 ? '' : 's'}`, run: async () => {
        const made: any = await eero.createProfile(nid, p.name, urls);
        if (made?.url) createdUrls.set(p.name.toLowerCase(), made.url);
      } });
    }
    const curSchedules = list(current?.schedule);
    const sKey = (s: any) => `${s.name}|${String(s.start ?? s.start_time).slice(0, 5)}|${String(s.end ?? s.end_time).slice(0, 5)}`;
    const haveS = new Set(curSchedules.map(sKey));
    for (const s of p.schedules ?? []) {
      if (haveS.has(sKey(s))) continue;
      steps.push({ group: 'Schedules', label: `${p.name}: ${s.name} ${String(s.start).slice(0, 5)}–${String(s.end).slice(0, 5)}`, run: async () => eero.addProfileSchedule({ url: await profileUrl(p.name) }, s) });
    }
    const curBlocked = new Set<string>(current?.premium_dns?.advanced_content_filters?.blocked_list ?? []);
    const curAllowed = new Set<string>(current?.premium_dns?.advanced_content_filters?.allowed_list ?? []);
    for (const dom of p.blocked ?? []) if (!curBlocked.has(dom)) steps.push({ group: 'Blocked domains', label: `${p.name}: ${dom}`, run: async () => eeroMore.setProfileDomainBlocked(nid, dom, [await profileUrl(p.name)]) });
    for (const dom of p.allowed ?? []) if (!curAllowed.has(dom)) steps.push({ group: 'Allowed domains', label: `${p.name}: ${dom}`, run: async () => eeroMore.setProfileDomainAllowed(nid, dom, [await profileUrl(p.name)]) });
  }
  // Zero+'s own history: merged on this PC (nothing is sent to eero).
  const z = b.zeroplus;
  if (z && bridge?.app.importLocal && getMode() !== 'demo') {
    const n = Object.keys(z.notes ?? {}).length, o = z.outages?.length ?? 0, sp = z.speedLog?.length ?? 0;
    if (n + o + sp) steps.push({
      group: 'Notes & history', label: `${n} device note${n === 1 ? '' : 's'}, ${o} outage${o === 1 ? '' : 's'} and ${sp} speed result${sp === 1 ? '' : 's'} (merged on this PC)`,
      run: () => unwrap(bridge!.app.importLocal!(z)),
    });
  }
  return { steps, skipped };
}

export default function Backup() {
  const { nid, toast, mode } = useApp();
  const { data: net } = useNetwork();
  const [exporting, setExporting] = useState(false);
  const [file, setFile] = useState<{ name: string; data: BackupFile } | null>(null);
  const [plan, setPlan] = useState<{ steps: Step[]; skipped: string[] } | null>(null);
  const [groups, setGroups] = useState<Set<string>>(new Set());
  const [planning, setPlanning] = useState(false);
  const [job, setJob] = useState<{ total: number; done: number; failed: string[]; running: boolean; stopped: boolean } | null>(null);
  const [stop, setStop] = useState(false);
  const stopRef = useRef(false);

  const exportNow = async () => {
    setExporting(true);
    try {
      const data = await buildBackup(nid!);
      const name = `ZeroPlus-${(net?.nickname_label || net?.name || 'network').replace(/[^\w-]+/g, '_')}-${new Date().toISOString().slice(0, 10)}.json`;
      const text = JSON.stringify(data, null, 2);
      if (bridge) {
        const r = await bridge.app.saveFile(name, text);
        if (r.ok && r.data.saved) toast(`Backup saved to ${r.data.path}.`, 'good');
        else if (!r.ok) throw new Error(r.error.message);
      } else {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
        a.download = name; a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 5000);
        toast('Backup downloaded.', 'good');
      }
    } catch (e: any) {
      toast(e?.message || 'Backup failed.', 'bad');
    } finally {
      setExporting(false);
    }
  };

  const loadText = async (name: string, text: string) => {
    let data: BackupFile;
    try { data = JSON.parse(text); } catch { return toast('That file isn’t valid JSON.', 'bad'); }
    if ((data?.app !== 'Zero+' && data?.app !== 'MeshDeck') || data.format !== 1) return toast('That isn’t a Zero+ backup file.', 'bad');
    setFile({ name, data }); setPlan(null); setJob(null); setPlanning(true);
    try {
      const p = await planRestore(nid!, data);
      setPlan(p);
      setGroups(new Set(p.steps.map((s) => s.group)));
    } catch (e: any) {
      toast(e?.message || 'Couldn’t compare the backup with your network.', 'bad');
    } finally {
      setPlanning(false);
    }
  };
  const openFile = async () => {
    if (bridge) {
      const r = await bridge.app.openFile();
      if (!r.ok) return toast(r.error.message, 'bad');
      if (r.data) loadText(r.data.name, r.data.content);
    } else {
      const input = document.createElement('input');
      input.type = 'file'; input.accept = '.json,application/json';
      input.onchange = async () => { const f = input.files?.[0]; if (f) loadText(f.name, await f.text()); };
      input.click();
    }
  };

  const chosen = (plan?.steps ?? []).filter((s) => groups.has(s.group));
  const runRestore = async () => {
    stopRef.current = false; setStop(false);
    const state = { total: chosen.length, done: 0, failed: [] as string[], running: true, stopped: false };
    setJob({ ...state });
    // Profiles first so schedules and domains can find them.
    const ordered = [...chosen].sort((a, b) => Number(b.group === 'Profiles') - Number(a.group === 'Profiles'));
    for (const s of ordered) {
      if (stopRef.current) { state.stopped = true; break; }
      try { await s.run(); }
      catch (e: any) {
        if (e instanceof ApiError && e.status === 429) { await new Promise((r) => setTimeout(r, 15_000)); try { await s.run(); } catch (e2: any) { state.failed.push(`${s.label} — ${e2?.message}`); } }
        else state.failed.push(`${s.label} — ${e?.message ?? 'failed'}`);
      }
      state.done++;
      setJob({ ...state, failed: [...state.failed] });
      await new Promise((r) => setTimeout(r, PACE_MS));
    }
    state.running = false;
    setJob({ ...state, failed: [...state.failed] });
    await invalidate(`net:${nid}`);
    toast(`Restored ${state.done - state.failed.length} item${state.done - state.failed.length === 1 ? '' : 's'}${state.failed.length ? `, ${state.failed.length} failed` : ''}.`, state.failed.length ? 'bad' : 'good');
    if (file) loadText(file.name, JSON.stringify(file.data));
  };

  const groupCounts = [...new Set((plan?.steps ?? []).map((s) => s.group))].map((g) => [g, plan!.steps.filter((s) => s.group === g).length] as const);
  const b = file?.data;

  return (
    <div className="page">
      <PageHeader title="Backup & restore" subtitle="Save your network’s setup to a file, and put it back after replacing or resetting your eeros" />

      <div className="grid g-2">
        <Card title="Back up" icon={Download} subtitle="Saves a .json file on this computer">
          <KV items={[
            ['Includes', 'IP reservations, port forwards, IPv6 rules, profiles (devices, schedules, block & allow lists)'],
            ['From this PC', 'Your device notes, outage log and speed test history'],
            ['Also notes', 'Wi‑Fi, DNS, DHCP and guest settings, for reference'],
            ['Never includes', 'Passwords or your eero sign-in'],
          ]} />
          <Button className="mt-16" variant="primary" icon={Download} loading={exporting} disabled={!nid} onClick={exportNow}>Save backup…</Button>
        </Card>
        <Card title="Restore" icon={Upload} subtitle="Adds what’s missing. Never deletes or changes what you have.">
          <p className="muted" style={{ fontSize: 13, margin: 0 }}>Pick a backup and Zero+ compares it with your network, shows exactly what it would add, and only sends what you tick.</p>
          <Button className="mt-16" icon={FileUp} loading={planning} disabled={!nid || job?.running} onClick={openFile}>Choose backup file…</Button>
          {mode === 'demo' && <p className="muted" style={{ fontSize: 12, marginTop: 8 }}>Demo mode restores into the sample network only.</p>}
        </Card>
      </div>

      {b && (
        <Card title={`Restore from ${file!.name}`} icon={ArchiveRestore}
          subtitle={`Saved ${new Date(b.createdAt).toLocaleString()} from “${b.network?.nickname || b.network?.name}”${b.network?.id !== nid ? ' (a different network)' : ''}`}>
          {planning || !plan ? <Meter value={30} /> : !plan.steps.length ? (
            <Empty icon={ShieldCheck} title="Nothing to restore">Everything in this backup is already on your network.</Empty>
          ) : (
            <>
              <div className="restore-groups">
                {groupCounts.map(([g, n]) => (
                  <label key={g} className="check" style={{ margin: 0 }}>
                    <input type="checkbox" disabled={job?.running} checked={groups.has(g)} onChange={() => setGroups((s) => { const x = new Set(s); if (x.has(g)) x.delete(g); else x.add(g); return x; })} />
                    {g} <Badge>{n}</Badge>
                  </label>
                ))}
              </div>
              <details className="mt-16"><summary style={{ cursor: 'pointer' }}>See every item ({chosen.length})</summary>
                <div className="code mt-8" style={{ maxHeight: 220, overflowY: 'auto' }}>{chosen.map((s) => `${s.group}: ${s.label}`).join('\n')}</div>
              </details>
              {job && (
                <div className="mt-16">
                  <div className="row-between" style={{ marginBottom: 6 }}><b>{job.running ? 'Restoring…' : job.stopped ? 'Stopped' : 'Done'}</b><span className="mono">{job.done} / {job.total}{job.failed.length ? ` · ${job.failed.length} failed` : ''}</span></div>
                  <Meter value={(job.done / Math.max(1, job.total)) * 100} tone={job.failed.length ? 'warn' : 'good'} />
                  {!job.running && job.failed.length > 0 && <div className="code mt-8" style={{ maxHeight: 140, overflowY: 'auto' }}>{job.failed.join('\n')}</div>}
                </div>
              )}
              <div className="row mt-16" style={{ justifyContent: 'flex-end' }}>
                {job?.running
                  ? <Button variant="danger" icon={Square} disabled={stop} onClick={() => { setStop(true); stopRef.current = true; }}>Stop after this item</Button>
                  : <Button variant="primary" icon={ArchiveRestore} disabled={!chosen.length} onClick={runRestore}>Restore {chosen.length} item{chosen.length === 1 ? '' : 's'}</Button>}
              </div>
            </>
          )}
          {plan && plan.skipped.length > 0 && (
            <div className="mt-16"><Notice tone="warn" title={`${plan.skipped.length} item${plan.skipped.length === 1 ? '' : 's'} can’t be restored`}>
              <div className="code mt-8" style={{ maxHeight: 140, overflowY: 'auto' }}>{plan.skipped.join('\n')}</div>
            </Notice></div>
          )}
          <div className="mt-16"><Notice tone="info">Wi‑Fi, DNS, DHCP and guest settings in the backup are shown for reference and aren’t restored automatically, because several of them restart every eero. Change them on their own pages if needed.</Notice></div>
          {b.settings && (
            <details className="mt-8"><summary style={{ cursor: 'pointer' }}>Settings in this backup</summary>
              <div className="code mt-8">{JSON.stringify(b.settings, null, 2)}</div>
            </details>
          )}
        </Card>
      )}
    </div>
  );
}
