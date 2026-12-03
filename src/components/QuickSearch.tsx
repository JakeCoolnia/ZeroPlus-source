import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ArrowRight, Gauge, Moon, Pause, Play, Power, RefreshCw, RotateCcw, Router, Search, Settings2, Smartphone, Sparkles, Sun, Users, type LucideIcon, Timer } from 'lucide-react';
import { useAction, useApp, useDevices, useEeros, useGuard, useProfiles } from '../state';
import { eero, macKey } from '../lib/api';
import { deviceTarget, profileTarget } from '../lib/pauseTimers';
import { timedPause } from './PauseFor';
import { deviceName } from '../lib/format';
import { useNotes } from '../lib/notes';
import { requestFocus } from '../lib/focus';
import { resolveTheme } from '../lib/theme';
import { useWake } from '../pages/Devices';
import { NAV } from '../App';
import { cx } from './ui';

/** Settings people look for by name, and the page each one lives on. */
const SETTINGS: { label: string; page: string; words: string }[] = [
  { label: 'Wi‑Fi name and password', page: 'wifi', words: 'ssid wifi password network name qr code share join' },
  { label: 'Wi‑Fi security (WPA2 / WPA3)', page: 'wifi', words: 'wpa wpa3 security band' },
  { label: 'Guest network', page: 'guest', words: 'guest visitors password qr' },
  { label: 'DNS servers', page: 'advanced', words: 'dns cloudflare google quad9 custom' },
  { label: 'IPv6', page: 'advanced', words: 'ipv6 internet' },
  { label: 'UPnP', page: 'advanced', words: 'upnp gaming nat ports' },
  { label: 'SQM (optimise for gaming and calls)', page: 'advanced', words: 'sqm bufferbloat lag gaming calls latency' },
  { label: 'Bridge mode', page: 'advanced', words: 'bridge router mode nat' },
  { label: 'DHCP address range', page: 'advanced', words: 'dhcp subnet ip range lease' },
  { label: 'Port forwarding', page: 'reservations', words: 'port forward forwarding open ports nat' },
  { label: 'IP reservations', page: 'reservations', words: 'ip reservation static fixed address' },
  { label: 'eeroOS updates', page: 'updates', words: 'firmware update eeroos release notes' },
  { label: 'Admins and invites', page: 'updates', words: 'admin invite owner transfer' },
  { label: 'Backup and restore', page: 'backup', words: 'backup restore export import' },
  { label: 'Health check and guides', page: 'troubleshooting', words: 'troubleshoot health slow drops fix help' },
  { label: 'Report a problem with Zero+', page: 'troubleshooting', words: 'bug report issue github feedback' },
  { label: 'eero diagnostics', page: 'troubleshooting', words: 'diagnostics test' },
  { label: 'Theme and accent colour', page: 'application', words: 'theme dark light oled accent colour color appearance' },
  { label: 'Quiet hours', page: 'application', words: 'quiet hours night alerts do not disturb' },
  { label: 'Desktop alerts', page: 'application', words: 'alerts notifications tray' },
  { label: 'Start with Windows', page: 'application', words: 'startup login tray background' },
  { label: 'App updates', page: 'application', words: 'update version check what’s new changelog' },
  { label: 'Internet plan', page: 'internet', words: 'plan speed isp nbn' },
  { label: 'Automatic speed tests', page: 'internet', words: 'speed test schedule automatic report provider' },
  { label: 'Internet outage log', page: 'internet', words: 'outage down offline log report' },
  { label: 'Monthly data allowance', page: 'internet', words: 'data cap allowance usage quota' },
  { label: 'Your account', page: 'account', words: 'account name email phone' },
];

/**
 * Page id → its name in the sidebar. Worked out on first use, not at import time: App imports
 * this file, so NAV isn't defined yet while this module loads.
 */
let pageLabels: Record<string, string> | null = null;
const pageLabel = (id: string) =>
  (pageLabels ??= Object.fromEntries(NAV.flatMap((n) => n.items.map((i): [string, string] => [i.id, i.label]))))[id];

interface Item {
  id: string;
  group: string;
  icon: LucideIcon;
  label: string;
  sub?: string;
  hay: string; // lower-case text to match against
  run(): void;
  extra?: ReactNode; // inline buttons (pause, wake)
}

/** Every word of the query must appear somewhere; earlier and whole-word matches rank higher. */
function score(q: string[], it: Item) {
  let s = 0;
  for (const w of q) {
    const i = it.hay.indexOf(w);
    if (i < 0) return -1;
    s += i === 0 ? 30 : it.hay[i - 1] === ' ' ? 18 : 6;
  }
  return s - it.label.length * 0.05;
}

/**
 * Quick search (Ctrl+K): jump to any page, setting, device, eero or profile, or run a common
 * action, from the keyboard. Also handles Ctrl+R / F5 (refresh) and Ctrl+, (settings).
 */
export function QuickSearch() {
  const { go, refreshAll, speedtest, prefs, updatePrefs, nid, toast } = useApp();
  const { data: devices } = useDevices();
  const { data: eeros } = useEeros();
  const { data: profiles } = useProfiles();
  const notes = useNotes();
  const { run } = useAction();
  const guard = useGuard();
  const { wake } = useWake();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  // Global shortcuts.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === 'k') { e.preventDefault(); setOpen((o) => !o); return; }
      if ((mod && e.key.toLowerCase() === 'r') || e.key === 'F5') { e.preventDefault(); refreshAll().then(() => toast('Refreshed.', 'info')); return; }
      if (mod && e.key === ',') { e.preventDefault(); go('application'); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [go, refreshAll, toast]);

  useEffect(() => {
    if (!open) return;
    setQ(''); setActive(0);
    requestAnimationFrame(() => inputRef.current?.focus());
  }, [open]);

  const close = () => setOpen(false);
  const isDark = resolveTheme(prefs.theme) !== 'light';

  const items = useMemo<Item[]>(() => {
    if (!open) return [];
    const out: Item[] = [];
    const add = (it: Omit<Item, 'hay'> & { words?: string }) => out.push({ ...it, hay: `${it.label} ${it.sub ?? ''} ${it.words ?? ''}`.toLowerCase() });
    add({ id: 'a:speed', group: 'Actions', icon: Gauge, label: 'Run a speed test', words: 'speedtest internet', run: () => speedtest.run() });
    add({ id: 'a:refresh', group: 'Actions', icon: RefreshCw, label: 'Refresh all data', sub: 'Ctrl+R', words: 'reload update', run: () => refreshAll() });
    add({ id: 'a:theme', group: 'Actions', icon: isDark ? Sun : Moon, label: isDark ? 'Switch to the light theme' : 'Switch to the dark theme', words: 'theme dark light mode appearance', run: () => updatePrefs({ theme: isDark ? 'light' : 'dark' }) });
    add({ id: 'a:news', group: 'Actions', icon: Sparkles, label: 'See what’s new in Zero+', words: 'changelog version update release notes', run: () => go('application') });
    add({
      id: 'a:reboot', group: 'Actions', icon: RotateCcw, label: 'Restart the whole network…', words: 'reboot restart eeros', run: async () => {
        if (await guard({ title: 'Restart your network?', body: 'Every eero restarts. Devices go offline for a few minutes.', confirmLabel: 'Restart network', danger: true }))
          run('reboot', () => eero.rebootNetwork(nid!), 'Network restart started.');
      },
    });
    for (const s of NAV) for (const p of s.items) add({ id: `p:${p.id}`, group: 'Pages', icon: p.icon as LucideIcon, label: p.label, sub: s.section, run: () => go(p.id) });
    for (const st of SETTINGS) add({ id: `s:${st.label}`, group: 'Settings', icon: Settings2, label: st.label, sub: pageLabel(st.page), words: st.words, run: () => go(st.page) });
    for (const d of devices ?? []) {
      const note = notes[macKey(d.mac)];
      add({
        id: `d:${d.mac}`, group: 'Devices', icon: Smartphone, label: deviceName(d),
        sub: [d.connected ? d.source?.location ?? 'Online' : 'Offline', d.ip, note].filter(Boolean).join(' · '),
        words: [d.hostname, d.manufacturer, d.mac, d.profile?.name, note].filter(Boolean).join(' '),
        run: () => { requestFocus('devices', d.mac); go('devices'); },
        extra: (
          <>
            {!d.blacklisted && (
              <button type="button" className="kbar-mini" title={d.paused ? 'Resume internet' : 'Pause internet'} onClick={(e) => {
                e.stopPropagation(); const was = !!d.paused;
                run(`pause:${d.mac}`, () => eero.updateDevice(nid!, d, { paused: !was }), `${deviceName(d)} ${was ? 'resumed' : 'paused'}.`, () => eero.updateDevice(nid!, d, { paused: was }));
              }}>{d.paused ? <Play size={13} /> : <Pause size={13} />}{d.paused ? 'Resume' : 'Pause'}</button>
            )}
            {!d.blacklisted && !d.paused && (
              <button type="button" className="kbar-mini" title="Pause for 1 hour, then resume by itself" onClick={(e) => {
                e.stopPropagation();
                timedPause(run, `pause:${d.mac}`, deviceTarget(nid!, d, deviceName(d)), '1h', () => eero.updateDevice(nid!, d, { paused: true }), () => eero.updateDevice(nid!, d, { paused: false }));
              }}><Timer size={13} />1 h</button>
            )}
            {!d.connected && d.mac && <button type="button" className="kbar-mini" title="Send a Wake-on-LAN signal" onClick={(e) => { e.stopPropagation(); wake(d); }}><Power size={13} />Wake</button>}
          </>
        ),
      });
    }
    for (const e of eeros ?? []) add({ id: `e:${e.url}`, group: 'eeros', icon: Router, label: `${e.location ?? 'eero'} eero`, sub: [e.gateway ? 'Gateway' : null, e.model, e.status].filter(Boolean).join(' · '), words: `${e.serial ?? ''} ${e.ip_address ?? ''}`, run: () => { requestFocus('eeros', e.url); go('eeros'); } });
    for (const p of profiles ?? []) add({
      id: `pr:${p.url}`, group: 'Profiles', icon: Users, label: p.name, sub: p.paused ? 'Paused' : 'Profile', words: 'profile family pause', run: () => go('profiles'),
      extra: (
        <>
          <button type="button" className="kbar-mini" title={p.paused ? 'Resume internet' : 'Pause internet'} onClick={(e) => {
            e.stopPropagation(); const was = !!p.paused;
            run(`pause:${p.url}`, () => eero.updateProfile(nid!, p, { paused: !was }), `${p.name} ${was ? 'resumed' : 'paused'}.`, () => eero.updateProfile(nid!, p, { paused: was }));
          }}>{p.paused ? <Play size={13} /> : <Pause size={13} />}{p.paused ? 'Resume' : 'Pause'}</button>
          {!p.paused && (
            <button type="button" className="kbar-mini" title="Pause for 1 hour, then resume by itself" onClick={(e) => {
              e.stopPropagation();
              timedPause(run, `pause:${p.url}`, profileTarget(nid!, p), '1h', () => eero.updateProfile(nid!, p, { paused: true }), () => eero.updateProfile(nid!, p, { paused: false }));
            }}><Timer size={13} />1 h</button>
          )}
        </>
      ),
    });
    return out;
  }, [open, devices, eeros, profiles, notes, isDark]); // eslint-disable-line react-hooks/exhaustive-deps

  const results = useMemo(() => {
    const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length) return items.filter((i) => i.group === 'Actions' || i.group === 'Pages').slice(0, 14);
    const LIMIT: Record<string, number> = { Actions: 4, Pages: 5, Settings: 6, Devices: 8, eeros: 4, Profiles: 4 };
    const ranked = items.map((it) => ({ it, s: score(words, it) })).filter((r) => r.s >= 0).sort((a, b) => b.s - a.s);
    const count: Record<string, number> = {};
    const kept = ranked.filter(({ it }) => (count[it.group] = (count[it.group] ?? 0) + 1) <= (LIMIT[it.group] ?? 5)).map((r) => r.it);
    // Keep groups together, ordered by their best match.
    const order = [...new Set(kept.map((i) => i.group))];
    return order.flatMap((g) => kept.filter((i) => i.group === g));
  }, [items, q]);

  useEffect(() => { setActive(0); }, [q]);
  useEffect(() => {
    listRef.current?.querySelector(`[data-i="${active}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  if (!open) return null;
  const choose = (it?: Item) => { if (!it) return; close(); it.run(); };

  return (
    <div className="overlay kbar-overlay" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <div className="kbar" role="dialog" aria-modal="true" aria-label="Quick search">
        <div className="kbar-input">
          <Search size={17} />
          <input ref={inputRef} value={q} placeholder="Search devices, pages, settings or actions…" onChange={(e) => setQ(e.target.value)}
            role="combobox" aria-expanded="true" aria-controls="kbar-list" aria-activedescendant={results[active] ? `kbar-${active}` : undefined}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => Math.min(results.length - 1, a + 1)); }
              else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(0, a - 1)); }
              else if (e.key === 'Enter') { e.preventDefault(); choose(results[active]); }
              else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); }
            }} />
          <kbd>Esc</kbd>
        </div>
        <div className="kbar-list" id="kbar-list" role="listbox" ref={listRef}>
          {!results.length && <div className="kbar-empty">Nothing matches “{q}”.</div>}
          {results.map((it, i) => (
            <div key={it.id}>
              {(i === 0 || results[i - 1].group !== it.group) && <div className="kbar-group">{it.group}</div>}
              <div id={`kbar-${i}`} data-i={i} role="option" aria-selected={i === active} className={cx('kbar-item', i === active && 'active')}
                onMouseMove={() => i !== active && setActive(i)} onClick={() => choose(it)}>
                <span className="kbar-ico"><it.icon size={15} /></span>
                <span className="kbar-text"><b>{it.label}</b>{it.sub && <span>{it.sub}</span>}</span>
                {it.extra && <span className="kbar-extra">{it.extra}</span>}
                {i === active && <ArrowRight size={14} className="kbar-go" />}
              </div>
            </div>
          ))}
        </div>
        <div className="kbar-foot">
          <span><kbd>↑</kbd><kbd>↓</kbd> move</span><span><kbd>Enter</kbd> open</span><span><kbd>Ctrl</kbd><kbd>R</kbd> refresh</span><span><kbd>Ctrl</kbd><kbd>,</kbd> settings</span>
        </div>
      </div>
    </div>
  );
}

/** The search box in the top bar that opens quick search. */
export function QuickSearchButton() {
  return (
    <button type="button" className="kbar-trigger" onClick={() => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true }))} title="Quick search (Ctrl+K)">
      <Search size={14} /><span>Search</span><kbd>Ctrl K</kbd>
    </button>
  );
}

