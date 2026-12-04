import { useEffect, useRef, useState } from 'react';
import { BarChart3, Bell, CalendarDays, Download, Gauge, Globe, Home, Moon, Router, Sparkles, Timer, type LucideIcon } from 'lucide-react';
import type { ZeroAlert } from '../lib/api';
import { timeAgo } from '../lib/format';
import { Empty, cx } from './ui';

const ICONS: Record<string, [LucideIcon, string]> = {
  internet: [Globe, 'tone-bad'],
  eero: [Router, 'tone-warn'],
  device: [Sparkles, 'tone-accent'],
  presence: [Home, 'tone-good'],
  cap: [BarChart3, 'tone-warn'],
  usage: [BarChart3, 'tone-warn'],
  slow: [Gauge, 'tone-warn'],
  update: [Download, 'tone-accent'],
  timer: [Timer, 'tone-accent'],
  summary: [CalendarDays, 'tone-accent'],
};

/**
 * The bell's "From Zero+" tab: every alert Zero+ raised, newest first. Ones that arrived since you
 * last looked are marked; clicking one opens the page it's about.
 */
export function ZeroAlertList({ items, seenAt, onOpen }: { items: ZeroAlert[]; seenAt: number; onOpen(page: string): void }) {
  // What counted as new when the tab was opened (the list is marked as seen straight away).
  const [newAfter] = useState(seenAt);
  if (!items.length) {
    return <Empty icon={Bell} title="No alerts yet">Alerts Zero+ shows on your desktop (internet drops, eeros offline, new devices, arrivals and more) are listed here, so you can see what you missed.</Empty>;
  }
  return (
    <div className="feed zero-alerts">
      {items.map((a) => {
        const [Icon, tone] = ICONS[a.kind] ?? [Bell, 'tone-accent'];
        const fresh = a.at > newAfter;
        return (
          <button key={a.id} type="button" className={cx('feed-item zero-alert', fresh && 'fresh')} disabled={!a.page} onClick={() => a.page && onOpen(a.page)}
            title={a.page ? 'Open the page this is about' : undefined}>
            <span className={cx('feed-ico stat-icon', tone)}><Icon size={14} /></span>
            <span style={{ minWidth: 0, flex: 1 }}>
              <span className="zero-alert-title">{a.title}{fresh && <span className="zero-alert-new" aria-label="new" />}</span>
              {a.body && <span className="muted zero-alert-body">{a.body}</span>}
              {a.quiet && <span className="zero-alert-quiet"><Moon size={11} aria-hidden /> During quiet hours, so not shown at the time</span>}
            </span>
            <span className="when" title={new Date(a.at).toLocaleString()}>{timeAgo(new Date(a.at).toISOString())}</span>
          </button>
        );
      })}
    </div>
  );
}

/** Marks the history as seen while it's on screen (and again if a new alert arrives meanwhile). */
export function useMarkSeenWhileOpen(visible: boolean, unseen: number, markSeen: () => Promise<void>) {
  const busy = useRef(false);
  useEffect(() => {
    if (!visible || !unseen || busy.current) return;
    busy.current = true;
    markSeen().catch(() => {}).finally(() => { busy.current = false; });
  }, [visible, unseen, markSeen]);
}
