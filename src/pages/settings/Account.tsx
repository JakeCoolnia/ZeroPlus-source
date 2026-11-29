import { useEffect, useState, type ReactNode } from 'react';
import { Bell, Crown, LogOut, Mail, Pencil, Phone, ShieldAlert, Smartphone, Sparkles, Trash2, UserRound, Wifi } from 'lucide-react';
import { useAction, useApp, useGuard, useNotificationSettings } from '../../state';
import { eeroMore, idFromUrl, list } from '../../lib/api';
import { Badge, Button, Card, Field, Input, Modal, Notice, PageHeader, SettingRow, Skeleton, Toggle } from '../../components/ui';

/** eero's network alert switches, labelled. eero Plus / backup keys are left out (as Mesh UI does). */
export const ALERT_LABELS: Record<string, [string, string]> = {
  'device.new': ['New device joins', 'Alerts when a device connects to your network for the first time.'],
  'device.restrict.new.private': ['New private-address device', 'Alerts when a device using a private (random) MAC joins.'],
  'network.updated': ['Network updated', 'When your eeros finish an eeroOS update.'],
  'network.scheduledUpdate.earlyNotification': ['Update coming up', 'A heads-up before a scheduled update.'],
  'network.scheduledUpdate.lateNotification': ['Update starting soon', 'A reminder shortly before a scheduled update.'],
  'network.dataUsageReport': ['Data usage report', 'A regular summary of how much data your network used.'],
  'permissions.updates': ['Admin changes', 'When someone is added to or removed from this network.'],
  'port.security.blocked': ['Port security blocked a device', 'When an Ethernet port blocks something plugged into it.'],
};
export const alertKeys = (s: any) => Object.keys(s ?? {}).filter((k) => typeof s[k] === 'boolean' && !/^(premium|backup)\./.test(k));

const fmtDate = (s?: string | null) => (s ? new Date(s).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : null);
const initialsOf = (name: string) => name.split(/\s+/).map((s) => s[0]).slice(0, 2).join('').toUpperCase() || '?';

export default function Account() {
  const { account, mode, signOut, nid, reloadAccount, setNid } = useApp();
  const { data: alerts } = useNotificationSettings();
  const { run, busy } = useAction();
  const guard = useGuard();
  const [verify, setVerify] = useState<null | 'email' | 'phone'>(null);
  const [code, setCode] = useState('');
  const [deleteOpen, setDeleteOpen] = useState(false);
  if (!account) return <div className="page"><PageHeader title="Account" /><Card><Skeleton h={200} /></Card></div>;

  const push = account.push_settings ?? {};
  const marketing = account.consents?.marketing_emails?.consented ?? account.consents?.marketing_emails;
  const amazon = account.auth?.type === 'amazon';
  const name = String(account.name || account.email?.value || 'eero account');
  const networks = list(account.networks);
  const plus = account.premium_status === 'active' ? account.premium_details ?? {} : null;
  const alertList = alertKeys(alerts);

  return (
    <div className="page">
      <PageHeader title="Account" subtitle="Your eero account, contact details and alerts" />

      <section className="card ac-hero">
        <span className="ac-avatar">{initialsOf(name)}</span>
        <div className="ac-hero-main">
          <h2 className="ellipsis">{name}</h2>
          <div className="ac-hero-meta">
            {account.email?.value && <span><Mail size={13} />{account.email.value}</span>}
            {account.phone?.value && <span><Phone size={13} />{account.phone.value}</span>}
          </div>
          <div className="row" style={{ gap: 6, marginTop: 10, flexWrap: 'wrap' }}>
            <Badge tone="accent">{mode === 'demo' ? 'Demo account' : amazon ? 'Signed in with Amazon' : 'eero sign-in'}</Badge>
            {plus && <Badge tone="good"><Sparkles size={11} />eero Plus</Badge>}
            <Badge>{networks.length} network{networks.length === 1 ? '' : 's'}</Badge>
          </div>
        </div>
        <Button icon={LogOut} onClick={signOut}>Sign out</Button>
      </section>

      <div className="grid g-2 mt-16 ac-cols">
        <div className="ac-col">
          <Card title="Contact details" icon={UserRound} subtitle="eero sends a code to confirm a new email or number">
            <EditRow label="Name" value={account.name ?? ''} busy={busy === 'name'}
              valid={(v) => !!v.trim()} onSave={async (v) => { const ok = await run('name', () => eeroMore.setAccountName(v.trim()), 'Name saved.'); if (ok) reloadAccount(); return ok; }} />
            <EditRow label="Email" type="email" value={account.email?.value ?? ''} busy={busy === 'email'}
              badge={account.email?.value ? (account.email?.verified === false ? <Badge tone="warn">Unverified</Badge> : <Badge tone="good">Verified</Badge>) : null}
              valid={(v) => /^\S+@\S+\.\S+$/.test(v.trim())}
              onSave={async (v) => {
                if (!(await guard({ title: 'Change your account email?', body: `eero sends a verification code to ${v.trim()}. Until you enter it, the new email stays unverified.`, confirmLabel: 'Send code' }))) return false;
                const ok = await run('email', () => eeroMore.setAccountEmail(v.trim()), 'Code sent to the new email.');
                if (ok) { setVerify('email'); setCode(''); }
                return ok;
              }} />
            <EditRow label="Mobile number" value={account.phone?.value ?? ''} placeholder="+15550100142" hint="International format, like +61400000000." busy={busy === 'phone'}
              badge={account.phone?.value ? (account.phone?.verified === false ? <Badge tone="warn">Unverified</Badge> : <Badge tone="good">Verified</Badge>) : null}
              valid={(v) => /^\+[1-9]\d{6,14}$/.test(v.replace(/[\s().-]/g, ''))}
              onSave={async (v) => {
                const p = v.replace(/[\s().-]/g, '');
                if (!(await guard({ title: 'Change your mobile number?', body: `eero texts a verification code to ${p}.`, confirmLabel: 'Send code' }))) return false;
                const ok = await run('phone', () => eeroMore.setAccountPhone(p), 'Code sent to the new number.');
                if (ok) { setVerify('phone'); setCode(''); }
                return ok;
              }} />
          </Card>

          <Card title="eero app & email" icon={Smartphone} subtitle="Push alerts on your phone and emails from eero">
            <SettingRow title="Network goes offline" desc="When your whole network loses internet.">
              <Toggle checked={!!push.networkOffline} disabled={busy === 'push'} label="Network offline alerts"
                onChange={(v) => run('push', async () => { await eeroMore.setPushAlerts({ networkOffline: v, nodeOffline: !!push.nodeOffline }); await reloadAccount(); }, 'Alert setting saved.')} />
            </SettingRow>
            <SettingRow title="An eero goes offline" desc="When one eero stops responding.">
              <Toggle checked={!!push.nodeOffline} disabled={busy === 'push'} label="eero offline alerts"
                onChange={(v) => run('push', async () => { await eeroMore.setPushAlerts({ networkOffline: !!push.networkOffline, nodeOffline: v }); await reloadAccount(); }, 'Alert setting saved.')} />
            </SettingRow>
            <SettingRow title="Product news emails" desc="eero's marketing and product update emails.">
              <Toggle checked={!!marketing} disabled={busy === 'consent'} label="Product news"
                onChange={(v) => run('consent', async () => { await eeroMore.setMarketingEmails(v); await reloadAccount(); }, 'Email preference saved.')} />
            </SettingRow>
          </Card>
        </div>

        <div className="ac-col">
          <Card title="Network alerts" icon={Bell} subtitle={alerts ? `${alertList.filter((k) => alerts[k]).length} of ${alertList.length} on · what eero tells you about this network` : 'What eero tells you about this network'}>
            {!alerts ? <Skeleton h={160} /> : alertList.map((k) => (
              <SettingRow key={k} title={ALERT_LABELS[k]?.[0] ?? k} desc={ALERT_LABELS[k]?.[1]}>
                <Toggle checked={!!alerts[k]} disabled={busy === `a:${k}`} label={k}
                  onChange={(v) => run(`a:${k}`, () => eeroMore.setNotificationSettings(nid!, { [k]: v }), 'Alert setting saved.')} />
              </SettingRow>
            ))}
          </Card>

          <Card title="Networks & subscription" icon={Wifi}>
            <div className="ac-list">
              {networks.map((n: any) => {
                const id = idFromUrl(n.url);
                return (
                  <div key={id} className="ac-list-row">
                    <span className="ac-net-ico"><Wifi size={15} /></span>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <b className="ellipsis">{n.nickname_label || n.name}</b>
                      <span>{n.nickname_label && n.nickname_label !== n.name ? `${n.name} · ` : ''}{n.created ? `Set up ${fmtDate(n.created)}` : 'eero network'}</span>
                    </div>
                    {id === nid ? <Badge tone="accent">Viewing</Badge> : <Button size="sm" variant="ghost" onClick={() => setNid(id)}>Open</Button>}
                  </div>
                );
              })}
              <div className="ac-list-row">
                <span className={plus ? 'ac-net-ico plus' : 'ac-net-ico'}><Crown size={15} /></span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <b>{plus ? `eero Plus${plus.tier ? ` · ${String(plus.tier).replace(/_/g, ' ').toLowerCase()}` : ''}` : 'No eero Plus subscription'}</b>
                  <span>
                    {plus
                      ? [plus.subscribed_since && `Member since ${fmtDate(plus.subscribed_since)}`, plus.next_billing_event_date && `renews ${fmtDate(plus.next_billing_event_date)}`, plus.interval && String(plus.interval).toLowerCase()].filter(Boolean).join(' · ') || 'Active'
                      : 'Usage history, content filters and ad blocking need eero Plus.'}
                  </span>
                </div>
                {plus && account.payment_failed && <Badge tone="bad">Payment failed</Badge>}
              </div>
            </div>
          </Card>
        </div>
      </div>

      <section className="card danger-card mt-16">
        <div className="danger-head"><ShieldAlert size={16} /><b>Danger zone</b></div>
        <SettingRow title="Delete account and data" desc="Permanently closes your eero account. Networks you own must be transferred or deleted first. This can’t be undone.">
          <Button variant="danger" icon={Trash2} onClick={() => setDeleteOpen(true)}>Delete account…</Button>
        </SettingRow>
      </section>

      <Modal open={!!verify} title={verify === 'email' ? 'Verify your new email' : 'Verify your new mobile number'} onClose={() => setVerify(null)}
        footer={<>
          <Button variant="ghost" onClick={() => setVerify(null)}>Later</Button>
          <Button variant="primary" disabled={code.replace(/\D/g, '').length < 4} loading={busy === 'verify'} onClick={async () => {
            const c = code.replace(/\D/g, '');
            if (await run('verify', () => (verify === 'email' ? eeroMore.verifyAccountEmail(c) : eeroMore.verifyAccountPhone(c)), 'Verified.')) { setVerify(null); reloadAccount(); }
          }}>Verify</Button>
        </>}>
        <Field label="Code from eero"><Input autoFocus inputMode="numeric" value={code} onChange={(e) => setCode(e.target.value)} placeholder="123456" /></Field>
      </Modal>

      <TypedConfirm open={deleteOpen} onClose={() => setDeleteOpen(false)} title="Delete your eero account?" word="DELETE"
        body="Your eero account and its data are permanently deleted, and you're signed out. Networks you own must be transferred or deleted first, and you lose access to networks shared with you."
        actionLabel="Delete my account" onConfirm={async () => { if (await run('delacct', () => eeroMore.deleteAccount(), 'Account deleted.')) signOut(); }} busy={busy === 'delacct'} />
    </div>
  );
}

/** A value shown as text, with an Edit button that swaps in an input and Save / Cancel. */
function EditRow({ label, value, badge, onSave, valid, busy, type, placeholder, hint }: {
  label: string; value: string; badge?: ReactNode; onSave(v: string): Promise<boolean>; valid(v: string): boolean; busy?: boolean; type?: string; placeholder?: string; hint?: string;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);
  useEffect(() => { if (!editing) setDraft(value); }, [value, editing]);
  const changed = draft.trim() !== value;
  const save = async () => { if (await onSave(draft)) setEditing(false); };
  return (
    <div className="ac-edit">
      <div className="ac-edit-label">{label}</div>
      {editing ? (
        <>
          <div className="row">
            <Input type={type} value={draft} placeholder={placeholder} autoFocus onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter' && changed && valid(draft)) save(); if (e.key === 'Escape') setEditing(false); }} />
            <Button variant="ghost" onClick={() => setEditing(false)}>Cancel</Button>
            <Button variant="primary" disabled={!changed || !valid(draft)} loading={busy} onClick={save}>Save</Button>
          </div>
          {hint && <div className="field-hint">{hint}</div>}
        </>
      ) : (
        <div className="ac-edit-view">
          <span className={value ? 'ellipsis' : 'ellipsis muted'}>{value || 'Not set'}</span>
          {badge}
          <Button size="sm" variant="ghost" icon={Pencil} onClick={() => setEditing(true)}>{value ? 'Edit' : 'Add'}</Button>
        </div>
      )}
    </div>
  );
}

/** A confirmation that needs a word (or a name) typed exactly. Used for irreversible actions. */
export function TypedConfirm({ open, onClose, title, body, word, actionLabel, onConfirm, busy }: {
  open: boolean; onClose(): void; title: string; body: ReactNode; word: string; actionLabel: string; onConfirm(): void; busy?: boolean;
}) {
  const [typed, setTyped] = useState('');
  useEffect(() => { if (open) setTyped(''); }, [open]);
  return (
    <Modal open={open} title={title} onClose={onClose} width={480}
      footer={<>
        <Button variant="ghost" onClick={onClose}>Cancel</Button>
        <Button variant="danger" disabled={typed !== word} loading={busy} onClick={onConfirm}>{actionLabel}</Button>
      </>}>
      <Notice tone="bad">{body}</Notice>
      <div className="mt-16"><Field label={`Type ${word} to confirm`}><Input value={typed} onChange={(e) => setTyped(e.target.value)} autoFocus /></Field></div>
    </Modal>
  );
}
