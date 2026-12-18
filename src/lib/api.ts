/**
 * Single source of truth for every eero endpoint the UI uses.
 * Live calls go through the Electron main process (window.meshdeck), demo
 * calls go to an in-memory mock network that answers the same paths.
 *
 * Endpoints marked "unconfirmed" come from community reverse engineering and
 * have not been verified against every network. If a save fails, the
 * Troubleshooting → API log shows the exact request and status code.
 */
import { ApiError, type ApiErrorShape } from './errors';

// Demo data loads only when demo mode (or the browser preview) actually asks for it.
const demoRequest = (method: string, path: string, body?: unknown) => import('./demo').then((m) => m.demoRequest(method, path, body));

export { ApiError };
export type BridgeResult<T> = { ok: true; data: T } | { ok: false; error: ApiErrorShape };

export interface Bridge {
  platform: string;
  auth: {
    status(): Promise<BridgeResult<{ signedIn: boolean; remembered: boolean }>>;
    login(identifier: string): Promise<BridgeResult<{ sent: boolean; to: string }>>;
    resend(): Promise<BridgeResult<{ sent: boolean; to: string }>>;
    verify(code: string, remember: boolean): Promise<BridgeResult<{ signedIn: boolean }>>;
    logout(): Promise<BridgeResult<unknown>>;
    /** Sign in through Amazon's own page (accounts linked to Amazon, incl. two-step verification). */
    amazon?(remember: boolean): Promise<BridgeResult<{ signedIn: boolean }>>;
    /** Sign in on account.eero.com and pick up eero's session from there. */
    eeroWebsite?(remember: boolean): Promise<BridgeResult<{ signedIn: boolean }>>;
  };
  request(method: string, path: string, body?: unknown, opts?: { form?: boolean }): Promise<BridgeResult<any>>;
  apiLog(): Promise<BridgeResult<ApiLogEntry[]>>;
  clearApiLog(): Promise<BridgeResult<boolean>>;
  app: {
    info(): Promise<BridgeResult<AppInfo>>;
    getPrefs(): Promise<BridgeResult<Prefs>>;
    setPrefs(patch: Partial<Prefs>): Promise<BridgeResult<Prefs>>;
    openDataFolder(): Promise<BridgeResult<unknown>>;
    openExternal(url: string): Promise<BridgeResult<unknown>>;
    relaunch(): Promise<BridgeResult<unknown>>;
    netcheck(): Promise<BridgeResult<NetcheckResult[]>>;
    copy(text: string): Promise<BridgeResult<boolean>>;
    fetchPublic(url: string): Promise<BridgeResult<any>>;
    testNotification(): Promise<BridgeResult<boolean>>;
    checkNow(): Promise<BridgeResult<boolean>>;
    saveFile(name: string, content: string, kind?: { label: string; ext: string }): Promise<BridgeResult<{ saved: boolean; path?: string }>>;
    openFile(): Promise<BridgeResult<{ name: string; content: string } | null>>;
    /** A page ("devices"), or a page and something to select on it ("devices~<mac>"). */
    onNavigate(cb: (page: string) => void): () => void;
    /** Zero+'s background changed the network (e.g. a device paused from an alert's button). */
    onNetworkChanged?(cb: () => void): () => void;
    /** Zero+ changed a setting itself (e.g. graphics acceleration after a crash). */
    onPrefsChanged?(cb: (prefs: Prefs) => void): () => void;
    /** Colours behind the window buttons, to match the theme. */
    setTitleBar?(color: string, symbol: string): Promise<BridgeResult<boolean>>;
    /** Sends a Wake-on-LAN magic packet to a MAC address on the home network. */
    wake?(mac: string): Promise<BridgeResult<{ sent: number }>>;
    outages?(): Promise<BridgeResult<Outage[]>>;
    clearOutages?(): Promise<BridgeResult<boolean>>;
    /** Every eero speed result Zero+ has seen (kept on this PC). */
    speedLog?(): Promise<BridgeResult<SpeedLogEntry[]>>;
    /** When each device was online over the last 30 days, recorded by the background monitor. */
    timeline?(): Promise<BridgeResult<Timeline>>;
    weeklySummary?(): Promise<BridgeResult<WeeklySummary>>;
    /** Your own notes on devices, keyed by MAC without separators. */
    notes?(): Promise<BridgeResult<Record<string, string>>>;
    setNote?(mac: string, text: string): Promise<BridgeResult<Record<string, string>>>;
    logError?(entry: { where?: string; message?: string; stack?: string }): Promise<BridgeResult<boolean>>;
    errorLog?(): Promise<BridgeResult<ErrorLogEntry[]>>;
    /** What this PC can see by itself when eero's servers can't be reached. */
    localCheck?(): Promise<BridgeResult<LocalCheck>>;
    /** Merge notes, outages and speed results from a backup. */
    importLocal?(data: LocalBackup): Promise<BridgeResult<{ notes: number; outages: number; speeds: number }>>;
    /** Delete everything Zero+ recorded on this PC (not settings or the sign-in). */
    clearLocalData?(): Promise<BridgeResult<boolean>>;
  };
  pause?: {
    list(): Promise<BridgeResult<PauseTimer[]>>;
    set(timer: Omit<PauseTimer, 'setAt'>): Promise<BridgeResult<PauseTimer>>;
    cancel(key: string): Promise<BridgeResult<boolean>>;
    onChange(cb: (list: PauseTimer[]) => void): () => void;
  };
  /** Every alert Zero+ raised (electron/alert-log.cjs). */
  alerts?: {
    list(): Promise<BridgeResult<AlertState>>;
    seen(): Promise<BridgeResult<AlertState>>;
    clear(): Promise<BridgeResult<AlertState>>;
    onChange(cb: (state: AlertState) => void): () => void;
  };
  /** The scheduled eero restart (electron/restart-schedule.cjs). */
  restart?: {
    status(): Promise<BridgeResult<RestartStatus>>;
    skipNext(on: boolean): Promise<BridgeResult<RestartStatus>>;
    onChange(cb: (status: RestartStatus) => void): () => void;
  };
  /** An eeroOS update being followed (electron/update-watch.cjs). */
  updateRun?: {
    get(): Promise<BridgeResult<UpdateRun | null>>;
    begin(nid: string): Promise<BridgeResult<UpdateRun | null>>;
    dismiss(): Promise<BridgeResult<UpdateRun | null>>;
    onChange(cb: (run: UpdateRun | null) => void): () => void;
  };
  quick?: {
    openMain(page?: string): Promise<BridgeResult<boolean>>;
    close(): Promise<BridgeResult<boolean>>;
    open(demo?: boolean): Promise<BridgeResult<boolean>>;
    onShown(cb: () => void): () => void;
  };
  updater: {
    state(): Promise<BridgeResult<UpdaterState>>;
    check(): Promise<BridgeResult<{ version: string | null }>>;
    download(): Promise<BridgeResult<boolean>>;
    install(): Promise<BridgeResult<boolean>>;
    onEvent(cb: (s: UpdaterState) => void): () => void;
  };
}

export type UpdatePhase = 'installing' | 'restarting' | 'updated' | 'stuck';
export interface UpdateRun {
  nid: string; source: 'zeroplus' | 'eero'; target: string | null; startedAt: number; expectedSecs: number;
  past: { typical: number; min: number; max: number } | null;
  eeros: { id: string; name: string; model: string; gateway: boolean; from: string | null; version?: string; phase: UpdatePhase; since: number }[];
  unreachable: boolean; polledAt: number; finishedAt: number | null; result: 'done' | 'partial' | null; tookSecs: number | null;
  /** The demo network's sped-up update (a minute and a half instead of about ten). */
  demo?: boolean;
}
export interface ApiLogEntry { id: number; time: string; method: string; path: string; status: number; ms: number; error: string | null }
export interface AppInfo {
  name: string; version: string; packaged: boolean; electron: string; chrome: string; node: string; v8: string;
  platform: string; arch: string; osRelease: string; locale: string; userData: string; updaterAvailable: boolean; updatesConfigured?: boolean;
}
export interface Prefs {
  autoCheckUpdates: boolean; autoDownloadUpdates: boolean; updateChannel: 'stable' | 'beta';
  refreshInterval: number; accent: string; confirmDangerous: boolean; lastNetworkId: string | null;
  /** 'dark' | 'light' | 'oled' | 'system' (follow Windows). */
  theme: 'dark' | 'light' | 'oled' | 'system';
  /** Custom accent (#hex), used when accent is 'custom'. */
  accentCustom: string;
  /** The version whose "What's new" was last shown ('' = never). */
  lastSeenVersion: string;
  /** Internet plan you pay for (Mbps), stored on this PC only. 0 = not set. */
  planDown: number; planUp: number; planName: string;
  keepInTray: boolean; startAtLogin: boolean;
  alertsEnabled: boolean; alertInternet: boolean; alertEeroOffline: boolean; alertNewDevice: boolean; alertPresence: boolean; alertDataCap: boolean;
  /** A speed test under `slowSpeedPct`% of the plan's download speed; an eeroOS update ready; the Monday summary. */
  alertSlowSpeed: boolean; slowSpeedPct: number; alertEeroUpdate: boolean; weeklySummary: boolean;
  /** Devices to announce arriving home / leaving. */
  watched: { mac: string; name: string }[];
  /** Alert when one of these devices uses more than `gb` GB in a day (eero Plus). */
  alertDeviceData: boolean; dataAlerts: { mac: string; name: string; gb: number }[];
  /** Monthly data allowance in GB (0 = off) and the day the billing month starts. */
  capGB: number; capResetDay: number;
  /** No network alerts between quietStart and quietEnd ("HH:MM"), except internet down if allowed. */
  quietHours: boolean; quietStart: string; quietEnd: string; quietAllowInternet: boolean;
  /** Automatic speed tests every N hours (0 = off). */
  speedSchedule: number;
  /** Scheduled eero restart: 'off', 'daily' or a weekday ('0' = Sunday … '6'), at restartTime ("HH:MM"). */
  restartDay: string; restartTime: string;
  /** How long to keep the outage and speed logs, in days. */
  historyDays: number;
  /** Graphics acceleration (off helps PCs with display glitches; applies after a restart). */
  hardwareAcceleration: boolean;
  /** When a graphics crash switched acceleration off automatically ('' = never). */
  gpuAutoDisabledAt: string;
  /** What clicking the tray icon does: the quick view pop-up, or open the Zero+ window. */
  trayClick: 'quick' | 'window';
}
/** One scheduled restart: how it went ('ok', 'partial' = an eero didn't come back, 'failed', 'skipped'). */
export interface RestartEntry { at: string; result: 'ok' | 'partial' | 'failed' | 'skipped'; reason?: string; secs?: number; missing?: string[] }
export interface RestartStatus {
  /** 'off', 'daily' or a weekday number (0 = Sunday). */
  day: 'off' | 'daily' | number; time: string; describe: string;
  /** The next scheduled restart (ISO), or null when it's off. */
  next: string | null; skipNext: boolean;
  running: boolean; startedAt: string | null;
  history: RestartEntry[];
}
export interface UpdaterState {
  status: 'idle' | 'checking' | 'available' | 'none' | 'downloading' | 'downloaded' | 'error';
  version?: string; percent?: number; bytesPerSecond?: number; total?: number; message?: string; releaseNotes?: any; at?: string;
}
/** An internet outage seen by the background monitor (ISO times; end is null while ongoing). */
export interface Outage { start: string; end: string | null; detectedBy: 'eero' | 'local'; approx?: boolean }
export interface SpeedLogEntry { at: string; down: number | null; up: number | null; scheduled?: boolean }
export interface TimelineDevice { name?: string; first: number; last: number | null; spans: [number, number | null][] }
export interface Timeline { devices: Record<string, TimelineDevice> }
export interface LocalCheck { connected: boolean; localIp: string | null; gatewayIp: string | null; gatewayUp: boolean; internet: boolean; at: string }
/** The last 7 days from what Zero+ recorded on this PC (electron/summary.cjs). */
export interface WeeklySummary {
  from: string; to: string; days: number; enoughData: boolean;
  outages: { count: number; downtimeMs: number; longestMs: number };
  speed: { tests: number; avgDown: number | null; avgUp: number | null; pctOfPlan: number | null; belowHalf: number };
  newDevices: { mac: string; name: string; at: number }[]; newDeviceCount: number;
  eeros: { id: string; location: string; count: number; offlineMs: number }[];
}

/** One alert Zero+ raised. `quiet`: quiet hours held back the desktop notification. */
export interface ZeroAlert { id: string; at: number; kind: string; title: string; body: string; page: string; quiet?: boolean }
/** The alert history, newest first; `seenAt` is when the list was last looked at. */
export interface AlertState { seenAt: number; items: ZeroAlert[] }

export interface LocalBackup { notes?: Record<string, string>; outages?: Outage[]; speedLog?: SpeedLogEntry[] }
export interface ErrorLogEntry { at: string; where?: string; message?: string; stack?: string }
/** A MAC address as the key Zero+ uses for notes and the timeline (no separators, lower case). */
export const macKey = (mac?: string | null) => String(mac ?? '').replace(/[^0-9a-f]/gi, '').toLowerCase();
export interface NetcheckResult { label: string; host: string; address: string | null; dnsMs: number | null; httpMs: number | null; ok: boolean; error: string | null }

declare global {
  interface Window { meshdeck?: Bridge }
}

export const bridge: Bridge | undefined = typeof window !== 'undefined' ? window.meshdeck : undefined;
export const isDesktop = !!bridge;

let mode: 'live' | 'demo' = 'live';
export const getMode = () => mode;
export const setMode = (m: 'live' | 'demo') => { mode = m; };

export async function unwrap<T>(p: Promise<BridgeResult<T>>): Promise<T> {
  const r = await p;
  if (!r.ok) throw new ApiError(r.error);
  return r.data;
}

/**
 * While this is set, reads may reuse an answer the background monitor got from eero in the
 * last minute instead of asking again (used for automatic refreshes, never for a click).
 */
let sharedMaxAge = 0;
export function withSharedData<T>(fn: () => T, maxAge = 55_000): T {
  sharedMaxAge = Math.max(0, Math.min(55_000, maxAge));
  try { return fn(); } finally { sharedMaxAge = 0; }
}

/** Fired when eero's servers can't be reached ('zeroplus:cloud' with detail 'down'), and again when they can. */
let cloudDown = false;
const setCloud = (down: boolean) => {
  if (down === cloudDown) return;
  cloudDown = down;
  window.dispatchEvent(new CustomEvent('zeroplus:cloud', { detail: down ? 'down' : 'up' }));
};
export const isCloudDown = () => cloudDown;

/**
 * A timed pause: resume `paths` (PUT { paused: false }) at `until`. A 'guest' timer turns the guest
 * network off instead (PUT { enabled: false }). See lib/pauseTimers.ts.
 */
export interface PauseTimer { kind: 'device' | 'profile' | 'guest'; key: string; name: string; paths: string[]; until: number; setAt: number }

/**
 * Called after any successful pause or resume, so a timed pause for that device or profile ends
 * (resumed early, or paused indefinitely instead). lib/pauseTimers.ts registers it.
 */
let pauseHook: ((key: string) => void) | null = null;
export const setPauseHook = (fn: (key: string) => void) => { pauseHook = fn; };
const pausedChanged = (key: string, patch: Record<string, unknown>) => { if ('paused' in patch) pauseHook?.(key); };

export function request<T = any>(method: string, path: string, body?: unknown, opts?: { form?: boolean }): Promise<T> {
  if (mode === 'demo' || !bridge) return demoRequest(method, path, body) as Promise<T>;
  const o = method === 'GET' && sharedMaxAge ? { ...opts, maxAge: sharedMaxAge } : opts;
  return unwrap<T>(bridge.request(method, path, body, o)).then((r) => { setCloud(false); return r; }, (e) => {
    if (e instanceof ApiError && e.status === 401) window.dispatchEvent(new Event('meshdeck:auth-expired'));
    if (e instanceof ApiError && (e as any).code === 'network') setCloud(true);
    throw e;
  });
}

/** eero returns lists either bare or wrapped as { count, data: [] }. */
export function list<T = any>(x: any): T[] {
  if (Array.isArray(x)) return x;
  if (Array.isArray(x?.data)) return x.data;
  return [];
}
export const idFromUrl = (url?: string | null) => (url ? String(url).split('?')[0].split('/').filter(Boolean).pop() ?? '' : '');
export const deviceKey = (d: any) => d?.mac || idFromUrl(d?.url);

const N = (nid: string) => `/2.2/networks/${nid}`;

/**
 * Try each way of making a change in turn, moving on only when eero says that address doesn't
 * exist (404/405). eero's API has several equivalent forms (Mesh UI, the eero apps and the
 * community reference don't all use the same one), so a change keeps working whichever form
 * this network answers to. Any other error (permission, bad value…) is reported straight away.
 */
async function firstThatWorks<T>(attempts: (() => Promise<T>)[]): Promise<T> {
  let last: unknown;
  for (const attempt of attempts) {
    try { return await attempt(); } catch (e) {
      if (!(e instanceof ApiError) || (e.status !== 404 && e.status !== 405)) throw e;
      last = e;
    }
  }
  throw last;
}
/** The device's own address (as eero sends it), when it has one. */
const deviceUrl = (d: any) => (typeof d?.url === 'string' && /^\/2\.\d\/networks\/\d+\/devices\/[^/]+$/.test(d.url) ? d.url : null);

// eero always has a built-in "Unassigned" profile (default: true) that holds every
// device not in a real profile. It is not a profile the user made, so hide it.
const defaultProfiles = new Map<string, Set<string>>();
async function rawProfiles(nid: string) {
  const all = list(await request('GET', `${N(nid)}/profiles`));
  defaultProfiles.set(nid, new Set(all.filter((p) => p.default).map((p) => p.url)));
  return all;
}

const num = (v: any) => (typeof v === 'number' ? v : typeof v?.value === 'number' ? v.value : Number(v) || 0);
const qs = (o: Record<string, string | undefined>) =>
  Object.entries(o).filter(([, v]) => v).map(([k, v]) => `${k}=${encodeURIComponent(v!)}`).join('&');

/** eero usage: { series: [{ type: 'download'|'upload', values: [{ time, value }] }] } → points. */
function usagePoints(raw: any) {
  const byTime = new Map<number, { time: string; download: number; upload: number }>();
  for (const s of raw?.series ?? []) {
    const key = s.type === 'download' ? 'download' : s.type === 'upload' ? 'upload' : null;
    if (!key) continue;
    for (const v of s.values ?? []) {
      const t = Date.parse(v.time);
      if (!Number.isFinite(t)) continue;
      const p = byTime.get(t) ?? { time: new Date(t).toISOString(), download: 0, upload: 0 };
      p[key] += num(v.value);
      byTime.set(t, p);
    }
  }
  return [...byTime.entries()].sort(([a], [b]) => a - b).map(([, p]) => p);
}

export const eero = {
  // ---- read ----
  account: () => request('GET', '/2.2/account'),
  network: (nid: string) => request('GET', N(nid)),
  eeros: (nid: string) => request('GET', `${N(nid)}/eeros`).then(list),
  devices: async (nid: string) => {
    const [devices, blocked] = await Promise.all([
      request('GET', `${N(nid)}/devices`).then(list),
      // Blocked devices can drop out of /devices, so merge eero's block list in (as Mesh UI does).
      optional(request('GET', `${N(nid)}/blacklist`)).then((r: any) => list(r?.devices ?? r)).catch(() => []),
      defaultProfiles.has(nid) ? null : rawProfiles(nid).catch(() => null),
    ]);
    const defaults = defaultProfiles.get(nid) ?? new Set();
    const key = (m: any) => String(m ?? '').replace(/[:-]/g, '').toLowerCase();
    const blockedMacs = new Set(blocked.map((b: any) => key(b.mac)));
    const merged = devices.map((d) => {
      const out = d.profile && (d.profile.default || defaults.has(d.profile.url)) ? { ...d, profile: null } : d;
      return blockedMacs.has(key(d.mac)) ? { ...out, blacklisted: true } : out;
    });
    const known = new Set(merged.map((d) => key(d.mac)));
    for (const b of blocked) if (b?.mac && !known.has(key(b.mac))) merged.push({ ...b, connected: false, blacklisted: true, profile: null });
    return merged;
  },
  profiles: (nid: string) => rawProfiles(nid).then((all) => all.filter((p) => !p.default)),
  speedHistory: (nid: string) =>
    request('GET', `${N(nid)}/speedtest`).then((x) => list(x).sort((a, b) => Date.parse(a.date) - Date.parse(b.date))),
  reservations: (nid: string) => request('GET', `${N(nid)}/reservations`).then(list),
  // The /forwards list drops port-range forwards (e.g. 7780-7809); /routing has them all.
  forwards: (nid: string) => request('GET', `${N(nid)}/routing`).then((r) => list(r?.forwards)),
  admins: (nid: string) =>
    request('GET', `${N(nid)}/members`).then((x) =>
      list(x.members ? x.members : x).map((m) => ({ id: String(m.user_id ?? ''), name: m.user_name, email: m.user_email ?? m.email, role: String(m.user_role ?? 'admin').toLowerCase() })),
    ),
  /** Network usage over time (eero Plus). */
  usage: (nid: string, cadence: 'hourly' | 'daily', start: string, end: string, timezone?: string) =>
    request('GET', `${N(nid)}/data_usage?${qs({ start, end, cadence, timezone })}`).then(usagePoints),
  /** Bytes per device over a window (eero Plus), keyed by MAC. */
  usageBreakdown: (nid: string, start: string, end: string) =>
    request('GET', `${N(nid)}/data_usage/breakdown?${qs({ start, end })}`).then((raw) =>
      list(raw?.devices ?? raw).map((r: any) => {
        const fromSeries = r.series ? usagePoints({ series: r.series }).reduce((a, p) => ({ d: a.d + p.download, u: a.u + p.upload }), { d: 0, u: 0 }) : null;
        return {
          mac: String(r.mac ?? '').toLowerCase(),
          name: r.nickname || r.display_name || r.name || r.hostname || r.mac,
          down: r.download !== undefined ? num(r.download) : fromSeries?.d ?? 0,
          up: r.upload !== undefined ? num(r.upload) : fromSeries?.u ?? 0,
        };
      }),
    ),

  // ---- extra reads (null when the feature isn't on this network) ----
  wpa3PerBand: (nid: string) => optional(request('GET', `${N(nid)}/wpa3_per_band`)),
  fastTransition: (nid: string) => optional(request('GET', `${N(nid)}/fast_transition`)),
  acCompat: (nid: string) => optional(request('GET', `${N(nid)}/ac_compat`)),
  powerSchedules: (nid: string) => optional(request('GET', `${N(nid)}/power_saving/schedules`)).then((r) => list(r?.schedules ?? r)),
  thread: (nid: string) => optional(request('GET', `${N(nid)}/thread`)),
  updates: (nid: string) => request('GET', `${N(nid)}/updates`),
  invites: (nid: string) => optional(request('GET', `${N(nid)}/invites`)).then((r) => list(r?.invites ?? r)),
  support: (nid: string) => optional(request('GET', `${N(nid)}/support`)),
  diagnostics: (nid: string) => request('GET', `${N(nid)}/diagnostics`),
  events: (nid: string) => request('GET', `${N(nid)}/app_events?page_size=50`).then((r) => list(r?.events ?? r)),
  eeroConnections: (e: any) => request('GET', e.resources?.connections ?? `${e.url}/connections`),
  firmwareHistory: (e: any) => request('GET', `${e.url}/firmware_update/history?limit=10&offset=0`).then((r) => list(r)),

  // ---- Wi-Fi (main network) ----
  setWifiName: (nid: string, name: string) => request('PUT', `${N(nid)}/settings`, { name }, { form: true }),
  setWifiPassword: (nid: string, password: string) => request('PUT', `${N(nid)}/password`, { password }, { form: true }),
  /**
   * Per-band security: 'wpa2' | 'wpa2_wpa3' | 'wpa3' for 2.4 and 5 GHz. 6 GHz is always WPA3.
   * Lowercase on purpose: it's the exact format eero returns from GET wpa3_per_band.
   * (Mesh UI sends uppercase, which its own notes mark as unverified.)
   */
  setWifiSecurity: (nid: string, bands: { band_2_4_ghz?: string; band_5_ghz?: string }) => request('PUT', `${N(nid)}/wpa3_per_band`, bands),
  setHide5g: (nid: string, on: boolean) =>
    on ? request('PUT', `${N(nid)}/temporary_flags/hide_5g`, { value: true }) : request('DELETE', `${N(nid)}/temporary_flags/hide_5g`),
  setNickname: (nid: string, label: string) => request('PUT', `${N(nid)}/label?labelType=specialMarket`, { label }, { form: true }),

  // ---- guest network (form bodies; password has its own path) ----
  // Turning the guest network on or off by hand ends its timer (a timed "on" starts a new one after).
  setGuestEnabled: (nid: string, enabled: boolean) => request('PUT', `${N(nid)}/guestnetwork`, { enabled }, { form: true }).then((r) => { pauseHook?.(`guest:${nid}`); return r; }),
  setGuestName: (nid: string, enabled: boolean, name: string) => request('PUT', `${N(nid)}/guestnetwork`, { enabled, name }, { form: true }),
  setGuestPassword: (nid: string, password: string | null) =>
    password === null ? request('DELETE', `${N(nid)}/guestnetwork/password`) : request('PUT', `${N(nid)}/guestnetwork/password`, { password }, { form: true }),

  // ---- network settings: one JSON PUT {net}/settings each ----
  updateSettings: (nid: string, patch: Record<string, unknown>) => request('PUT', `${N(nid)}/settings`, patch),
  setDns: (nid: string, d: { mode: 'automatic' | 'custom'; caching?: boolean | null; servers: string[]; ipv6Servers: string[] }) =>
    request('PUT', `${N(nid)}/settings`, {
      dns: { mode: d.mode, ...(d.caching == null ? {} : { caching: d.caching }), custom: { ips: d.servers } },
      ipv6: { name_servers: { mode: d.mode === 'custom' && d.ipv6Servers.length ? 'custom' : 'automatic', custom: d.ipv6Servers } },
    }),
  setDhcp: (nid: string, d: { mode: 'automatic' } | { mode: 'custom'; subnet_ip: string; subnet_mask: string; start_ip: string; end_ip: string }) =>
    request('PUT', `${N(nid)}/settings`, d.mode === 'automatic' ? { dhcp: { mode: 'automatic' } } : { dhcp: { mode: 'custom', custom: { subnet_ip: d.subnet_ip, subnet_mask: d.subnet_mask, start_ip: d.start_ip, end_ip: d.end_ip } } }),
  setWan: (nid: string, w: { mode: 'dhcp' | 'static' | 'pppoe'; static?: { ip: string; mask: string; router: string }; pppoe?: { username: string; password: string }; vlan: number | null }) => {
    const vlan = w.vlan == null ? '' : String(w.vlan);
    const body = w.mode === 'pppoe'
      ? { lease: { mode: 'dhcp' }, pppoe: { enabled: true, credentials: w.pppoe }, vlan }
      : { lease: w.mode === 'static' ? { mode: 'static', static: w.static } : { mode: 'dhcp' }, pppoe: { enabled: false }, vlan };
    return request('PUT', `${N(nid)}/settings`, body);
  },
  setConnectionMode: (nid: string, connMode: 'nat' | 'bridged') => request('PUT', `${N(nid)}/settings`, { connection: { mode: connMode } }),
  setFastTransition: (nid: string, on: boolean) => request('PUT', `${N(nid)}/fast_transition`, { fast_transition: on }),
  setMlo: (nid: string, mloMode: string) => request('PUT', `${N(nid)}/mlo_mode`, { mlo_mode: mloMode }),
  setLegacyMode: (nid: string, enabled: boolean) => request('PUT', `${N(nid)}/ac_compat`, { enabled }, { form: true }),
  setPowerSaving: (nid: string, p: { enable?: boolean; power_saving_schedule_enabled?: boolean }) => request('PUT', `${N(nid)}/power_saving`, p),
  addPowerSchedule: (nid: string, s: ScheduleInput) => request('POST', `${N(nid)}/power_saving/schedules`, scheduleBody(s)),
  deletePowerSchedule: (nid: string, s: any) => request('DELETE', s.url ?? `${N(nid)}/power_saving/schedules/${s.id}`),
  setSimpleSetup: (nid: string, on: boolean) => request('PUT', `${N(nid)}/auto_setup_mode`, { mode: on ? 'ZTS' : 'DEFAULT' }),
  /** Thread on/off: PUT {net}/thread with thread_enable (eero's own form; the older /thread/enable is the fallback). */
  setThread: (nid: string, enabled: boolean, credentialSync?: boolean) => firstThatWorks([
    () => request('PUT', `${N(nid)}/thread`, { thread_enable: enabled, ...(credentialSync === undefined ? {} : { enable_credential_syncing: credentialSync }) }),
    () => request('PUT', `${N(nid)}/thread/enable`, { enabled }),
  ]),
  /** Credential sharing: eero's own form also sends the current Thread on/off state. */
  setThreadCredentialSync: (nid: string, on: boolean, threadEnabled?: boolean) =>
    request('PUT', `${N(nid)}/thread`, { enable_credential_syncing: on, ...(threadEnabled === undefined ? {} : { thread_enable: threadEnabled }) }),
  resetThread: (nid: string) => request('POST', `${N(nid)}/thread`),
  setBuiltIn: (nid: string, enabled: boolean) => request('PUT', `${N(nid)}/proxied_nodes`, { enabled }),
  setDdns: (nid: string, enabled: boolean) => request('PUT', `${N(nid)}/ddns/${enabled ? 'enable' : 'disable'}`),
  setAdblock: (nid: string, enable: boolean) => request('POST', `${N(nid)}/dns_policies/adblock`, { enable }),
  setMalware: (nid: string, block_malware: boolean) => request('POST', `${N(nid)}/dns_policies/network`, { block_malware }),

  // ---- reservations & ports ----
  addReservation: (nid: string, r: { ip: string; mac: string; description: string }) => request('POST', `${N(nid)}/reservations`, r),
  deleteReservation: (nid: string, r: any) => request('DELETE', r.url || `${N(nid)}/reservations/${idFromUrl(r.url)}`),
  // eero advertises /2.3/…/forwards for this network; /2.2 is what Zero+ has always used.
  addForward: (nid: string, f: Record<string, unknown>) => firstThatWorks([
    () => request('POST', `${N(nid)}/forwards`, f),
    () => request('POST', `/2.3/networks/${nid}/forwards`, f),
  ]),
  /** Like Mesh UI: always send the forward's full body (eero may replace the row with what it gets). */
  updateForward: (nid: string, f: any, patch: Record<string, unknown>) => request('PUT', f.url || `${N(nid)}/forwards/${idFromUrl(f.url)}`, {
    ip: f.ip, gateway_port: String(f.gateway_port), client_port: String(f.client_port), protocol: f.protocol, description: f.description, enabled: f.enabled !== false,
    ...patch,
  }),
  deleteForward: (nid: string, f: any) => request('DELETE', f.url || `${N(nid)}/forwards/${idFromUrl(f.url)}`),

  // ---- updates ----
  runUpdate: (nid: string) => request('POST', `${N(nid)}/updates`),
  setUpdateHour: (nid: string, hour: number) => request('POST', `${N(nid)}/updates/preferred_update_hour`, { preferred_update_hour: hour }),
  releaseNotes: async (manifestUrl: string) => (mode === 'demo' || !bridge ? (await import('./demo')).demoManifest() : unwrap(bridge.app.fetchPublic(manifestUrl))),

  // ---- admins ----
  createInvite: (nid: string) => request('POST', `${N(nid)}/invites`, { invite_role: 'admin' }),
  cancelInvite: (nid: string, id: string) => request('DELETE', `${N(nid)}/invites/${encodeURIComponent(id)}`),
  removeAdmin: (nid: string, userId: string) => request('DELETE', `${N(nid)}/admins/${encodeURIComponent(userId)}`),

  // ---- actions ----
  speedtest: (nid: string) => request('POST', `${N(nid)}/speedtest`),
  rebootNetwork: (nid: string) => request('POST', `${N(nid)}/reboot`),
  runDiagnostics: (nid: string, symptom?: string) => request('POST', `${N(nid)}/diagnostics`, symptom ? { symptom } : {}),

  // ---- eeros ----
  rebootEero: (eeroUrl: string) => request('POST', `/2.2/eeros/${idFromUrl(eeroUrl)}/reboot`),
  setEeroLed: (eeroUrl: string, led_on: boolean) => request('PUT', `/2.2/eeros/${idFromUrl(eeroUrl)}/led`, { led_on }),
  setEeroBrightness: (e: any, led_brightness: number) => request('PUT', e.resources?.led_action ?? `${e.url}/led`, { led_brightness }, { form: true }),
  renameEero: (e: any, location: string) => request('PUT', e.url, { location }, { form: true }),
  findEero: (e: any) => request('POST', `/2.2/eeros/${encodeURIComponent(e.serial || idFromUrl(e.url))}/led_cycle`, { 'colors[]': ['blue', 'white'], duration: 30, time_per_color: 1 }, { form: true }),
  portAction: (e: any, port: number, action: string) => request('POST', `${e.url}/ports/${port}/action`, { action }),

  // ---- devices (/2.3 — /2.2 answers 200 and ignores the change) ----
  updateDevice: (nid: string, d: any, patch: Record<string, unknown>) => firstThatWorks([
    () => request('PUT', `/2.3/networks/${nid}/devices/${deviceKey(d)}`, patch),
    ...(deviceUrl(d) ? [() => request('PUT', deviceUrl(d)!, patch)] : []),
  ]).then((r) => { pausedChanged(`device:${String(d?.mac ?? '').replace(/[^0-9a-f]/gi, '').toLowerCase()}`, patch); return r; }),
  /**
   * Move a device into a profile, or out of its profile ("No profile").
   * Verified live: moving in works with PUT device { profile: { url } }. Moving out must
   * rewrite the old profile's member list without the device; pointing the device at the
   * default profile leaves eero's Unassigned list out of step, and eero refuses edits to
   * the default profile's members (400).
   */
  setDeviceProfile: async (nid: string, d: any, profileUrl: string | null) => {
    if (profileUrl) return firstThatWorks([
      () => request('PUT', `/2.3/networks/${nid}/devices/${deviceKey(d)}`, { profile: { url: profileUrl } }),
      ...(deviceUrl(d) ? [() => request('PUT', deviceUrl(d)!, { profile: { url: profileUrl } })] : []),
    ]);
    const all = await rawProfiles(nid);
    const current = all.find((p) => !p.default && (p.url === d.profile?.url || (p.devices ?? []).some((x: any) => x.mac === d.mac || x.url === d.url)));
    if (!current) return null; // already unassigned
    const keep = (current.devices ?? []).filter((x: any) => x.mac !== d.mac && x.url !== d.url).map((x: any) => ({ url: x.url }));
    return request('PUT', current.url, { devices: keep });
  },
  /**
   * Live per-device rates. eero answers with `next_burst`; device.usage is live from then
   * for about 14 s and decays to zero afterwards, so poll inside that window and keep the
   * read with the most devices reporting. Returns MAC → { down, up } (empty when eero sent none).
   */
  liveRates: async (nid: string, onWait?: (secondsLeft: number) => void) => {
    const r: any = await request('POST', `${N(nid)}/burst_reporters`);
    const posted = Date.now();
    const nb = r?.next_burst ? Date.parse(r.next_burst) : NaN;
    const due = Math.max(Number.isFinite(nb) ? nb : 0, posted + 12_000);
    let best = new Map<string, { down: number; up: number }>();
    while (Date.now() < due + 14_000) {
      if (Date.now() >= due - 1000) {
        const devices = list(await request('GET', `${N(nid)}/devices`));
        const now = new Map<string, { down: number; up: number }>();
        for (const d of devices) {
          const down = Number(d.usage?.down_mbps) || 0, up = Number(d.usage?.up_mbps) || 0;
          if (d.connected && down + up > 0) now.set(String(d.mac).toLowerCase(), { down, up });
        }
        if (now.size > best.size) best = now;
      } else onWait?.(Math.ceil((due - Date.now()) / 1000));
      await new Promise((res) => setTimeout(res, 2000));
    }
    return best;
  },
  blockDevice: (nid: string, d: any) => request('POST', `${N(nid)}/blacklist`, { mac: d.mac }, { form: true }),
  // Mesh UI addresses the blocked device by its MAC without separators.
  // Mesh UI sends the MAC without separators; eero's apps send it exactly as listed (aa:bb:…).
  unblockDevice: (nid: string, d: any) => firstThatWorks([
    () => request('DELETE', `${N(nid)}/blacklist/${String(d.mac).replace(/[:-]/g, '').toLowerCase()}`),
    () => request('DELETE', `${N(nid)}/blacklist/${encodeURIComponent(String(d.mac))}`),
  ]),

  // ---- profiles ----
  createProfile: (nid: string, name: string, deviceUrls: string[]) =>
    request('POST', `${N(nid)}/profiles`, { name, paused: false, devices: deviceUrls.map((url) => ({ url })) }),
  updateProfile: (nid: string, p: any, patch: Record<string, unknown>) =>
    request('PUT', p.url || `${N(nid)}/profiles/${idFromUrl(p.url)}`, patch).then((r) => { pausedChanged(`profile:${idFromUrl(p.url)}`, patch); return r; }),
  deleteProfile: (nid: string, p: any) => request('DELETE', p.url || `${N(nid)}/profiles/${idFromUrl(p.url)}`),
  setProfileFilter: (nid: string, p: any, key: string, value: boolean) =>
    request('POST', `${N(nid)}/dns_policies/profiles/${idFromUrl(p.url)}`, { [key]: value }),
  addProfileSchedule: (p: any, s: ScheduleInput) => request('POST', `${p.url}/schedules`, scheduleBody(s, true)),
  deleteProfileSchedule: (p: any, s: any) => request('DELETE', s.url ?? `${p.url}/schedules/${s.id}`),
  /** eero's built-in Unassigned profile (devices in no profile). */
  defaultProfile: (nid: string) => rawProfiles(nid).then((all) => all.find((p) => p.default) ?? null),
};

/** Account, notifications, coverage, IPv6 rules, scoped usage and the destructive owner actions. */
export const eeroMore = {
  // ---- account (form bodies under /2.2/account) ----
  setAccountName: (name: string) => request('PUT', '/2.2/account/name', { name }, { form: true }),
  setAccountEmail: (email: string) => request('PUT', '/2.2/account/email', { email }, { form: true }),
  verifyAccountEmail: (code: string) => request('POST', '/2.2/account/email/verify', { code }, { form: true }),
  setAccountPhone: (phone: string) => request('PUT', '/2.2/account/phone', { phone }, { form: true }),
  verifyAccountPhone: (code: string) => request('POST', '/2.2/account/phone/verify', { code }, { form: true }),
  setMarketingEmails: (on: boolean) => request('PUT', '/2.2/account/consents', { marketing_emails: on }, { form: true }),
  setPushAlerts: (p: { networkOffline: boolean; nodeOffline: boolean }) => request('PUT', '/2.2/account/push_settings', p),
  deleteAccount: () => request('DELETE', '/2.2/account'),

  // ---- notifications ----
  notifications: (nid: string) => request('GET', `${N(nid)}/notifications_history?limit=50`).then((r) => list(r?.notifications ?? r)),
  hasUnread: (nid: string) => request('GET', `${N(nid)}/notifications/has_unread`).then((r: any) => (typeof r === 'boolean' ? r : r?.has_unread === true)),
  markRead: (nid: string) => request('POST', `${N(nid)}/notifications/mark_read`),
  notificationSettings: (nid: string) => request('GET', `${N(nid)}/notifications`),
  setNotificationSettings: (nid: string, s: Record<string, boolean>) => request('PUT', `${N(nid)}/notifications`, s),

  // ---- coverage & placement ----
  coverageScan: (nid: string) => optional(request('GET', `/2.4/networks/${nid}/placement/wifi_coverage_scan?allDevices=true`)),
  // eero refuses this scan (403) on many networks; once refused, don't ask again this session.
  generationScan: (nid: string) => optionalOnce(`genscan:${nid}`, () => request('GET', `/2.4/networks/${nid}/placement/wifi_generation_scan?allDevices=true`)),
  startPlacementTest: (nid: string, e: any) => request('POST', `/2.3/networks/${nid}/placement_test/${encodeURIComponent(e.serial || idFromUrl(e.url))}`),
  placementResult: (nid: string, e: any) => request('GET', `/2.3/networks/${nid}/placement_test/${encodeURIComponent(e.serial || idFromUrl(e.url))}`),

  // ---- IPv6 firewall rules (pinholes) & reservation edits ----
  pinholes: (nid: string) => request('GET', `${N(nid)}/routing`).then((r: any) => list(r?.pinholes)),
  addPinhole: (nid: string, devUrl: string, protocol: string, port: string) =>
    request('POST', `${N(nid)}/ipv6/pinholes`, { device: devUrl, protocol, port }),
  deletePinhole: (p: any) => request('DELETE', p.url),
  updateReservation: (r: any, patch: { ip: string; description: string }) => request('PUT', r.url, { description: patch.description, mac: r.mac, ip: patch.ip }),
  deleteReservationWithForwards: (r: any, removeForwards: boolean) => request('DELETE', `${r.url}?delete_forwards=${removeForwards}`),

  // ---- usage for one eero / profile / device (same series shape as the network) ----
  scopedUsage: (nid: string, scope: 'eeros' | 'profiles' | 'devices', id: string, cadence: string, start: string, end: string, timezone?: string) =>
    request('GET', `${N(nid)}/data_usage/${scope}/${encodeURIComponent(id)}?${qs({ start, end, cadence, timezone })}`).then(usagePoints),

  // ---- profile block lists (eero Plus custom domain blocking) ----
  /** Every custom-blocked domain on the network with the profiles it applies to. */
  contentFilterLists: (nid: string) => request('GET', `${N(nid)}/dns_policies/advanced_content_filter`),
  /**
   * Block (or with remove=true, unblock) one domain for one or more profiles. eero takes one
   * domain per request; there's no DELETE, removal is is_delete on the same PUT.
   */
  setProfileDomainBlocked: (nid: string, domain: string, profileUrls: string[], remove = false) =>
    request('PUT', `${N(nid)}/dns_policies/profiles/blocked`, { domain, profiles: profileUrls, ...(remove ? { is_delete: true } : {}) }),
  /** Same shape for the allow list: devices in these profiles can always reach the domain. */
  setProfileDomainAllowed: (nid: string, domain: string, profileUrls: string[], remove = false) =>
    request('PUT', `${N(nid)}/dns_policies/profiles/allowed`, { domain, profiles: profileUrls, ...(remove ? { is_delete: true } : {}) }),

  // ---- integrations & Thread secrets ----
  startZigbeeDiscovery: (nid: string) => request('POST', `/2.3/networks/${nid}/shh/start_zigbee_discovery`),
  unlinkAmazon: (nid: string) => request('POST', `/2.2/amazon/networks/${nid}/account_unlink`),

  // ---- destructive owner actions ----
  transferNetwork: (nid: string, t: { name: string; email?: string; phone?: string }) => request('POST', `${N(nid)}/transfer`, t, { form: true }),
  deleteNetwork: (nid: string) => request('DELETE', N(nid)),
  removeEero: (e: any) => request('DELETE', e.url),
};

export interface ScheduleInput { name: string; days: string[]; start: string; end: string; enabled?: boolean }
export const DAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
/** eero wants capitalized full day names. Power schedules use start_time/end_time; profile schedules use start/end. */
function scheduleBody(s: ScheduleInput, profile = false) {
  return profile
    ? { name: s.name, days: s.days, start: s.start, end: s.end, enabled: s.enabled ?? true }
    : { name: s.name, days: s.days, start_time: s.start, end_time: s.end, enabled: s.enabled ?? true };
}

/** A read that resolves null on 403/404/405 (feature not on this network or role). */
/** Like optional(), but remembers a refusal so the request isn't repeated on every visit. */
const refused = new Set<string>();
function optionalOnce<T>(key: string, fn: () => Promise<T>): Promise<T | null> {
  if (refused.has(key)) return Promise.resolve(null);
  return fn().catch((e) => {
    if (e instanceof ApiError && [403, 404, 405].includes(e.status)) { refused.add(key); return null; }
    throw e;
  });
}

function optional<T>(p: Promise<T>): Promise<T | null> {
  return p.catch((e) => {
    if (e instanceof ApiError && [403, 404, 405].includes(e.status)) return null;
    throw e;
  });
}

export const auth = {
  status: () => unwrap(bridge!.auth.status()),
  login: (id: string) => unwrap(bridge!.auth.login(id)),
  resend: () => unwrap(bridge!.auth.resend()),
  verify: (code: string, remember: boolean) => unwrap(bridge!.auth.verify(code, remember)),
  logout: () => unwrap(bridge!.auth.logout()),
  amazon: (remember: boolean) => unwrap(bridge!.auth.amazon!(remember)),
  eeroWebsite: (remember: boolean) => unwrap(bridge!.auth.eeroWebsite!(remember)),
};

const WEB_INFO: AppInfo = {
  name: 'Zero+', version: '1.0.0', packaged: false, electron: '—', chrome: navigator.userAgent.match(/Chrome\/([\d.]+)/)?.[1] ?? '—',
  node: '—', v8: '—', platform: 'web', arch: '—', osRelease: '—', locale: navigator.language, userData: '—', updaterAvailable: false,
};

export const appApi = {
  /** The weekly summary (demo mode: a made-up one). */
  weeklySummary: async (): Promise<WeeklySummary | null> => {
    if (getMode() === 'demo' || !bridge?.app.weeklySummary) return (await import('./demo')).demoWeeklySummary();
    return unwrap(bridge.app.weeklySummary());
  },
  info: () => (bridge ? unwrap(bridge.app.info()) : Promise.resolve(WEB_INFO)),
  getPrefs: () => (bridge ? unwrap(bridge.app.getPrefs()) : Promise.resolve(null)),
  setPrefs: (patch: Partial<Prefs>) => (bridge ? unwrap(bridge.app.setPrefs(patch)) : Promise.resolve(null)),
  netcheck: () => (bridge ? unwrap(bridge.app.netcheck()) : Promise.reject(new ApiError({ message: 'Connection checks run in the desktop app.' }))),
  apiLog: () => (bridge ? unwrap(bridge.apiLog()) : Promise.resolve([] as ApiLogEntry[])),
  clearApiLog: () => (bridge ? unwrap(bridge.clearApiLog()) : Promise.resolve(true)),
  copy: async (text: string) => {
    if (bridge) return unwrap(bridge.app.copy(text));
    await navigator.clipboard.writeText(text);
    return true;
  },
  openExternal: (url: string) => (bridge ? unwrap(bridge.app.openExternal(url)) : Promise.resolve(window.open(url, '_blank'))),
};
