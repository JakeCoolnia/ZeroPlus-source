/**
 * Timed pause ("pause for an hour"), the page side. The page pauses with eero as usual, then
 * hands Zero+'s background process (electron/pause-timers.cjs) the request that resumes it, so it
 * resumes on time even with the window closed. In demo mode the timers live here instead.
 */
import { useEffect, useMemo, useState } from 'react';
import { bridge, deviceKey, getMode, idFromUrl, request, setPauseHook, unwrap, type PauseTimer } from './api';

export type { PauseTimer };

/** The durations offered everywhere pausing is. */
export const PAUSE_CHOICES: { id: string; label: string; short: string }[] = [
  { id: '30m', label: 'Pause for 30 minutes', short: '30 minutes' },
  { id: '1h', label: 'Pause for 1 hour', short: '1 hour' },
  { id: '2h', label: 'Pause for 2 hours', short: '2 hours' },
  { id: 'morning', label: 'Pause until 7 am', short: 'Until 7 am' },
];

/** When a choice ends. "Until 7 am" means the next 7 am (tomorrow if it's already past 7). */
export function untilFor(id: string, now = new Date()): number {
  const t = now.getTime();
  if (id === '30m') return t + 30 * 60_000;
  if (id === '1h') return t + 60 * 60_000;
  if (id === '2h') return t + 2 * 60 * 60_000;
  const m = new Date(now);
  m.setHours(7, 0, 0, 0);
  if (m.getTime() <= t + 60_000) m.setDate(m.getDate() + 1);
  return m.getTime();
}

/** The guest Wi-Fi timer's choices: how long the guest network stays on. */
export const GUEST_CHOICES: { id: string; short: string }[] = [
  { id: '1h', short: '1 hour' },
  { id: '2h', short: '2 hours' },
  { id: '4h', short: '4 hours' },
  { id: '8h', short: '8 hours' },
  { id: 'tomorrow', short: 'Until 10 am' },
];

/** When a guest choice ends. "Until 10 am" means the next 10 am that's at least 2 hours away. */
export function guestUntil(id: string, now = new Date()): number {
  const t = now.getTime();
  const hours = { '1h': 1, '2h': 2, '4h': 4, '8h': 8 }[id];
  if (hours) return t + hours * 3600_000;
  const m = new Date(now);
  m.setHours(10, 0, 0, 0);
  if (m.getTime() <= t + 2 * 3600_000) m.setDate(m.getDate() + 1);
  return m.getTime();
}

/** "42 min", "1 h 20 min" or "until 7:00 am": how long a timed pause has left. */
export function remainingLabel(until: number, now = Date.now(), ending = 'resuming…'): string {
  const ms = until - now;
  if (ms <= 60_000) return ending;
  const mins = Math.ceil(ms / 60_000);
  if (mins < 60) return `${mins} min left`;
  if (mins < 120) return `1 h ${mins - 60 ? `${mins - 60} min ` : ''}left`;
  const at = new Date(until);
  const time = at.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }).toLowerCase();
  return at.toDateString() === new Date(now).toDateString() ? `until ${time}` : `until ${time} tomorrow`;
}

const N = (nid: string) => `/2.2/networks/${nid}`;
export const deviceTimerKey = (d: any) => `device:${String(d?.mac ?? '').replace(/[^0-9a-f]/gi, '').toLowerCase()}`;
export const profileTimerKey = (p: any) => `profile:${idFromUrl(p?.url)}`;

/** The requests that resume a device or profile, in the order the page itself tries them. */
export function deviceTarget(nid: string, d: any, name: string) {
  const paths = [`/2.3/networks/${nid}/devices/${deviceKey(d)}`];
  if (typeof d?.url === 'string' && /^\/2\.\d\/networks\/\d+\/devices\/[^/]+$/.test(d.url)) paths.push(d.url);
  return { kind: 'device' as const, key: deviceTimerKey(d), name, paths };
}
export function profileTarget(nid: string, p: any) {
  return { kind: 'profile' as const, key: profileTimerKey(p), name: p?.name ?? 'Profile', paths: [p?.url || `${N(nid)}/profiles/${idFromUrl(p?.url)}`] };
}
export const guestTimerKey = (nid: string) => `guest:${nid}`;
/** The guest network's timer turns it off (PUT { enabled: false } to /guestnetwork). */
export function guestTarget(nid: string, name: string) {
  return { kind: 'guest' as const, key: guestTimerKey(nid), name: name || 'the guest network', paths: [`${N(nid)}/guestnetwork`] };
}

// ---------- demo timers (in this page only) ----------
let demoTimers: PauseTimer[] = [];
const listeners = new Set<(list: PauseTimer[]) => void>();
const emit = (list: PauseTimer[]) => { for (const l of listeners) l(list); };
let demoHandle: ReturnType<typeof setTimeout> | undefined;

async function fireDemo(now = Date.now()) {
  const due = demoTimers.filter((t) => t.until <= now);
  demoTimers = demoTimers.filter((t) => t.until > now);
  for (const t of due) {
    for (const p of t.paths) {
      try {
        if (t.kind === 'guest') await request('PUT', p, { enabled: false }, { form: true });
        else await request('PUT', p, { paused: false });
        break;
      } catch { /* try the next */ }
    }
  }
  if (due.length) { emit(demoTimers); window.dispatchEvent(new CustomEvent('zeroplus:pause-resumed', { detail: due })); }
  armDemo();
}
function armDemo() {
  clearTimeout(demoHandle);
  if (!demoTimers.length) return;
  demoHandle = setTimeout(() => fireDemo(), Math.max(0, Math.min(demoTimers[0].until - Date.now(), 60 * 60_000)));
}

const live = () => getMode() === 'live' && !!bridge?.pause;

export const pauseTimers = {
  async list(): Promise<PauseTimer[]> {
    return live() ? unwrap(bridge!.pause!.list()) : demoTimers;
  },
  async set(target: Omit<PauseTimer, 'until' | 'setAt'>, until: number): Promise<void> {
    if (live()) { await unwrap(bridge!.pause!.set({ ...target, until })); return; }
    demoTimers = [...demoTimers.filter((t) => t.key !== target.key), { ...target, until, setAt: Date.now() }].sort((a, b) => a.until - b.until);
    emit(demoTimers);
    armDemo();
  },
  async cancel(key: string): Promise<void> {
    if (live()) { await unwrap(bridge!.pause!.cancel(key)).catch(() => {}); return; }
    const before = demoTimers.length;
    demoTimers = demoTimers.filter((t) => t.key !== key);
    if (demoTimers.length !== before) { emit(demoTimers); armDemo(); }
  },
  subscribe(cb: (list: PauseTimer[]) => void): () => void {
    listeners.add(cb);
    const off = bridge?.pause?.onChange((list) => { if (live()) cb(list); });
    return () => { listeners.delete(cb); off?.(); };
  },
  /** Demo/test only: run any demo timers due by `now` (lets tests skip ahead). */
  fireDemoNow: (now?: number) => fireDemo(now),
  /** Leaving demo mode drops its timers. */
  resetDemo() { demoTimers = []; clearTimeout(demoHandle); emit(demoTimers); },
};

// Resuming or pausing indefinitely (anywhere in Zero+) ends that item's timer.
setPauseHook((key) => { pauseTimers.cancel(key).catch(() => {}); });

// Tests skip a demo timer ahead with this (it only ever touches demo timers).
if (typeof window !== 'undefined') (window as any).__zeroplusPause = { fireDemoNow: (now?: number) => fireDemo(now ?? Date.now() + 7 * 24 * 3600_000) };

/** Timers by key, kept current; re-renders every 30 s so countdowns tick. */
export function usePauseTimers(): Map<string, PauseTimer> {
  const [list, setList] = useState<PauseTimer[]>([]);
  const [, tick] = useState(0);
  useEffect(() => {
    let alive = true;
    pauseTimers.list().then((l) => { if (alive) setList(l); }).catch(() => {});
    const off = pauseTimers.subscribe((l) => setList([...l]));
    return () => { alive = false; off(); };
  }, []);
  // Countdowns tick only while something is on a timer (no needless re-renders otherwise).
  useEffect(() => {
    if (!list.length) return;
    const t = setInterval(() => tick((n) => n + 1), 30_000);
    return () => clearInterval(t);
  }, [list.length]);
  return useMemo(() => new Map(list.map((t) => [t.key, t])), [list]);
}
