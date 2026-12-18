import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { appApi, auth, bridge, eero, eeroMore, idFromUrl, list, setMode, getMode, withSharedData, type Prefs } from './lib/api';
import { pauseTimers } from './lib/pauseTimers';
import { finishedMessage, updateRun } from './lib/updateRun';
import { clearCache, clearSavedData, invalidate, useQuery } from './lib/query';
import { resetDemo } from './lib/demo';
import { applyTheme, onSystemThemeChange } from './lib/theme';
import { resetNotes } from './lib/notes';
import { requestFocus } from './lib/focus';

export type AuthState = 'loading' | 'signedOut' | 'signedIn';
export interface ToastAction { label: string; run(): void }
export interface Toast { id: number; text: string; tone: 'good' | 'bad' | 'info'; action?: ToastAction }
export interface ConfirmOptions { title: string; body?: ReactNode; confirmLabel?: string; danger?: boolean }

const DEFAULT_PREFS: Prefs = {
  autoCheckUpdates: true, autoDownloadUpdates: true, updateChannel: 'stable', refreshInterval: 60,
  accent: 'blue', theme: 'dark', accentCustom: '', lastSeenVersion: '', confirmDangerous: true, lastNetworkId: null, planDown: 0, planUp: 0, planName: '',
  keepInTray: true, startAtLogin: false, alertsEnabled: true, alertInternet: true, alertEeroOffline: true, alertNewDevice: true,
  alertPresence: true, alertDataCap: true, alertSlowSpeed: true, slowSpeedPct: 50, alertEeroUpdate: true, weeklySummary: true, watched: [], alertDeviceData: true, dataAlerts: [], capGB: 0, capResetDay: 1,
  quietHours: false, quietStart: '22:00', quietEnd: '07:00', quietAllowInternet: true, speedSchedule: 0, restartDay: 'off', restartTime: '04:00',
  historyDays: 90, hardwareAcceleration: true, trayClick: 'quick', gpuAutoDisabledAt: '',
};

interface Ctx {
  mode: 'live' | 'demo';
  auth: AuthState;
  account: any;
  networks: any[];
  nid: string | null;
  setNid(id: string): void;
  page: string;
  go(page: string): void;
  enterDemo(): Promise<void>;
  onSignedIn(): Promise<void>;
  signOut(): Promise<void>;
  toast(text: string, tone?: Toast['tone'], action?: ToastAction): void;
  confirm(o: ConfirmOptions): Promise<boolean>;
  prefs: Prefs;
  updatePrefs(p: Partial<Prefs>): Promise<void>;
  speedtest: { running: boolean; run(): Promise<void> };
  refreshAll(): Promise<void>;
  reloadAccount(): Promise<void>;
}

/**
 * Fast-changing UI state (toasts, the open confirm dialog, the last refresh time) lives in
 * its own context, so showing a toast doesn't re-render every page that reads useApp().
 */
interface UiCtx {
  toasts: Toast[];
  dismissToast(id: number): void;
  confirmState: (ConfirmOptions & { resolve(v: boolean): void }) | null;
  lastRefresh: number;
}

const AppContext = createContext<Ctx>(null as any);
const UiContext = createContext<UiCtx>(null as any);
export const useApp = () => useContext(AppContext);
export const useUi = () => useContext(UiContext);

/**
 * Where an alert points: a page ("devices"), or a page and something to select on it
 * ("devices~aa:bb:cc:dd:ee:ff" opens that device's panel). Returns the page, or null.
 */
const TARGET_RE = /^([a-z-]+)(?:~([0-9a-f:.-]{12,17}))?$/i;
export function openTarget(target: string): string | null {
  const m = TARGET_RE.exec(decodeURIComponent(target));
  if (!m) return null;
  if (m[2]) requestFocus(m[1], m[2]);
  return m[1];
}

const readPage = () => {
  // Opened from an alert: the page comes in the address (#devices), once.
  const page = openTarget(location.hash.replace('#', ''));
  if (page) { history.replaceState(null, '', location.pathname + location.search); return page; }
  try { return localStorage.getItem('meshdeck.page') || 'overview'; } catch { return 'overview'; }
};

export function AppProvider({ children }: { children: ReactNode }) {
  const [authState, setAuth] = useState<AuthState>('loading');
  const [mode, setModeState] = useState<'live' | 'demo'>('live');
  const [account, setAccount] = useState<any>(null);
  const [nid, setNidState] = useState<string | null>(null);
  const [page, setPage] = useState(readPage);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [confirmState, setConfirmState] = useState<UiCtx['confirmState']>(null);
  const [prefs, setPrefs] = useState<Prefs>(DEFAULT_PREFS);
  const [speedRunning, setSpeedRunning] = useState(false);
  const [lastRefresh, setLastRefresh] = useState(Date.now());
  const toastId = useRef(0);

  const networks = useMemo(() => list(account?.networks), [account]);

  const toast = useCallback((text: string, tone: Toast['tone'] = 'info', action?: ToastAction) => {
    const id = ++toastId.current;
    setToasts((t) => [...t.slice(-3), { id, text, tone, action }]);
    // Toasts with an Undo button stay a little longer, so there's time to click it.
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), tone === 'bad' ? 7000 : action ? 7000 : 3800);
  }, []);
  const dismissToast = useCallback((id: number) => setToasts((t) => t.filter((x) => x.id !== id)), []);

  // Only one confirm dialog at a time: a newer one cancels the one it replaces, so the
  // earlier caller isn't left waiting forever.
  const confirmRef = useRef<((v: boolean) => void) | null>(null);
  const confirm = useCallback(
    (o: ConfirmOptions) => new Promise<boolean>((resolve) => {
      confirmRef.current?.(false);
      confirmRef.current = resolve;
      setConfirmState({ ...o, resolve });
    }),
    [],
  );

  const go = useCallback((p: string) => {
    setPage(p);
    try { localStorage.setItem('meshdeck.page', p); } catch { /* storage unavailable */ }
  }, []);

  const loadAccount = useCallback(async (preferredNid?: string | null) => {
    const acct = await eero.account();
    const nets = list(acct?.networks);
    const ids = nets.map((n) => idFromUrl(n.url));
    setAccount(acct);
    setNidState(preferredNid && ids.includes(preferredNid) ? preferredNid : ids[0] ?? null);
    setAuth('signedIn');
  }, []);

  // Boot: load prefs, then check for a saved session.
  useEffect(() => {
    (async () => {
      let p = DEFAULT_PREFS;
      try {
        const saved = await appApi.getPrefs();
        if (saved) p = { ...DEFAULT_PREFS, ...saved };
      } catch { /* ignore */ }
      setPrefs(p);
      if (!bridge) return setAuth('signedOut');
      try {
        const s = await auth.status();
        if (!s.signedIn) return setAuth('signedOut');
        setMode('live');
        setModeState('live');
        await loadAccount(p.lastNetworkId);
      } catch {
        setAuth('signedOut');
      }
    })();
  }, [loadAccount]);

  // A timed pause ended (Zero+ resumed something): show it straight away.
  useEffect(() => {
    let count = -1;
    pauseTimers.list().then((l) => { if (count < 0) count = l.length; }).catch(() => {});
    return pauseTimers.subscribe((timers) => {
      if (count >= 0 && timers.length < count && nid) invalidate(`net:${nid}`);
      count = timers.length;
    });
  }, [nid]);

  // Settings Zero+ changes by itself (graphics acceleration after a graphics crash).
  useEffect(() => bridge?.app.onPrefsChanged?.((p) => setPrefs({ ...DEFAULT_PREFS, ...p })), []);

  // Theme and accent. "Match Windows" follows the system setting live.
  useEffect(() => {
    applyTheme(prefs.theme, prefs.accent, prefs.accentCustom);
    if (prefs.theme !== 'system') return;
    return onSystemThemeChange(() => applyTheme(prefs.theme, prefs.accent, prefs.accentCustom));
  }, [prefs.theme, prefs.accent, prefs.accentCustom]);

  // Clicking a desktop notification opens the page it's about.
  // oxlint-disable-next-line react-hooks/exhaustive-deps -- go() is stable (useCallback with no deps)
  useEffect(() => bridge?.app.onNavigate((p) => { const to = openTarget(p); if (to) go(to); }), []);

  const signOut = useCallback(async () => {
    if (getMode() === 'live' && bridge) {
      try { await auth.logout(); } catch { /* ignore */ }
    }
    resetDemo();
    pauseTimers.resetDemo();
    updateRun.resetDemo();
    clearCache();
    clearSavedData();
    resetNotes();
    setAccount(null);
    setNidState(null);
    setAuth('signedOut');
  }, []);

  // Several requests can fail with 401 at once; sign out (and say so) only once.
  const authRef = useRef(authState);
  authRef.current = authState;
  useEffect(() => {
    const onExpired = () => {
      if (authRef.current !== 'signedIn') return;
      authRef.current = 'signedOut';
      toast('Your eero session expired. Please sign in again.', 'bad');
      signOut();
    };
    window.addEventListener('meshdeck:auth-expired', onExpired);
    return () => window.removeEventListener('meshdeck:auth-expired', onExpired);
  }, [signOut, toast]);

  const enterDemo = useCallback(async () => {
    setMode('demo');
    setModeState('demo');
    resetDemo();
    updateRun.resetDemo();
    clearCache();
    resetNotes();
    await loadAccount();
  }, [loadAccount]);

  const onSignedIn = useCallback(async () => {
    setMode('live');
    setModeState('live');
    clearCache();
    resetNotes();
    await loadAccount(prefs.lastNetworkId);
  }, [loadAccount, prefs.lastNetworkId]);

  const updatePrefs = useCallback(async (patch: Partial<Prefs>) => {
    setPrefs((p) => ({ ...p, ...patch }));
    try {
      const saved = await appApi.setPrefs(patch);
      if (saved) setPrefs({ ...DEFAULT_PREFS, ...saved });
    } catch { /* keep local */ }
  }, []);

  const setNid = useCallback((id: string) => {
    setNidState(id);
    updatePrefs({ lastNetworkId: id });
  }, [updatePrefs]);

  const refreshAll = useCallback(async () => {
    if (!nid) return;
    await invalidate(`net:${nid}`);
    setLastRefresh(Date.now());
  }, [nid]);

  // Background refresh
  useEffect(() => {
    if (authState !== 'signedIn' || !nid || !prefs.refreshInterval) return;
    const t = setInterval(() => {
      // Automatic refreshes may reuse what the background monitor fetched very recently, but
      // never anything older than the refresh setting, so "every 30 seconds" still means that.
      if (document.visibilityState === 'visible') withSharedData(() => refreshAll(), prefs.refreshInterval * 1000 - 5_000);
    }, prefs.refreshInterval * 1000);
    return () => clearInterval(t);
  }, [authState, nid, prefs.refreshInterval, refreshAll]);

  // A timed pause or guest Wi-Fi timer that ends in the background (main process) changed the
  // network behind the page's back: refresh straight away rather than at the next interval.
  // Timers cancelled by hand end long before they're due, and those changes refresh themselves.
  useEffect(() => {
    if (authState !== 'signedIn' || !nid) return;
    let known = new Map<string, number>();
    pauseTimers.list().then((l) => { known = new Map(l.map((t) => [t.key, t.until])); }).catch(() => {});
    return pauseTimers.subscribe((l) => {
      const fired = [...known].some(([key, until]) => until <= Date.now() + 5_000 && !l.some((t) => t.key === key));
      known = new Map(l.map((t) => [t.key, t.until]));
      if (fired && getMode() === 'live') void refreshAll();
    });
  }, [authState, nid, refreshAll]);

  // Zero+'s background changed the network itself (a device paused from an alert's button, a
  // scheduled restart): refresh straight away rather than at the next interval.
  useEffect(() => {
    if (authState !== 'signedIn' || !nid) return;
    return bridge?.app.onNetworkChanged?.(() => { if (getMode() === 'live') void refreshAll(); });
  }, [authState, nid, refreshAll]);

  // An eeroOS update moving on (an eero restarting, coming back, the whole thing ending): show it
  // on every page now. In demo mode the end is announced here (the desktop app sends a notification).
  useEffect(() => {
    if (authState !== 'signedIn' || !nid) return;
    let last: string | null = null;
    const off = updateRun.subscribe((r) => {
      const sig = r ? `${r.finishedAt ?? ''}|${r.unreachable}|${r.eeros.map((e) => e.phase).join(',')}` : '';
      if (last !== null && sig !== last && r) void refreshAll();
      // A finished update adds a row to each eero's update history.
      if (last !== null && r?.finishedAt && !last.startsWith(`${r.finishedAt}|`)) void invalidate(`fwhist:${nid}`);
      last = sig;
    });
    const onDone = (ev: Event) => {
      const r = (ev as CustomEvent).detail;
      if (getMode() === 'demo' && r) { const m = finishedMessage(r); toast(`${m.title}. ${m.body}`, r.result === 'done' ? 'good' : 'bad'); }
    };
    window.addEventListener('zeroplus:update-finished', onDone);
    return () => { off(); window.removeEventListener('zeroplus:update-finished', onDone); };
  }, [authState, nid, refreshAll, toast]);

  const runSpeedtest = useCallback(async () => {
    if (!nid || speedRunning) return;
    setSpeedRunning(true);
    toast('Speed test started. This takes about a minute on real networks.', 'info');
    try {
      const before = (await eero.network(nid))?.speed?.date;
      await eero.speedtest(nid);
      if (getMode() === 'live') {
        // eero runs the test in the cloud; poll until the result date changes.
        for (let i = 0; i < 20; i++) {
          await new Promise((r) => setTimeout(r, 4000));
          const n = await eero.network(nid);
          if (n?.speed?.date && n.speed.date !== before) break;
        }
      }
      await invalidate(`net:${nid}`);
      toast('Speed test complete.', 'good');
    } catch (e: any) {
      toast(e?.message || 'Speed test failed.', 'bad');
    } finally {
      setSpeedRunning(false);
    }
  }, [nid, speedRunning, toast]);

  const reloadAccount = useCallback(() => loadAccount(nid), [loadAccount, nid]);
  const value = useMemo<Ctx>(() => ({
    mode, auth: authState, account, networks, nid, setNid, page, go, enterDemo, onSignedIn, signOut,
    toast, confirm, prefs, updatePrefs, speedtest: { running: speedRunning, run: runSpeedtest }, refreshAll, reloadAccount,
  }), [mode, authState, account, networks, nid, setNid, page, go, enterDemo, onSignedIn, signOut, toast, confirm, prefs, updatePrefs, speedRunning, runSpeedtest, refreshAll, reloadAccount]);
  const ui = useMemo<UiCtx>(() => ({
    toasts, dismissToast, lastRefresh,
    confirmState: confirmState
      ? { ...confirmState, resolve: (v: boolean) => {
        if (confirmRef.current === confirmState.resolve) confirmRef.current = null;
        confirmState.resolve(v);
        setConfirmState(null);
      } }
      : null,
  }), [toasts, dismissToast, lastRefresh, confirmState]);
  return (
    <AppContext.Provider value={value}>
      <UiContext.Provider value={ui}>{children}</UiContext.Provider>
    </AppContext.Provider>
  );
}

// ---------- data hooks ----------
function useNetQuery<T>(name: string, fn: (nid: string) => Promise<T>) {
  const { nid, mode } = useApp();
  return useQuery<T>(nid ? `net:${nid}:${mode}:${name}` : null, () => fn(nid!));
}
export const useNetwork = () => useNetQuery<any>('network', eero.network);
export const useEeros = () => useNetQuery<any[]>('eeros', eero.eeros);
export const useDevices = () => useNetQuery<any[]>('devices', eero.devices);
export const useProfiles = () => useNetQuery<any[]>('profiles', eero.profiles);
export const useSpeedHistory = () => useNetQuery<any[]>('speedtest', eero.speedHistory);
export const useReservations = () => useNetQuery<any[]>('reservations', eero.reservations);
export const useForwards = () => useNetQuery<any[]>('forwards', eero.forwards);
export const useAdmins = () => useNetQuery<any[]>('admins', eero.admins);
export const useWpa3PerBand = () => useNetQuery<any>('wpa3', eero.wpa3PerBand);
export const useFastTransition = () => useNetQuery<any>('ft', eero.fastTransition);
export const useAcCompat = () => useNetQuery<any>('accompat', eero.acCompat);
export const usePowerSchedules = () => useNetQuery<any[]>('powersched', eero.powerSchedules);
export const useThread = () => useNetQuery<any>('thread', eero.thread);
export const useUpdates = () => useNetQuery<any>('updates', eero.updates);
export const useInvites = () => useNetQuery<any[]>('invites', eero.invites);
export const useSupport = () => useNetQuery<any>('support', eero.support);
export const useEvents = () => useNetQuery<any[]>('events', eero.events);
export const useDefaultProfile = () => useNetQuery<any>('defaultprofile', eero.defaultProfile);
export const useNotifications = () => useNetQuery<any[]>('notifications', eeroMore.notifications);
export const useHasUnread = () => useNetQuery<boolean>('unread', eeroMore.hasUnread);
export const useNotificationSettings = () => useNetQuery<any>('notifsettings', eeroMore.notificationSettings);
export const usePinholes = () => useNetQuery<any[]>('pinholes', eeroMore.pinholes);

export interface DeviceUsage { mac: string; name: string; down: number; up: number }
/** Bytes per device over the last 24 hours (eero Plus). `byMac` is empty when unavailable. */
export function useUsage24h() {
  const q = useNetQuery<DeviceUsage[]>('usage24h', (nid) => {
    const end = new Date();
    const start = new Date(end.getTime() - 24 * 3600e3);
    return eero.usageBreakdown(nid, start.toISOString(), end.toISOString());
  });
  const byMac = useMemo(() => new Map((q.data ?? []).map((r) => [r.mac, r])), [q.data]);
  const top = useMemo(() => [...(q.data ?? [])].filter((r) => r.down + r.up > 0).sort((a, b) => b.down + b.up - (a.down + a.up)), [q.data]);
  return { ...q, byMac, top };
}

/** Bytes per device over the last 7 days (eero Plus), most first. Empty when unavailable. */
export function useUsage7d() {
  // Not under `net:`, so the every-minute refresh leaves it alone: a weekly figure is fetched once.
  const { nid, mode } = useApp();
  const q = useQuery<DeviceUsage[]>(nid ? `week:${nid}:${mode}:usage7d` : null, () => {
    const end = new Date();
    const start = new Date(end.getTime() - 7 * 24 * 3600e3);
    return eero.usageBreakdown(nid!, start.toISOString(), end.toISOString());
  });
  const top = useMemo(() => [...(q.data ?? [])].filter((r) => r.down + r.up > 0).sort((a, b) => b.down + b.up - (a.down + a.up)), [q.data]);
  return { ...q, top };
}

/**
 * Run a mutation with a busy flag, toast feedback and a data refresh. Pass `undo` to put an
 * Undo button on the success toast (it runs the opposite change).
 */
export function useAction() {
  const { toast, nid } = useApp();
  const [busy, setBusy] = useState<string | null>(null);
  const run = useCallback(
    async function run(key: string, fn: () => Promise<unknown>, success?: string, undo?: () => Promise<unknown>): Promise<boolean> {
      setBusy(key);
      try {
        await fn();
        if (success) toast(success, 'good', undo ? { label: 'Undo', run: () => { run(`${key}:undo`, undo, 'Undone.'); } } : undefined);
        if (nid) await invalidate(`net:${nid}`);
        return true;
      } catch (e: any) {
        toast(e?.message || 'Something went wrong.', 'bad');
        return false;
      } finally {
        setBusy(null);
      }
    },
    [toast, nid],
  );
  return { run, busy };
}

/** A ref that turns false when the component unmounts, so polling loops know to stop. */
export function useAlive() {
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; };
  }, []);
  return alive;
}

/** Confirm a dangerous action, honoring the "confirm dangerous actions" preference. */
export function useGuard() {
  const { confirm, prefs } = useApp();
  return useCallback(
    (o: ConfirmOptions) => (prefs.confirmDangerous ? confirm(o) : Promise.resolve(true)),
    [confirm, prefs.confirmDangerous],
  );
}

/** Editable copy of server data with dirty tracking. */
export function useDraft<T extends Record<string, any>>(source: T | undefined) {
  const [draft, setDraft] = useState<T | undefined>(source);
  const [base, setBase] = useState<T | undefined>(source);
  const key = JSON.stringify(source ?? null);
  const dirty = JSON.stringify(draft ?? null) !== JSON.stringify(base ?? null);
  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;
  useEffect(() => {
    if (!dirtyRef.current) {
      setDraft(source);
      setBase(source);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  const set = useCallback(<K extends keyof T>(k: K, v: T[K]) => setDraft((d) => ({ ...(d as T), [k]: v })), []);
  const reset = useCallback(() => setDraft(base), [base]);
  const commit = useCallback(() => setBase(draft), [draft]);
  const changes = useMemo(() => {
    const out: Partial<T> = {};
    if (!draft || !base) return out;
    for (const k of Object.keys(draft)) if (JSON.stringify(draft[k]) !== JSON.stringify(base[k])) (out as any)[k] = draft[k];
    return out;
  }, [draft, base]);
  return { draft, set, dirty, reset, commit, changes };
}
