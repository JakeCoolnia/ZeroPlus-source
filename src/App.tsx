import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import {
  Activity, AppWindow, ArchiveRestore, ArrowLeftRight, Bell, Check, ChevronDown, CircleAlert, Globe, Info, LayoutDashboard, Loader2, LogOut,
  RefreshCw, Router, Share2, Signal, SlidersHorizontal, Smartphone, Trash2, UserRound, UserRoundCog, Users, Wifi, Wrench, X,
} from 'lucide-react';
import { useZeroAlerts } from './lib/alerts';
import { ZeroAlertList, useMarkSeenWhileOpen } from './components/ZeroAlerts';
import { useAction, useApp, useUi, useDevices, useEeros, useHasUnread, useNetwork, useNotificationSettings, useNotifications, useProfiles } from './state';
import { Button, Drawer, Empty, Modal, Segmented, SettingRow, Skeleton, Toggle, cx } from './components/ui';
import { eeroMore, idFromUrl } from './lib/api';
import { recordSignals } from './lib/signalHistory';
import { timeAgo } from './lib/format';
import Login from './pages/Login';
import Overview from './pages/Overview';
import { ALERT_LABELS, alertKeys } from './lib/alertLabels';

/**
 * Pages load on demand, so Zero+ starts with less to read. They're fetched in the background
 * right after startup, so moving between pages is still instant. The Overview and the sign-in
 * page are built in: one of them is always the first screen, and loading the sign-in page on
 * demand made it about 300 ms slower to appear (measured in 1.4.7).
 */
const PAGES = {
  devices: () => import('./pages/Devices'),
  account: () => import('./pages/settings/Account'),
  internet: () => import('./pages/Internet'),
  eeros: () => import('./pages/Eeros'),
  profiles: () => import('./pages/Profiles'),
  signal: () => import('./pages/Signal'),
  activity: () => import('./pages/Activity'),
  map: () => import('./pages/NetworkMap'),
  wifi: () => import('./pages/settings/WifiNetwork'),
  guest: () => import('./pages/settings/GuestNetwork'),
  advanced: () => import('./pages/settings/AdvancedNetwork'),
  reservations: () => import('./pages/settings/Reservations'),
  updates: () => import('./pages/settings/UpdatesAdmins'),
  backup: () => import('./pages/settings/Backup'),
  troubleshooting: () => import('./pages/settings/Troubleshooting'),
  application: () => import('./pages/settings/Application'),
};
const Devices = lazy(PAGES.devices);
const Account = lazy(PAGES.account);
const Internet = lazy(PAGES.internet);
const Eeros = lazy(PAGES.eeros);
const Profiles = lazy(PAGES.profiles);
const SignalPage = lazy(PAGES.signal);
const ActivityPage = lazy(PAGES.activity);
const NetworkMap = lazy(PAGES.map);
const WifiNetwork = lazy(PAGES.wifi);
const GuestNetwork = lazy(PAGES.guest);
const AdvancedNetwork = lazy(PAGES.advanced);
const Reservations = lazy(PAGES.reservations);
const UpdatesAdmins = lazy(PAGES.updates);
const Backup = lazy(PAGES.backup);
const Troubleshooting = lazy(PAGES.troubleshooting);
const Application = lazy(PAGES.application);
const preloadPages = () => { for (const load of Object.values(PAGES)) load().catch(() => {}); };
import { BrandMark } from './components/BrandMark';
import { WhatsNewOnLaunch } from './components/WhatsNew';
import { PageErrorBoundary } from './components/ErrorBoundary';
import { QuickSearch, QuickSearchButton } from './components/QuickSearch';
import { OfflineBanner, useCloudDown } from './components/Offline';
import { lastDataAt } from './lib/query';

export const NAV = [
  {
    section: 'Network',
    items: [
      { id: 'overview', label: 'Overview', icon: LayoutDashboard, el: Overview },
      { id: 'internet', label: 'Internet', icon: Globe, el: Internet },
      { id: 'eeros', label: 'eeros', icon: Router, el: Eeros, count: 'eeros' },
      { id: 'devices', label: 'Devices', icon: Smartphone, el: Devices, count: 'devices' },
      { id: 'map', label: 'Network map', icon: Share2, el: NetworkMap },
      { id: 'profiles', label: 'Profiles', icon: Users, el: Profiles, count: 'profiles' },
      { id: 'signal', label: 'Signal', icon: Signal, el: SignalPage },
      { id: 'activity', label: 'Activity', icon: Activity, el: ActivityPage },
    ],
  },
  {
    section: 'Settings',
    items: [
      { id: 'wifi', label: 'Wi‑Fi network', icon: Wifi, el: WifiNetwork },
      { id: 'guest', label: 'Guest network', icon: Users, el: GuestNetwork },
      { id: 'advanced', label: 'Advanced network', icon: SlidersHorizontal, el: AdvancedNetwork },
      { id: 'reservations', label: 'Reservations & ports', icon: ArrowLeftRight, el: Reservations },
      { id: 'updates', label: 'Updates & admins', icon: UserRoundCog, el: UpdatesAdmins },
      { id: 'backup', label: 'Backup & restore', icon: ArchiveRestore, el: Backup },
      { id: 'troubleshooting', label: 'Troubleshooting', icon: Wrench, el: Troubleshooting },
      { id: 'account', label: 'Account', icon: UserRound, el: Account },
      { id: 'application', label: 'Application', icon: AppWindow, el: Application },
    ],
  },
] as const;

const ALL = NAV.flatMap((s) => s.items.map((i) => ({ ...i, section: s.section })));

export default function App() {
  const app = useApp();
  if (app.auth === 'loading') {
    return <div className="boot"><Loader2 className="spin" size={22} /></div>;
  }
  return (
    <>
      {app.auth === 'signedIn' ? <Shell /> : <Login />}
      <Toasts />
      <ConfirmDialog />
    </>
  );
}

function Shell() {
  const { page, go, mode, refreshAll } = useApp();
  const current = ALL.find((p) => p.id === page) ?? ALL[0];
  const Page = current.el;
  const [spinning, setSpinning] = useState(false);
  const contentRef = useRef<HTMLDivElement>(null);
  useEffect(() => { contentRef.current?.scrollTo({ top: 0 }); }, [page]);
  // Fetch the other pages once the first one is on screen.
  useEffect(() => {
    const id = window.requestIdleCallback(preloadPages, { timeout: 3000 });
    return () => window.cancelIdleCallback(id);
  }, []);

  return (
    <div className="shell">
      <Sidebar active={current.id} onNav={go} />
      <main className="main">
        <header className="topbar drag">
          <div className="crumbs"><span>{current.section}</span><span>/</span><b>{current.label}</b></div>
          <div className="topbar-right">
            <QuickSearchButton />
            {mode === 'demo' && <span className="demo-pill" title="You are exploring sample data. Changes are not sent to eero.">Demo mode</span>}
            <UpdatedAgo />
            <NotificationsBell />
            <Button size="sm" variant="ghost" icon={RefreshCw} loading={spinning} title="Refresh all data"
              onClick={async () => { setSpinning(true); await refreshAll(); setSpinning(false); }} />
          </div>
        </header>
        <div className="content" ref={contentRef}>
          <OfflineBanner />
          <PageErrorBoundary key={current.id} page={current.label}>
            <Suspense fallback={<div className="page"><Skeleton h={34} w={260} /><div className="mt-16"><Skeleton h={220} /></div></div>}><Page /></Suspense>
          </PageErrorBoundary>
        </div>
      </main>
      <WhatsNewOnLaunch />
      <QuickSearch />
    </div>
  );
}

/** "Updated 2 min ago": ticks on its own so the open page doesn't re-render every 30 s. */
function UpdatedAgo() {
  const { lastRefresh } = useUi(); // re-renders after each refresh
  const down = useCloudDown();
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick((x) => x + 1), 30000); return () => clearInterval(t); }, []);
  // When data last actually arrived (a refresh that failed doesn't count).
  const at = lastDataAt() || lastRefresh;
  return <span className="muted" style={{ fontSize: 12 }} title={down ? 'eero’s servers can’t be reached right now' : undefined}>{down ? 'Last updated' : 'Updated'} {timeAgo(new Date(at).toISOString())}</span>;
}

function Sidebar({ active, onNav }: { active: string; onNav(id: string): void }) {
  const { account, mode, signOut } = useApp();
  const { data: eeros } = useEeros();
  const { data: devices } = useDevices();
  const { data: profiles } = useProfiles();
  // Sample signal strength whenever the device list loads (eero keeps no history).
  useEffect(() => { if (devices) recordSignals(devices); }, [devices]);
  const counts: Record<string, number | undefined> = {
    eeros: eeros?.length,
    devices: devices?.filter((d) => d.connected).length,
    profiles: profiles?.length,
  };
  const name = account?.name || account?.email?.value || 'eero account';
  const initials = String(name).split(/\s+/).map((s: string) => s[0]).slice(0, 2).join('').toUpperCase();

  return (
    <aside className="sidebar">
      <div className="brand drag">
        <BrandMark />
        <span className="brand-name">Zero+</span>
        <span className="brand-tag">for eero</span>
      </div>
      <NetworkSwitcher />
      <nav className="nav">
        {NAV.map((s) => (
          <div key={s.section}>
            <div className="nav-section">{s.section}</div>
            {s.items.map((i) => {
              const Icon = i.icon;
              const c = 'count' in i ? counts[i.count] : undefined;
              return (
                <button key={i.id} className={cx('nav-item', active === i.id && 'active')} onClick={() => onNav(i.id)}>
                  <Icon size={17} />
                  <span>{i.label}</span>
                  {c != null && <span className="nav-count">{c}</span>}
                </button>
              );
            })}
          </div>
        ))}
      </nav>
      <div className="account-chip">
        <span className="avatar">{initials || '?'}</span>
        <div className="who">
          <b>{name}</b>
          <span>{mode === 'demo' ? 'Demo account' : account?.phone?.value || account?.email?.value || 'Signed in'}</span>
        </div>
        <button className="icon-btn" title="Sign out" onClick={signOut}><LogOut size={15} /></button>
      </div>
    </aside>
  );
}

function NetworkSwitcher() {
  const { networks, nid, setNid } = useApp();
  const { data: net } = useNetwork();
  const [open, setOpen] = useState(false);
  const cloudDown = useCloudDown();
  const online = net?.health?.internet?.isp_up !== false && net?.status !== 'disconnected';
  const current = networks.find((n) => idFromUrl(n.url) === nid);
  return (
    <div className="net-switch">
      <button className="net-switch-btn" onClick={() => networks.length > 1 && setOpen((o) => !o)} title={networks.length > 1 ? 'Switch network' : undefined}>
        <span className="net-ico"><Wifi size={16} /></span>
        <span style={{ minWidth: 0, flex: 1 }}>
          <div className="net-name">{net?.name || current?.name || 'Network'}</div>
          <div className="net-sub">
            <span className={cx('dot', cloudDown ? 'dot-warn' : online ? 'dot-good' : 'dot-bad')} style={{ width: 6, height: 6 }} />
            {cloudDown ? 'Can’t reach eero' : online ? 'Online' : 'Offline'}{networks.length > 1 && ` · ${networks.length} networks`}
          </div>
        </span>
        {networks.length > 1 && <ChevronDown size={15} className="muted" />}
      </button>
      {open && (
        <div className="net-menu">
          {networks.map((n) => {
            const id = idFromUrl(n.url);
            return (
              <button key={id} onClick={() => { setNid(id); setOpen(false); }}>
                <Wifi size={14} className="muted" />
                <span style={{ flex: 1 }}>{n.name || id}</span>
                {id === nid && <Check size={14} />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

type BellTab = 'list' | 'zero' | 'settings';
/**
 * Bell with an unread dot (eero's network-wide notifications, or new Zero+ alerts); opens eero's
 * notification history, Zero+'s own alert history, and eero's alert switches.
 */
function NotificationsBell() {
  const { nid, go } = useApp();
  const { data: unread } = useHasUnread();
  const zero = useZeroAlerts();
  const [open, setOpen] = useState(false);
  // Remembers the tab between openings (and restarts) on this PC.
  const [tab, setTabState] = useState<BellTab>(() => {
    try { const t = localStorage.getItem('zeroplus.notificationsTab'); return t === 'settings' || t === 'zero' ? t : 'list'; } catch { return 'list'; }
  });
  const setTab = (t: BellTab) => {
    setTabState(t);
    try { localStorage.setItem('zeroplus.notificationsTab', t); } catch { /* not important */ }
  };
  const { data: items, loading } = useNotifications();
  const { data: settings } = useNotificationSettings();
  const { run, busy } = useAction();
  useMarkSeenWhileOpen(open && tab === 'zero', zero.unseen, zero.markSeen);
  const footer = tab === 'list' && unread
    ? <Button variant="primary" icon={Check} loading={busy === 'read'} onClick={() => run('read', () => eeroMore.markRead(nid!), 'All marked read.')}>Mark all read</Button>
    : tab === 'zero' && zero.items.length ? <Button variant="ghost" icon={Trash2} loading={busy === 'clear'} onClick={() => run('clear', zero.clear, 'Alert history cleared.')}>Clear history</Button> : undefined;
  return (
    <>
      <Button size="sm" variant="ghost" icon={Bell} title={zero.unseen ? `Notifications (${zero.unseen} new from Zero+)` : 'Notifications'} onClick={() => setOpen(true)} style={{ position: 'relative' }}>
        {unread || zero.unseen ? <span className="bell-dot" /> : null}
      </Button>
      <Drawer open={open} title="Notifications" onClose={() => setOpen(false)} footer={footer}>
        <Segmented<BellTab> value={tab} onChange={setTab} options={[
          { value: 'list', label: 'From eero' },
          { value: 'zero', label: 'From Zero+', count: zero.unseen || undefined },
          { value: 'settings', label: 'Alert settings' },
        ]} />
        {/* Built only while the panel is open (the top bar re-renders often). */}
        {open && <div className="mt-16">
          {tab === 'zero' ? (
            <ZeroAlertList items={zero.items} seenAt={zero.seenAt} onOpen={(page) => { setOpen(false); go(page); }} />
          ) : tab === 'list' ? (
            loading ? <Skeleton h={200} /> : !(items ?? []).length ? <Empty icon={Bell} title="No notifications" /> : (
              <div className="feed">
                {(items ?? []).map((n: any) => (
                  <div key={n.uuid ?? n.created_at} className="feed-item" style={{ alignItems: 'flex-start' }}>
                    <span className="feed-ico stat-icon tone-accent"><Bell size={14} /></span>
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ fontWeight: 580 }}>{n.title ?? 'Notification'}</div>
                      {n.body && n.body !== n.title && <div className="muted" style={{ fontSize: 12.5 }}>{n.body}</div>}
                    </div>
                    <span className="when">{timeAgo(n.created_at)}</span>
                  </div>
                ))}
              </div>
            )
          ) : !settings ? <Skeleton h={200} /> : alertKeys(settings).map((k) => (
            <SettingRow key={k} title={ALERT_LABELS[k]?.[0] ?? k} desc={ALERT_LABELS[k]?.[1]}>
              <Toggle checked={!!settings[k]} disabled={busy === `a:${k}`} label={k} onChange={(v) => run(`a:${k}`, () => eeroMore.setNotificationSettings(nid!, { [k]: v }), 'Alert setting saved.')} />
            </SettingRow>
          ))}
        </div>}
      </Drawer>
    </>
  );
}

function Toasts() {
  const { toasts, dismissToast } = useUi();
  return (
    <div className="toasts">
      {toasts.map((t) => {
        const Icon = t.tone === 'good' ? Check : t.tone === 'bad' ? CircleAlert : Info;
        return (
          <div key={t.id} className={`toast toast-${t.tone}`} role="status">
            <Icon size={16} />
            <span>{t.text}</span>
            {t.action && <button type="button" className="toast-action" onClick={() => { dismissToast(t.id); t.action!.run(); }}>{t.action.label}</button>}
            <button className="icon-btn" onClick={() => dismissToast(t.id)} aria-label="Dismiss"><X size={13} /></button>
          </div>
        );
      })}
    </div>
  );
}

function ConfirmDialog() {
  const { confirmState: c } = useUi();
  if (!c) return null;
  return (
    <Modal open title={c.title} onClose={() => c.resolve(false)} width={440}
      footer={<>
        <Button variant="ghost" onClick={() => c.resolve(false)}>Cancel</Button>
        <Button variant={c.danger ? 'danger' : 'primary'} onClick={() => c.resolve(true)} autoFocus>{c.confirmLabel || 'Confirm'}</Button>
      </>}>
      {c.body}
    </Modal>
  );
}
