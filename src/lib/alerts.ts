/**
 * Alert history, the page side: every alert Zero+ raised, kept by the background process
 * (electron/alert-log.cjs) so you can see what you missed. In demo mode a sample list lives here.
 */
import { useCallback, useEffect, useState } from 'react';
import { bridge, unwrap, type AlertState, type ZeroAlert } from './api';
import { useApp } from '../state';

const MIN = 60_000;
function demoState(): AlertState {
  const now = Date.now();
  const a = (ago: number, kind: string, title: string, body: string, page: string, quiet = false): ZeroAlert =>
    ({ id: `demo-${ago}`, at: now - ago * MIN, kind, title, body, page, ...(quiet ? { quiet: true } : {}) });
  return {
    seenAt: now - 90 * MIN,
    items: [
      a(12, 'presence', 'Jordan’s iPhone is home', 'Connected to Living Room.', 'devices'),
      a(47, 'usage', 'Office Desktop used over 25 GB today', '26.3 GB since midnight. You asked to hear when it passes 25 GB in a day.', 'devices'),
      a(180, 'timer', 'Kids is back online', 'Its timed pause ended, so its internet is on again.', 'profiles'),
      a(9 * 60, 'device', 'New device joined', 'Galaxy-S23 (Samsung) joined Harbor House.', 'devices', true),
      a(26 * 60, 'eero', 'Office eero is back online', 'Devices can use it again.', 'eeros'),
      a(26 * 60 + 4, 'eero', 'Office eero is offline', 'Devices nearby may lose Wi‑Fi until it reconnects.', 'eeros'),
      a(3 * 24 * 60, 'slow', 'Internet is slower than usual', 'A speed test got 212 Mbps down, 21% of your 1000 Mbps plan.', 'internet'),
    ],
  };
}

let demo: AlertState | null = null;
const demoListeners = new Set<(s: AlertState) => void>();
const setDemo = (s: AlertState) => { demo = s; for (const l of demoListeners) l(s); };

/** The alert history, kept current, with how many arrived since it was last looked at. */
export function useZeroAlerts() {
  const { mode } = useApp();
  const live = mode === 'live' && !!bridge?.alerts;
  const [state, setState] = useState<AlertState>({ seenAt: 0, items: [] });
  useEffect(() => {
    let alive = true;
    if (live) {
      unwrap(bridge!.alerts!.list()).then((s) => { if (alive) setState(s); }).catch(() => {});
      const off = bridge!.alerts!.onChange((s) => setState(s));
      return () => { alive = false; off(); };
    }
    if (!demo) demo = demoState();
    setState(demo);
    demoListeners.add(setState);
    return () => { alive = false; demoListeners.delete(setState); };
  }, [live]);

  const markSeen = useCallback(async () => {
    if (live) { setState(await unwrap(bridge!.alerts!.seen())); return; }
    if (demo) setDemo({ ...demo, seenAt: Date.now() });
  }, [live]);
  const clear = useCallback(async () => {
    if (live) { setState(await unwrap(bridge!.alerts!.clear())); return; }
    setDemo({ seenAt: Date.now(), items: [] });
  }, [live]);

  const unseen = state.items.filter((a) => a.at > state.seenAt).length;
  return { items: state.items, seenAt: state.seenAt, unseen, markSeen, clear };
}
