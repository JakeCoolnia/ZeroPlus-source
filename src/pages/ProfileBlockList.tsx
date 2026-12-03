import { useEffect, useMemo, useRef, useState } from 'react';
import { Ban, CircleCheck, ClipboardCopy, Download, FileUp, ListPlus, Search, Square, Trash2 } from 'lucide-react';
import { useApp } from '../state';
import { appApi, eeroMore } from '../lib/api';
import { ApiError } from '../lib/errors';
import { invalidate } from '../lib/query';
import { parseDomains } from '../lib/domains';
import { Badge, Button, Empty, Input, Meter, Modal, Notice, Segmented } from '../components/ui';

/** eero allows roughly 100 requests a minute; one domain per request. */
const PACE_MS = 700;
export type ListKind = 'blocked' | 'allowed';
export const domainsOf = (p: any, kind: ListKind): string[] =>
  p?.premium_dns?.advanced_content_filters?.[kind === 'blocked' ? 'blocked_list' : 'allowed_list'] ?? [];

const COPY: Record<ListKind, { title: string; verb: string; done: string; undo: string; undone: string; empty: string; emptyBody: string; hint: string }> = {
  blocked: {
    title: 'Block list', verb: 'Block', done: 'Blocked', undo: 'Unblock', undone: 'Unblocked', empty: 'Nothing blocked yet',
    emptyBody: 'Add domains to stop the devices in this profile from reaching them.',
    hint: 'Devices in this profile can’t reach these domains.',
  },
  allowed: {
    title: 'Allow list', verb: 'Allow', done: 'Allowed', undo: 'Remove', undone: 'Removed', empty: 'Nothing allowed yet',
    emptyBody: 'Add domains these devices should always reach, even when a content filter or ad blocking would stop them.',
    hint: 'Devices in this profile can always reach these domains, even if a filter would block them.',
  },
};

interface Job { kind: 'add' | 'remove'; list: ListKind; total: number; done: number; failed: { domain: string; error: string }[]; running: boolean; stopped: boolean }

export default function ProfileBlockList({ profile, profiles, onClose, initialList = 'blocked' }: { profile: any; profiles: any[]; onClose(): void; initialList?: ListKind }) {
  const { nid, toast } = useApp();
  const [list, setList] = useState<ListKind>(initialList);
  const [tab, setTab] = useState<'list' | 'add'>(domainsOf(profile, initialList).length ? 'list' : 'add');
  const [q, setQ] = useState('');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [text, setText] = useState('');
  const [targets, setTargets] = useState<Set<string>>(new Set([profile.url]));
  const [job, setJob] = useState<Job | null>(null);
  const stopRef = useRef(false);
  // Closing the page mid-job stops it after the current domain instead of carrying on unseen.
  useEffect(() => () => { stopRef.current = true; }, []);
  const fileRef = useRef<HTMLInputElement>(null);
  const c = COPY[list];
  const other: ListKind = list === 'blocked' ? 'allowed' : 'blocked';

  const current = domainsOf(profile, list);
  const filtered = useMemo(() => { const t = q.trim().toLowerCase(); return [...current].sort().filter((d) => !t || d.includes(t)); }, [current, q]);
  const parsed = useMemo(() => parseDomains(text), [text]);
  const targetProfiles = profiles.filter((p) => targets.has(p.url));
  // A domain is skipped only if every chosen profile already has it on this list.
  const onEvery = (d: string) => targetProfiles.length > 0 && targetProfiles.every((p) => domainsOf(p, list).includes(d));
  const toAdd = parsed.valid.filter((d) => !onEvery(d));
  const already = parsed.valid.length - toAdd.length;
  // Domains that are also on the opposite list for a chosen profile (eero's precedence is unclear, so flag them).
  const conflicts = toAdd.filter((d) => targetProfiles.some((p) => domainsOf(p, other).includes(d)));

  const switchList = (k: ListKind) => {
    if (job?.running) return;
    setList(k); setSelected(new Set()); setQ(''); setJob(null);
    setTab(domainsOf(profile, k).length ? 'list' : 'add');
  };

  const runJob = async (kind: 'add' | 'remove', domains: string[], profileUrls: string[]) => {
    stopRef.current = false;
    const forList = list;
    const send = forList === 'blocked' ? eeroMore.setProfileDomainBlocked : eeroMore.setProfileDomainAllowed;
    const state: Job = { kind, list: forList, total: domains.length, done: 0, failed: [], running: true, stopped: false };
    setJob({ ...state });
    for (const domain of domains) {
      if (stopRef.current) { state.stopped = true; break; }
      let attempt = 0;
      for (;;) {
        try {
          await send(nid!, domain, profileUrls, kind === 'remove');
          break;
        } catch (e: any) {
          // eero rate limit: wait and retry once.
          if (e instanceof ApiError && e.status === 429 && attempt === 0) { attempt++; await new Promise((r) => setTimeout(r, 15_000)); continue; }
          state.failed.push({ domain, error: e?.message ?? 'Failed' });
          break;
        }
      }
      state.done++;
      setJob({ ...state, failed: [...state.failed] });
      await new Promise((r) => setTimeout(r, PACE_MS));
    }
    state.running = false;
    setJob({ ...state, failed: [...state.failed] });
    await invalidate(`net:${nid}`);
    const ok = state.done - state.failed.length;
    const cc = COPY[forList];
    toast(`${kind === 'add' ? cc.done : cc.undone} ${ok} domain${ok === 1 ? '' : 's'}${state.failed.length ? `, ${state.failed.length} failed` : ''}${state.stopped ? ' (stopped)' : ''}.`, state.failed.length ? 'bad' : 'good');
    if (kind === 'add' && !state.failed.length && !state.stopped) setText('');
    if (kind === 'remove') setSelected(new Set());
  };

  const loadFile = async (f: File | undefined) => {
    if (!f) return;
    if (f.size > 5_000_000) return toast('That file is over 5 MB. Split it into smaller lists.', 'bad');
    const content = await f.text();
    setText((t) => (t.trim() ? `${t.trim()}\n${content}` : content));
  };
  const exportList = () => {
    const blob = new Blob([[...current].sort().join('\n') + '\n'], { type: 'text/plain' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${profile.name.replace(/[^\w-]+/g, '_')}-${list === 'blocked' ? 'blocklist' : 'allowlist'}.txt`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  };
  const minutes = (n: number) => Math.max(1, Math.round((n * (PACE_MS + 300)) / 60000));
  const busy = !!job?.running;
  const Icon = list === 'blocked' ? Ban : CircleCheck;

  return (
    <Modal open width={680} onClose={() => !busy && onClose()}
      title={<span className="row"><Icon size={16} />Domain lists · {profile.name}</span>}
      footer={busy ? (
        <Button variant="danger" icon={Square} onClick={() => { stopRef.current = true; }}>Stop after this domain</Button>
      ) : tab === 'add' ? (
        <>
          <Button variant="ghost" onClick={onClose}>Close</Button>
          <Button variant="primary" icon={ListPlus} disabled={!toAdd.length || !targets.size} onClick={() => runJob('add', toAdd, [...targets])}>
            {c.verb} {toAdd.length || ''} domain{toAdd.length === 1 ? '' : 's'}{targets.size > 1 ? ` on ${targets.size} profiles` : ''}
          </Button>
        </>
      ) : (
        <>
          <Button variant="ghost" onClick={onClose}>Close</Button>
          <Button variant="danger" icon={Trash2} disabled={!selected.size} onClick={() => runJob('remove', [...selected], [profile.url])}>{c.undo} {selected.size || ''} selected</Button>
        </>
      )}>
      <Segmented<ListKind> value={list} onChange={switchList} options={[
        { value: 'blocked', label: 'Block list', count: domainsOf(profile, 'blocked').length },
        { value: 'allowed', label: 'Allow list', count: domainsOf(profile, 'allowed').length },
      ]} />
      <p className="muted" style={{ fontSize: 12.5, margin: '8px 0 14px' }}>{c.hint}</p>

      {job && (
        <div className="notice notice-info" style={{ marginBottom: 14, display: 'block' }}>
          <div className="row-between" style={{ marginBottom: 8 }}>
            <strong>{job.running ? `${job.kind === 'add' ? COPY[job.list].verb : COPY[job.list].undo}ing domains…`.replace('eing', 'ing') : job.stopped ? 'Stopped' : 'Done'}</strong>
            <span className="mono">{job.done} / {job.total}{job.failed.length ? ` · ${job.failed.length} failed` : ''}</span>
          </div>
          <Meter value={(job.done / Math.max(1, job.total)) * 100} tone={job.failed.length ? 'warn' : 'good'} />
          {job.failed.length > 0 && !job.running && (
            <details style={{ marginTop: 8 }}>
              <summary style={{ cursor: 'pointer' }}>Failed domains</summary>
              <div className="code mt-8" style={{ maxHeight: 140, overflowY: 'auto' }}>{job.failed.map((f) => `${f.domain} — ${f.error}`).join('\n')}</div>
              <Button size="sm" className="mt-8" onClick={() => { setText(job.failed.map((f) => f.domain).join('\n')); setTab('add'); setJob(null); }}>Retry failed</Button>
            </details>
          )}
        </div>
      )}

      <Segmented<'list' | 'add'> value={tab} onChange={(v) => !busy && setTab(v)} options={[{ value: 'list', label: `${list === 'blocked' ? 'Blocked' : 'Allowed'} (${current.length})` }, { value: 'add', label: 'Add domains' }]} />

      {tab === 'list' ? (
        <div className="mt-16">
          {!current.length ? <Empty icon={Icon} title={c.empty}>{c.emptyBody}</Empty> : (
            <>
              <div className="row" style={{ marginBottom: 10 }}>
                <div className="search" style={{ flex: 1 }}><Search size={15} /><Input placeholder={`Search ${list} domains`} value={q} onChange={(e) => setQ(e.target.value)} /></div>
                <Button size="sm" icon={ClipboardCopy} onClick={async () => { await appApi.copy([...current].sort().join('\n')); toast(`${c.title} copied.`, 'good'); }}>Copy</Button>
                <Button size="sm" icon={Download} onClick={exportList}>Export</Button>
              </div>
              <label className="check" style={{ margin: '0 0 8px' }}>
                <input type="checkbox" disabled={busy} checked={filtered.length > 0 && filtered.every((d) => selected.has(d))}
                  onChange={(e) => setSelected((s) => { const n = new Set(s); filtered.forEach((d) => (e.target.checked ? n.add(d) : n.delete(d))); return n; })} />
                Select {q ? 'matching' : 'all'} ({filtered.length})
              </label>
              <div className="pick-list" style={{ maxHeight: 320 }}>
                {filtered.slice(0, 1000).map((d) => (
                  <label key={d} className="pick-item">
                    <input type="checkbox" disabled={busy} checked={selected.has(d)} onChange={() => setSelected((s) => { const n = new Set(s); if (n.has(d)) n.delete(d); else n.add(d); return n; })} />
                    <span className="mono" style={{ fontSize: 12.5 }}>{d}</span>
                    {domainsOf(profile, other).includes(d) && <Badge tone="warn">also {other}</Badge>}
                  </label>
                ))}
              </div>
              {filtered.length > 1000 && <p className="muted" style={{ fontSize: 12 }}>Showing the first 1,000 of {filtered.length}. Search to narrow it down.</p>}
            </>
          )}
        </div>
      ) : (
        <div className="mt-16">
          <div className="row-between" style={{ marginBottom: 6 }}>
            <span className="field-label">Domains to {c.verb.toLowerCase()}</span>
            <span className="row">
              <input ref={fileRef} type="file" accept=".txt,.csv,.list,.hosts,text/plain" style={{ display: 'none' }} onChange={(e) => { loadFile(e.target.files?.[0]); e.target.value = ''; }} />
              <Button size="sm" icon={FileUp} disabled={busy} onClick={() => fileRef.current?.click()}>Load file…</Button>
            </span>
          </div>
          <textarea className="input mono" disabled={busy} value={text} onChange={(e) => setText(e.target.value)} spellCheck={false}
            placeholder={list === 'blocked'
              ? 'One per line, or comma separated. Hosts files and URLs work too:\nads.example.com\n0.0.0.0 tracker.example.net\nhttps://telemetry.example.org/collect'
              : 'One per line, or comma separated:\nschool.example.edu\nhttps://homework.example.com/login'}
            style={{ height: 180, padding: 12, resize: 'vertical', fontSize: 12.5 }} />

          <div className="row mt-8" style={{ flexWrap: 'wrap', gap: 8 }}>
            <Badge tone="good">{toAdd.length} new</Badge>
            {already > 0 && <Badge>{already} already {list}</Badge>}
            {parsed.duplicates > 0 && <Badge>{parsed.duplicates} duplicates removed</Badge>}
            {parsed.invalid.length > 0 && <Badge tone="warn" title={parsed.invalid.slice(0, 20).join('\n')}>{parsed.invalid.length} not valid domains</Badge>}
            {conflicts.length > 0 && <Badge tone="warn" title={conflicts.slice(0, 20).join('\n')}>{conflicts.length} also on the {other === 'blocked' ? 'block' : 'allow'} list</Badge>}
          </div>
          {parsed.invalid.length > 0 && <p className="muted" style={{ fontSize: 12, marginTop: 6 }}>Skipped: {parsed.invalid.slice(0, 6).join(', ')}{parsed.invalid.length > 6 ? '…' : ''}</p>}
          {conflicts.length > 0 && (
            <p className="muted" style={{ fontSize: 12, marginTop: 6 }}>
              {conflicts.slice(0, 4).join(', ')}{conflicts.length > 4 ? '…' : ''} {conflicts.length === 1 ? 'is' : 'are'} already on this profile’s {other === 'blocked' ? 'block' : 'allow'} list. Remove {conflicts.length === 1 ? 'it' : 'them'} there to avoid mixed results.
            </p>
          )}

          {profiles.length > 1 && (
            <div className="field mt-16">
              <span className="field-label">{c.verb} on these profiles</span>
              <div className="row" style={{ flexWrap: 'wrap' }}>
                {profiles.map((p) => (
                  <Button key={p.url} size="sm" variant={targets.has(p.url) ? 'primary' : 'secondary'} disabled={busy}
                    onClick={() => setTargets((s) => { const n = new Set(s); if (n.has(p.url)) n.delete(p.url); else n.add(p.url); return n; })}>{p.name}</Button>
                ))}
              </div>
            </div>
          )}
          {toAdd.length > 0 && (
            <div className="mt-16"><Notice tone="info">
              eero takes one domain at a time, so Zero+ sends them one by one (about {minutes(toAdd.length)} minute{minutes(toAdd.length) === 1 ? '' : 's'} for {toAdd.length}). Keep this window open; you can stop at any point.
            </Notice></div>
          )}
        </div>
      )}
    </Modal>
  );
}
