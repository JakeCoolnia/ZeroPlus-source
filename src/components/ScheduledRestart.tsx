import { useEffect, useState } from 'react';
import { CalendarClock, CheckCircle2, CircleSlash, TriangleAlert } from 'lucide-react';
import { bridge, unwrap, type RestartEntry, type RestartStatus } from '../lib/api';
import { useApp } from '../state';
import { Badge, Button, Card, Select, SettingRow } from './ui';

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const DAY_OPTIONS = [
  { value: 'off', label: 'Off' },
  { value: 'daily', label: 'Every day' },
  ...DAYS.map((d, i) => ({ value: String(i), label: `Every ${d}` })),
];
const clock = (h: number, m: number) => `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`;
const TIME_OPTIONS = Array.from({ length: 48 }, (_, i) => {
  const h = Math.floor(i / 2), m = (i % 2) * 30;
  return { value: `${String(h).padStart(2, '0')}:${m ? '30' : '00'}`, label: clock(h, m) };
});

/** The next time for a schedule (the same rule as electron/restart-schedule.cjs), for the demo. */
function nextLocal(day: string, time: string, from = Date.now()): string | null {
  if (day === 'off') return null;
  const [h, m] = time.split(':').map(Number);
  const base = new Date(from);
  for (let i = 0; i <= 8; i++) {
    const d = new Date(base.getFullYear(), base.getMonth(), base.getDate() + i, h, m);
    if (d.getTime() < from) continue;
    if (day === 'daily' || d.getDay() === Number(day)) return d.toISOString();
  }
  return null;
}

const when = (iso: string) => new Date(iso).toLocaleString(undefined, { weekday: 'long', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
const took = (s?: number) => (!s ? '' : s < 90 ? `${s} seconds` : `${Math.round(s / 60)} min`);

function HistoryRow({ h }: { h: RestartEntry }) {
  const [Icon, tone, text] = h.result === 'ok' ? [CheckCircle2, 'good', `All eeros back in ${took(h.secs)}`]
    : h.result === 'partial' ? [TriangleAlert, 'warn', `${(h.missing ?? []).join(', ') || 'An eero'} didn’t come back`]
      : h.result === 'failed' ? [TriangleAlert, 'bad', `Didn’t restart: ${h.reason ?? 'eero didn’t accept it'}`]
        : [CircleSlash, 'muted', `Skipped: ${h.reason ?? 'skipped'}`];
  return (
    <div className="feed-item">
      <Icon size={15} className={`restart-icon restart-${tone}`} aria-hidden="true" />
      <span>{text}</span>
      <span className="when">{when(h.at)}</span>
    </div>
  );
}

/**
 * "Scheduled restart" on the eeros page: restart every eero on a schedule (Zero+'s background
 * does it, see electron/restart-schedule.cjs), with the next time, a skip button and the last few.
 * In demo mode it's only on screen: nothing is scheduled.
 */
export function ScheduledRestartCard() {
  const { prefs, updatePrefs, mode } = useApp();
  const live = mode === 'live' && !!bridge?.restart;
  const [demo, setDemo] = useState({ day: 'off', time: '04:00', skip: false });
  const [status, setStatus] = useState<RestartStatus | null>(null);

  useEffect(() => {
    if (!live) return;
    let alive = true;
    unwrap(bridge!.restart!.status()).then((s) => { if (alive) setStatus(s); }).catch(() => {});
    const off = bridge!.restart!.onChange((s) => setStatus(s));
    return () => { alive = false; off(); };
  }, [live]);

  const day = live ? String(prefs.restartDay ?? 'off') : demo.day;
  const time = live ? String(prefs.restartTime ?? '04:00') : demo.time;
  const next = live ? status?.next ?? null : nextLocal(demo.day, demo.time);
  const skipNext = live ? !!status?.skipNext : demo.skip;
  const history = live ? status?.history ?? [] : [];

  const set = (patch: { day?: string; time?: string }) => {
    if (!live) { setDemo((d) => ({ ...d, ...patch, skip: false })); return; }
    void updatePrefs({ ...(patch.day !== undefined ? { restartDay: patch.day } : {}), ...(patch.time !== undefined ? { restartTime: patch.time } : {}) });
  };
  const toggleSkip = async () => {
    if (!live) { setDemo((d) => ({ ...d, skip: !d.skip })); return; }
    try { setStatus(await unwrap(bridge!.restart!.skipNext(!skipNext))); } catch { /* the next refresh shows it */ }
  };

  return (
    <Card className="mt-16" title="Scheduled restart" icon={CalendarClock}
      subtitle="Restart every eero on a schedule. A regular restart can clear up a slow or glitchy network.">
      <SettingRow title="Restart"
        desc="Your Wi‑Fi and internet drop for a few minutes. Zero+ has to be running at the time (in the tray is fine).">
        <div className="row" style={{ gap: 8 }}>
          <Select label="Restart day" value={day} onChange={(v) => set({ day: v })} options={DAY_OPTIONS} />
          <Select label="Restart time" value={time} onChange={(v) => set({ time: v })} options={TIME_OPTIONS} disabled={day === 'off'} />
        </div>
      </SettingRow>
      {day !== 'off' && (
        <div className="restart-next">
          {status?.running ? <Badge tone="accent">Restarting now…</Badge> : next ? (
            <span>Next restart: <b>{when(next)}</b>{skipNext && <> <Badge tone="warn">Skipped</Badge></>}</span>
          ) : null}
          {!status?.running && next && <Button size="sm" variant="ghost" onClick={toggleSkip}>{skipNext ? 'Don’t skip it' : 'Skip next restart'}</Button>}
        </div>
      )}
      {day !== 'off' && (
        <p className="restart-rules">
          Five minutes before, an alert lets you skip it. Zero+ leaves your eeros alone if an eeroOS update is installing,
          if your PC was asleep at the time, or if they already restarted that day.
          {!live && ' This is the demo, so nothing is scheduled.'}
        </p>
      )}
      {history.length > 0 && (
        <>
          <h4 className="restart-history-title">Recent restarts</h4>
          <div className="feed">{history.slice(0, 5).map((h) => <HistoryRow key={h.at} h={h} />)}</div>
        </>
      )}
    </Card>
  );
}
