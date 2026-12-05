import { useState } from 'react';
import { ChevronRight, CircleCheck, Clock, Crown, Download, HardDriveDownload, History, Link2, Router, ShieldAlert, ShieldCheck, Sparkles, Trash2, UserPlus, UserRound, Users } from 'lucide-react';
import { useAction, useApp, useAdmins, useEeros, useGuard, useInvites, useNetwork, useUpdates } from '../../state';
import { eero, eeroMore } from '../../lib/api';
import { useQuery } from '../../lib/query';
import { capable, hourLabel, timeAgo } from '../../lib/format';
import { Badge, Button, Card, CopyButton, Empty, Field, Input, Meter, Modal, Notice, PageHeader, SettingRow, Skeleton, StatusDot, cx } from '../../components/ui';
import { TypedConfirm } from './Account';
import { UpdateProgressCard } from '../../components/UpdateProgress';
import { minutesLabel, pastDurations, updateRun, useUpdateRun } from '../../lib/updateRun';

const SEATS = 10;
const fmtDate = (s?: string | null) => (s ? new Date(s).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : null);
const shortVer = (v?: string | null) => (v ? String(v).replace(/^v/, '').split('-')[0] : null);

interface Notes { title: string | null; lines: string[]; date: string | null; size: string | null; version: string | null }
const SIZE_RE = /^update file size:\s*/i;
const IMPACT_RE = /^impact to memory/i;
/** One version's notes. eero lists the download size and memory impact among the changes; they're pulled out. */
function entryNotes(root: any): Notes {
  if (!root || typeof root !== 'object') return { title: null, lines: [], date: null, size: null, version: null };
  const arr = root.features ?? root.items ?? root.notes ?? root.highlights ?? root.changes ?? [];
  const all: string[] = (Array.isArray(arr) ? arr : []).map((x: any) => (typeof x === 'string' ? x : [x?.title, x?.description ?? x?.text ?? x?.body].filter(Boolean).join(': '))).filter(Boolean).map((x: string) => x.trim());
  const sizeLine = all.find((l) => SIZE_RE.test(l));
  return {
    title: root.title ?? root.headline ?? null,
    lines: all.filter((l) => !SIZE_RE.test(l) && !IMPACT_RE.test(l)),
    date: root.release_date ?? root.date ?? null,
    size: sizeLine ? sizeLine.replace(SIZE_RE, '') : null,
    version: root.os_version ?? null,
  };
}
/** Release notes manifest: eero's is { target: {...}, history: [...] }; tolerant of other shapes. */
function noteLines(raw: any): Notes & { earlier: Notes[] } {
  if (!raw || typeof raw !== 'object') return { ...entryNotes(null), earlier: [] };
  const target = entryNotes(raw.target ?? raw.release_notes ?? raw.notes ?? raw);
  const earlier = (Array.isArray(raw.history) ? raw.history : []).map(entryNotes)
    .filter((n: Notes) => n.lines.length && shortVer(n.version ?? n.title?.replace(/^\D+/, '')) !== shortVer(target.version ?? target.title?.replace(/^\D+/, '')));
  return { ...target, earlier: earlier.slice(0, 8) };
}

interface PastUpdate { key: string; at: string; from: string | null; to: string | null; type: string | null; secs: number | null; eeros: number; failed: number }
/** Each eero's own update history, folded into one row per network update. */
function groupHistory(per: any[][]): PastUpdate[] {
  const map = new Map<string, PastUpdate>();
  for (const items of per) for (const h of items ?? []) {
    if (!h?.timestamp) continue;
    const key = `${String(h.timestamp).slice(0, 10)}|${shortVer(h.previous_version)}`;
    const ok = (h.status ?? h.update_status) === 'completed' && !/fail/i.test(String(h.outcome ?? ''));
    const g = map.get(key) ?? { key, at: h.timestamp, from: shortVer(h.previous_version), to: null, type: h.update_type ?? null, secs: null, eeros: 0, failed: 0 };
    g.eeros++;
    if (ok) { g.to = shortVer(h.firmware_version); g.secs = Math.max(g.secs ?? 0, Number(h.duration_seconds) || 0) || g.secs; } else g.failed++;
    map.set(key, g);
  }
  return [...map.values()].sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}

/** Transfer or delete the network. Owner only, irreversible, typed confirmation. */
function OwnerDangerZone() {
  const { nid, account, signOut } = useApp();
  const { data: net } = useNetwork();
  const { run, busy } = useAction();
  const [transfer, setTransfer] = useState(false);
  const [del, setDel] = useState(false);
  const [to, setTo] = useState({ name: '', contact: '' });
  const canTransfer = capable(net, 'ownership_transfer') !== false && account?.can_transfer !== false;
  const isEmail = to.contact.includes('@');
  const contactOk = isEmail ? /^\S+@\S+\.\S+$/.test(to.contact.trim()) : /^\+[1-9]\d{6,14}$/.test(to.contact.replace(/[\s().-]/g, ''));
  const netName = net?.name ?? '';
  return (
    <section className="card danger-card mt-16">
      <div className="danger-head"><ShieldAlert size={16} /><b>Danger zone</b><span className="muted">Owner only · can’t be undone</span></div>
      <SettingRow title="Transfer network" desc={canTransfer ? 'Hand this network to someone else. They become the owner when they accept, and you stay on as an admin.' : 'eero doesn’t allow transferring this network (for example, ISP-managed networks).'}>
        <Button variant="danger" disabled={!canTransfer} onClick={() => { setTo({ name: '', contact: '' }); setTransfer(true); }}>Transfer…</Button>
      </SettingRow>
      <SettingRow title="Delete network" desc="Every eero factory-resets, and this network’s profiles, history and admins are gone.">
        <Button variant="danger" icon={Trash2} onClick={() => setDel(true)}>Delete network…</Button>
      </SettingRow>

      <Modal open={transfer} title="Transfer network" onClose={() => setTransfer(false)} width={500} footer={<>
        <Button variant="ghost" onClick={() => setTransfer(false)}>Cancel</Button>
        <Button variant="danger" disabled={!to.name.trim() || !contactOk} loading={busy === 'transfer'} onClick={() => run('transfer', () => eeroMore.transferNetwork(nid!, {
          name: to.name.trim(), ...(isEmail ? { email: to.contact.trim() } : { phone: to.contact.replace(/[\s().-]/g, '') }),
        }), 'Transfer sent. It completes when they accept.').then((ok) => ok && setTransfer(false))}>Send transfer</Button>
      </>}>
        <Notice tone="warn">The new owner controls admins, updates and deleting the network. Admins and settings move with it; eero Plus doesn’t.</Notice>
        <div className="mt-16"><Field label="Their name"><Input value={to.name} onChange={(e) => setTo({ ...to, name: e.target.value })} /></Field></div>
        <Field label="Their email or mobile (+1…)" error={to.contact && !contactOk ? 'Enter an email or a number in +country format.' : null}>
          <Input value={to.contact} onChange={(e) => setTo({ ...to, contact: e.target.value })} />
        </Field>
      </Modal>

      <TypedConfirm open={del} onClose={() => setDel(false)} title={`Delete ${netName}?`} word={netName}
        body={`Every eero on ${netName} factory-resets and goes offline, and its profiles, history and admins are deleted. You’ll need the eero app to set up a network again.`}
        actionLabel="Delete network" busy={busy === 'delnet'} onConfirm={async () => { if (await run('delnet', () => eeroMore.deleteNetwork(nid!), 'Network deleted.')) { setDel(false); signOut(); } }} />
    </section>
  );
}

export default function UpdatesAdmins() {
  const { nid, account, mode, go } = useApp();
  const { data: u, loading } = useUpdates();
  const { data: eeros } = useEeros();
  const { data: admins } = useAdmins();
  const { data: invites } = useInvites();
  const { run, busy } = useAction();
  const guard = useGuard();
  const [inviteUrl, setInviteUrl] = useState<string | null>(null);
  const notes = useQuery(u?.manifest_resource ? `notes:${mode}:${u.manifest_resource}` : null, () => eero.releaseNotes(u.manifest_resource));
  const rn = noteLines(notes.data);
  const { run: upd, now } = useUpdateRun();
  const myRun = upd && upd.nid === String(nid) ? upd : null;
  const eeroKey = (eeros ?? []).map((e) => e.url).join(',');
  const history = useQuery(eeros?.length ? `fwhist:${nid}:${mode}:${eeroKey}` : null, () => Promise.all(eeros!.map((e) => eero.firmwareHistory(e).catch(() => []))));
  const pastRows = groupHistory(history.data ?? []);
  // How long a whole update took is how long its slowest eero took.
  const past = pastDurations(pastRows.filter((h) => !h.failed && h.secs).map((h) => ({ status: 'completed', duration_seconds: h.secs })));
  const usually = past ? `about ${minutesLabel(past.typical)}` : 'about 10 minutes';

  const hasUpdate = !!u?.has_update;
  const scheduled = hasUpdate && u?.scheduled_update_time;
  const versions = [...new Set((eeros ?? []).map((e) => e.os_version).filter(Boolean))];
  const me = account ? { name: account.name, email: account.email?.value, phone: account.phone?.value } : null;
  const people = (admins?.length ? admins : me ? [{ ...me, role: 'owner' }] : []).map((a: any) => (me && a.name === me.name ? { ...a, email: a.email || me.email, phone: me.phone, you: true } : a));
  const iAmOwner = people.some((p: any) => p.you && p.role === 'owner');
  const pending = invites ?? [];
  const usedSeats = people.length + pending.length;
  const stuck = (u?.last_user_update?.unresponsive_eeros ?? []).length + (u?.last_user_update?.incomplete_eeros ?? []).length;
  const notesFor = shortVer(hasUpdate ? u?.target_firmware ?? u?.update_to_firmware : versions[0]);

  return (
    <div className="page">
      <PageHeader title="Updates & admins" subtitle="eeroOS updates and the people who can manage this network" />

      <div className="section-title"><Download size={14} />eeroOS updates</div>
      <div className="grid g-main">
        {myRun ? <UpdateProgressCard run={myRun} now={now} onDismiss={() => { updateRun.dismiss().catch(() => {}); }} onEeros={() => go('eeros')} /> : (
        <section className={cx('card up-status', hasUpdate ? 'pending' : 'current')}>
          {loading || !u ? <div className="card-body"><Skeleton h={160} /></div> : (
            <>
              <div className="up-head">
                <span className={cx('orb', hasUpdate ? 'warn' : 'good')}>{hasUpdate ? <Download size={22} /> : <CircleCheck size={22} />}</span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <h2>{!hasUpdate ? 'Your eeros are up to date' : scheduled ? `Update to ${shortVer(u.target_firmware)} is scheduled` : `eeroOS ${shortVer(u.target_firmware ?? u.update_to_firmware)} is available`}</h2>
                  <p className="muted">
                    {[versions.length ? `Running eeroOS ${versions.map(shortVer).join(', ')}` : null,
                      scheduled ? `installs ${new Date(u.scheduled_update_time).toLocaleString()}` : null,
                      u.update_required ? 'required update' : null].filter(Boolean).join(' · ')}
                  </p>
                </div>
                {hasUpdate && (
                  <Button variant="primary" icon={Download} loading={busy === 'update'} disabled={u.can_update_now === false} title={u.can_update_now === false ? 'eero isn’t ready to install yet' : undefined} onClick={async () => {
                    if (await guard({ title: 'Install the update now?', body: `Every eero downloads it, then restarts. Internet and Wi‑Fi drop while they restart, and the whole update usually takes ${usually}${past && past.max - past.min > 120 ? ` on your network (past updates took ${minutesLabel(past.min).replace(' min', '')} to ${minutesLabel(past.max)})` : ''}. Zero+ shows its progress here.`, confirmLabel: 'Install now', danger: true })
                      && await run('update', () => eero.runUpdate(nid!), 'Update started. Zero+ will follow it and tell you when it’s done.'))
                      updateRun.begin(nid!).catch(() => {});
                  }}>Install now</Button>
                )}
              </div>

              <div className="up-facts">
                <div className="ov-fact"><span>Last updated</span><b>{fmtDate(u.last_update_started ?? u.last_user_update?.last_update_started) ?? '—'}</b></div>
                <div className="ov-fact"><span>Latest version</span><b className="mono">{shortVer(u.target_firmware ?? u.update_to_firmware) ?? '—'}</b></div>
                <div className="ov-fact up-window">
                  <span><Clock size={11} /> Update window</span>
                  <select className="up-select" value={u.preferred_update_hour ?? 3} disabled={busy === 'hour'} aria-label="Automatic update window"
                    onChange={(e) => { const v = Number(e.target.value); run('hour', () => eero.setUpdateHour(nid!, v), `Updates will install from ${hourLabel(v)}.`); }}>
                    {Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{hourLabel(h)} – {hourLabel((h + 3) % 24)}</option>)}
                  </select>
                </div>
              </div>

              {stuck > 0 && <div className="up-pad"><Notice tone="warn">Some eeros didn’t finish the last update. Restart them from the eeros page.</Notice></div>}

              <div className="up-eeros">
                {!eeros ? <Skeleton h={60} /> : eeros.map((e) => (
                  <div key={e.url} className="up-eero">
                    <span className="up-eero-ico"><Router size={15} /></span>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <b className="ellipsis">{e.location}</b>
                      <span>{e.model}{e.gateway ? ' · Gateway' : ''}</span>
                    </div>
                    <span className="mono up-ver">{shortVer(e.os_version)}</span>
                    {e.update_status?.support_expired ? <Badge tone="bad">Support ended</Badge> : e.update_available ? <Badge tone="warn">Update ready</Badge> : <Badge tone="good">Current</Badge>}
                  </div>
                ))}
              </div>
            </>
          )}
        </section>
        )}

        <Card className="fill-top" title={rn.title ?? `What’s new${notesFor ? ` in ${notesFor}` : ''}`} icon={Sparkles} subtitle={rn.date ? `Released ${fmtDate(rn.date)}` : 'eero’s release notes'}>
          {notes.loading ? <Skeleton h={120} /> : rn.lines.length ? (
            <ul className="up-notes">
              {rn.lines.slice(0, 8).map((l, i) => <li key={i}>{l}</li>)}
            </ul>
          ) : <span className="muted" style={{ fontSize: 13 }}>eero didn’t publish release notes for this version.</span>}
          {rn.size && <div className="up-size"><HardDriveDownload size={13} /> Download: {rn.size}</div>}
          {rn.earlier.length > 0 && (
            <div className="up-earlier">
              <b>Earlier versions</b>
              {rn.earlier.map((n, i) => (
                <details key={(n.title ?? '') + i}>
                  <summary><ChevronRight size={13} />{n.title ?? n.version}<span>{fmtDate(n.date) ?? ''}</span></summary>
                  <ul className="up-notes">{n.lines.slice(0, 8).map((l, j) => <li key={j}>{l}</li>)}</ul>
                </details>
              ))}
            </div>
          )}
        </Card>
      </div>

      <div className="grid g-main mt-16">
        <Card title="Update history" icon={History} subtitle={past ? `Your updates usually take about ${minutesLabel(past.typical)}` : 'Past eeroOS updates on this network'}>
          {history.loading && !history.data ? <Skeleton h={120} /> : pastRows.length ? (
            <div className="up-hist">
              {pastRows.slice(0, 8).map((h) => (
                <div key={h.key} className="up-hist-row">
                  <div style={{ minWidth: 0 }}>
                    <b className="ellipsis">{h.to ? `eeroOS ${h.to}` : 'Update attempt'}{h.from ? <span className="muted" style={{ fontWeight: 500 }}> from {h.from}</span> : null}</b>
                    <span>{[fmtDate(h.at), h.type ? (h.type === 'manual' ? 'Installed by hand' : 'Automatic') : null].filter(Boolean).join(' · ')}</span>
                  </div>
                  <span className="up-hist-dur">{h.secs ? minutesLabel(h.secs) : '—'}</span>
                  {h.failed ? <Badge tone="warn">{h.failed} of {h.eeros} didn’t update</Badge> : <Badge tone="good">Done</Badge>}
                </div>
              ))}
            </div>
          ) : <span className="muted" style={{ fontSize: 13 }}>eero hasn’t recorded any updates for this network yet.</span>}
        </Card>
        <Card title="How Zero+ follows an update" icon={Download}>
          <ul className="up-notes">
            <li>Each eero downloads and installs while it stays online, then restarts and comes back on the new version.</li>
            <li>The time left is based on how long your past updates took.</li>
            <li>Zero+ keeps following it with its window closed and tells you when it’s finished, or if an eero didn’t update.</li>
            <li>“eero offline” and “internet down” alerts wait until the update is over.</li>
          </ul>
        </Card>
      </div>

      <div className="section-title"><Users size={14} />People</div>
      <div className="grid g-main">
        <Card title="Admins" icon={ShieldCheck} subtitle={`${usedSeats} of ${SEATS} seats used${pending.length ? ` · ${pending.length} pending` : ''}`}
          actions={iAmOwner && <Button size="sm" variant="primary" icon={UserPlus} loading={busy === 'invite'} disabled={usedSeats >= SEATS} onClick={async () => {
            let url: string | null = null;
            const ok = await run('invite', async () => { const r: any = await eero.createInvite(nid!); url = r?.invite_url ?? null; if (!url) throw new Error('eero didn’t return an invite link.'); });
            if (ok) setInviteUrl(url);
          }}>Invite an admin</Button>}>
          <div className="up-seats"><Meter value={(usedSeats / SEATS) * 100} tone={usedSeats >= SEATS ? 'warn' : 'accent'} /></div>
          <div className="ac-list">
            {people.map((p: any, i: number) => (
              <div key={p.id || i} className="ac-list-row">
                <span className={cx('up-avatar', p.role === 'owner' && 'owner')}>{String(p.name ?? '?').split(/\s+/).map((s: string) => s[0]).slice(0, 2).join('').toUpperCase()}</span>
                <div style={{ minWidth: 0, flex: 1 }}>
                  <b className="ellipsis">{p.name ?? 'Unnamed admin'}{p.you && <span className="muted" style={{ fontWeight: 500 }}> (you)</span>}</b>
                  <span className="ellipsis">{[p.email, p.phone].filter(Boolean).join(' · ') || (p.role === 'owner' ? 'Owner of this network' : 'Admin')}</span>
                </div>
                {p.role === 'owner' ? <Badge tone="accent"><Crown size={11} />Owner</Badge> : <Badge><UserRound size={11} />Admin</Badge>}
                {iAmOwner && p.role !== 'owner' && p.id && (
                  <Button size="sm" variant="ghost" icon={Trash2} loading={busy === `rm:${p.id}`} title="Remove admin" aria-label={`Remove ${p.name}`} onClick={async () => {
                    if (await guard({ title: `Remove ${p.name}?`, body: 'They lose access to this network at once and need a new invite to come back.', confirmLabel: 'Remove admin', danger: true }))
                      run(`rm:${p.id}`, () => eero.removeAdmin(nid!, p.id), 'Admin removed.');
                  }} />
                )}
              </div>
            ))}
            {pending.map((inv: any) => (
              <div key={inv.invite_id} className="ac-list-row pending">
                <span className="up-avatar invite"><Link2 size={14} /></span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <b className="ellipsis">Pending invite{inv.invite_nickname ? ` · ${inv.invite_nickname}` : ''}</b>
                  <span>{inv.expires ? `Expires ${timeAgo(inv.expires).replace(' ago', '')}` : 'Waiting to be accepted'}</span>
                </div>
                <Button size="sm" variant="ghost" loading={busy === `cancel:${inv.invite_id}`} onClick={() => run(`cancel:${inv.invite_id}`, () => eero.cancelInvite(nid!, String(inv.invite_id)), 'Invite cancelled.')}>Cancel</Button>
              </div>
            ))}
            {!people.length && <Empty title="No admins found" />}
          </div>
          {people.length <= 1 && !pending.length && (
            <div className="up-hint">
              <UserPlus size={15} />
              <span>{iAmOwner
                ? 'Add someone you trust as an admin so they can check the network, pause devices and change Wi‑Fi from their own eero app. Each invite link works once.'
                : 'Only the network owner can invite or remove admins.'}</span>
            </div>
          )}
        </Card>

        <Card title="What each role can do" icon={Crown}>
          <div className="up-roles">
            <div className="up-roles-head"><span /><b>Owner</b><b>Admin</b></div>
            {([
              ['See network, devices and usage', true, true],
              ['Change Wi‑Fi and network settings', true, true],
              ['Pause devices and manage profiles', true, true],
              ['Install updates and restart eeros', true, false],
              ['Invite or remove admins', true, false],
              ['Transfer or delete the network', true, false],
            ] as [string, boolean, boolean][]).map(([what, o, a]) => (
              <div key={what} className="up-roles-row">
                <span>{what}</span>
                <span>{o ? <StatusDot tone="good" /> : <StatusDot tone="off" />}</span>
                <span>{a ? <StatusDot tone="good" /> : <StatusDot tone="off" />}</span>
              </div>
            ))}
          </div>
        </Card>
      </div>

      {iAmOwner && <OwnerDangerZone />}

      <Modal open={!!inviteUrl} title="Admin invite created" onClose={() => setInviteUrl(null)} footer={<Button variant="primary" onClick={() => setInviteUrl(null)}>Done</Button>}>
        <p style={{ marginTop: 0 }}>Send this link to the person you want to add. They accept it in the eero app within about 48 hours. It works once.</p>
        <div className="share-card">
          <div className="mono" style={{ flex: 1, overflowWrap: 'anywhere', fontSize: 12.5 }}>{inviteUrl}</div>
          <CopyButton text={inviteUrl ?? ''} label="Copy link" />
        </div>
      </Modal>
    </div>
  );
}
