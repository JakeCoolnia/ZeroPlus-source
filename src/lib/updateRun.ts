/**
 * eeroOS update progress, the page side. In the desktop app the background process follows the
 * update (electron/update-watch.cjs) and this just shows what it reports. In demo mode (and the
 * browser preview) the same steps are followed here, against the demo network.
 */
import { useEffect, useState } from 'react';
import { bridge, eero, getMode, unwrap, type UpdatePhase, type UpdateRun } from './api';

export type { UpdateRun, UpdatePhase };

export const shortVer = (v?: string | null) => (v ? String(v).replace(/^v/, '').split('-')[0] : '');
const idOf = (e: any) => String(e?.url ?? '').split('/').filter(Boolean).pop() || String(e?.serial ?? '');
const online = (e: any) => !!e && e.heartbeat_ok !== false && e.status !== 'red' && (!e.state || /^online$/i.test(String(e.state)));
const median = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : null; };

/** How long this network's recent updates took, in seconds (eero keeps each eero's history). */
export function pastDurations(history: any[] | null | undefined): { typical: number; min: number; max: number } | null {
  const secs = (Array.isArray(history) ? history : [])
    .filter((h) => (h?.status ?? h?.update_status) === 'completed' && Number(h.duration_seconds) > 60 && Number(h.duration_seconds) < 4 * 3600)
    .map((h) => Number(h.duration_seconds)).slice(0, 10);
  if (!secs.length) return null;
  return { typical: median(secs)!, min: Math.min(...secs), max: Math.max(...secs) };
}

/** One eero's step, from what eero reports: online on the old version, offline, or on the new one. */
export function phaseOf(e: any, target: string | null): UpdatePhase {
  if (!online(e)) return 'restarting';
  return shortVer(e.os_version ?? e.os) === shortVer(target) ? 'updated' : 'installing';
}

/** "about 9 min", "about 1 h 5 min". */
export const minutesLabel = (secs: number) => {
  const m = Math.max(1, Math.round(secs / 60));
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`;
};

/** Overall progress (0–100), the time left and whether it's running long. */
export function progressOf(run: UpdateRun, now: number): { pct: number; leftSecs: number; late: boolean } {
  if (run.finishedAt) return { pct: 100, leftSecs: 0, late: false };
  const elapsed = Math.max(0, (now - run.startedAt) / 1000);
  const expected = Math.max(60, run.expectedSecs || 600);
  const n = Math.max(1, run.eeros.length);
  const updated = run.eeros.filter((e) => e.phase === 'updated').length;
  const restarting = run.eeros.filter((e) => e.phase === 'restarting').length;
  const byTime = Math.min(0.92, elapsed / expected);
  const bySteps = (updated + restarting * 0.6) / n * 0.97;
  return { pct: Math.round(Math.max(2, Math.min(97, Math.max(byTime, bySteps) * 100))), leftSecs: Math.max(0, Math.round(expected - elapsed)), late: elapsed > expected * 1.15 };
}

/** What Zero+ says when an update ends (the desktop notification says the same). */
export function finishedMessage(run: UpdateRun): { title: string; body: string } {
  const ver = shortVer(run.target) || 'the new version';
  const n = run.eeros.length;
  if (run.result === 'done') return { title: 'eeroOS update finished', body: `${n === 1 ? 'Your eero is' : n === 2 ? 'Both eeros are' : `All ${n} eeros are`} on ${ver}. It took ${minutesLabel(run.tookSecs ?? 60)}.` };
  const left = run.eeros.filter((e) => e.phase !== 'updated').map((e) => e.name);
  const who = left.length === 1 ? left[0] : left.length === 2 ? `${left[0]} and ${left[1]}` : `${left.length} eeros`;
  return { title: 'eeroOS update didn’t finish', body: `${who} didn’t update to ${ver}. Restart ${left.length === 1 ? 'it' : 'them'} from the eeros page and eero will try again.` };
}

export const PHASE_LABEL: Record<UpdatePhase, string> = {
  installing: 'Downloading and installing',
  restarting: 'Restarting',
  updated: 'Back on the new version',
  stuck: 'Didn’t update',
};

// ---------- the demo follower (this page only) ----------
let demoRun: UpdateRun | null = null;
let demoTimer: ReturnType<typeof setTimeout> | undefined;
let demoBusy = false;
const listeners = new Set<(r: UpdateRun | null) => void>();
const emit = () => { const r = demoRun ? structuredClone(demoRun) : null; for (const l of listeners) l(r); };
const live = () => getMode() === 'live' && !!bridge?.updateRun;
const demoNow = async () => (await import('./demo')).demoClock();

async function demoBegin(nid: string) {
  if (demoRun && !demoRun.finishedAt) return;
  const [u, eeros]: [any, any[]] = await Promise.all([eero.updates(nid), eero.eeros(nid)]);
  const target = u?.target_firmware ?? u?.update_to_firmware ?? null;
  const gw = eeros.find((e) => e.gateway) ?? eeros[0];
  const past = gw ? pastDurations(await eero.firmwareHistory(gw).catch(() => [])) : null;
  const d = await import('./demo');
  const now = d.demoClock();
  demoRun = {
    nid, source: 'zeroplus', target, startedAt: Date.parse(u?.last_update_started ?? '') || now,
    // A demo update is quick (a minute and a half), so its estimate is too.
    expectedSecs: d.demoUpdateSecs(), past,
    eeros: eeros.map((e) => ({ id: idOf(e), name: String(e.location || e.model || 'eero'), model: String(e.model ?? ''), gateway: !!e.gateway, from: e.os_version ?? null, phase: phaseOf(e, target), since: now })),
    unreachable: false, polledAt: now, finishedAt: null, result: null, tookSecs: null, demo: true,
  };
  emit();
  armDemo(1500);
}

function armDemo(ms = 2000) {
  clearTimeout(demoTimer);
  if (!demoRun || demoRun.finishedAt) return;
  demoTimer = setTimeout(() => { demoPoll().catch(() => {}); }, ms);
}

async function demoPoll() {
  const r = demoRun;
  if (!r || r.finishedAt || demoBusy) return;
  demoBusy = true;
  try {
    const [u, eeros]: [any, any[]] = await Promise.all([eero.updates(r.nid), eero.eeros(r.nid)]);
    const now = await demoNow();
    if (demoRun !== r) return;
    r.polledAt = now;
    for (const e of r.eeros) {
      const p = phaseOf(eeros.find((x) => idOf(x) === e.id), r.target);
      if (p !== e.phase) { e.phase = p; e.since = now; }
      e.version = eeros.find((x) => idOf(x) === e.id)?.os_version ?? e.version;
    }
    const elapsed = now - r.startedAt;
    const done = r.eeros.every((e) => e.phase === 'updated');
    // eero's list of eeros that didn't finish counts only when it's for this update.
    const lu = u?.last_user_update;
    const incomplete = Date.parse(lu?.last_update_started ?? '') >= r.startedAt - 60_000 ? (lu?.incomplete_eeros ?? []).length + (lu?.unresponsive_eeros ?? []).length : 0;
    const gaveUp = incomplete > 0 && !r.eeros.some((e) => e.phase === 'restarting');
    const timedOut = elapsed > Math.max(25 * 60_000, r.expectedSecs * 2500);
    if (done || gaveUp || timedOut) {
      r.finishedAt = now;
      r.result = done ? 'done' : 'partial';
      r.tookSecs = Math.max(1, Math.round(elapsed / 1000));
      if (!done) for (const e of r.eeros) if (e.phase !== 'updated') e.phase = 'stuck';
      window.dispatchEvent(new CustomEvent('zeroplus:update-finished', { detail: structuredClone(r) }));
    }
    emit();
    armDemo();
  } finally { demoBusy = false; }
}

export const updateRun = {
  async get(): Promise<UpdateRun | null> {
    return live() ? unwrap(bridge!.updateRun!.get()) : demoRun ? structuredClone(demoRun) : null;
  },
  /** Start following an update this page just started. */
  async begin(nid: string): Promise<void> {
    if (live()) { await unwrap(bridge!.updateRun!.begin(nid)); return; }
    await demoBegin(nid);
  },
  async dismiss(): Promise<void> {
    if (live()) { await unwrap(bridge!.updateRun!.dismiss()); return; }
    if (demoRun?.finishedAt) { demoRun = null; emit(); }
  },
  subscribe(cb: (r: UpdateRun | null) => void): () => void {
    listeners.add(cb);
    const off = bridge?.updateRun?.onChange((r) => { if (live()) cb(r); });
    return () => { listeners.delete(cb); off?.(); };
  },
  /** Leaving demo mode drops its update. */
  resetDemo() { demoRun = null; clearTimeout(demoTimer); emit(); },
};

// Tests act out a demo update with this (demo only: it never touches a real network).
if (typeof window !== 'undefined') {
  (window as any).__zeroplusUpdate = {
    async advance(ms: number) { if (live()) return; (await import('./demo')).advanceDemoClock(ms); await demoPoll(); },
    async setStuck(index: number | null) { if (live()) return; (await import('./demo')).demoUpdateOptions({ stuck: index }); },
    state: () => (demoRun ? structuredClone(demoRun) : null),
  };
}

/** The update being followed (or its result until dismissed), kept current; ticks while it runs. */
export function useUpdateRun(): { run: UpdateRun | null; now: number } {
  const [run, setRun] = useState<UpdateRun | null>(null);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    let alive = true;
    updateRun.get().then((r) => { if (alive) setRun(r); }).catch(() => {});
    const off = updateRun.subscribe((r) => setRun(r));
    return () => { alive = false; off(); };
  }, []);
  const running = !!run && !run.finishedAt;
  useEffect(() => {
    if (!running) return;
    const tickNow = async () => setNow(live() ? Date.now() : await demoNow());
    tickNow();
    const t = setInterval(tickNow, 5_000);
    return () => clearInterval(t);
  }, [running, run?.polledAt]);
  return { run, now };
}
