import { useEffect, useState } from 'react';
import { CalendarDays, Gauge, Globe, Router, Sparkles, Zap } from 'lucide-react';
import { appApi, type WeeklySummary } from '../lib/api';
import { deviceName, fmtBytes } from '../lib/format';
import { useApp, useDevices, useUsage7d } from '../state';
import { Card, Skeleton, cx } from './ui';

const duration = (ms: number) => {
  if (ms < 60_000) return 'under a minute';
  const m = Math.round(ms / 60_000);
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60), r = m % 60;
  return r ? `${h} h ${r} min` : `${h} h`;
};

/**
 * "Last 7 days" on the Overview: internet drops, average speed, new devices and eero downtime
 * from what Zero+ records on this PC, plus the top data user when eero reports usage (eero Plus).
 */
export function WeeklySummaryCard() {
  const { mode, go, prefs } = useApp();
  const [s, setS] = useState<WeeklySummary | null | undefined>(undefined);
  const usage = useUsage7d();
  const { data: devices } = useDevices();
  const top = usage.top[0];
  // eero's usage list names some devices only by MAC: use the name Zero+ shows everywhere else.
  const topDevice = top ? devices?.find((d) => String(d.mac ?? '').toLowerCase() === top.mac) : undefined;
  const topUser = top && { name: topDevice ? deviceName(topDevice) : top.name, bytes: top.down + top.up };
  const plan = prefs.planDown > 0 ? prefs.planDown : 0;

  useEffect(() => {
    let alive = true;
    const load = () => appApi.weeklySummary().then((v) => { if (alive) setS(v); }).catch(() => { if (alive) setS(null); });
    load();
    const t = setInterval(load, 10 * 60_000);
    return () => { alive = false; clearInterval(t); };
  }, [mode]);

  return (
    <Card className="mt-16 weekly" title="Last 7 days" icon={CalendarDays} subtitle="What Zero+ noticed on your network this week">
      {s === undefined ? <Skeleton h={90} /> : !s?.enoughData ? (
        <p className="muted" style={{ fontSize: 13, margin: 0 }}>Zero+ builds this from what it records while it runs, even from the tray. Check back in a day or two.</p>
      ) : (
        <>
          <div className="weekly-grid">
            <button type="button" className={cx('weekly-item', s.outages.count > 0 && 'warn')} onClick={() => go('internet')}>
              <Globe size={16} />
              <b>{s.outages.count ? `${s.outages.count} internet drop${s.outages.count === 1 ? '' : 's'}` : 'No internet drops'}</b>
              <span>{s.outages.count ? `${duration(s.outages.downtimeMs)} offline in total` : 'Online all week'}</span>
            </button>
            <button type="button" className={cx('weekly-item', plan > 0 && s.speed.pctOfPlan != null && s.speed.pctOfPlan < 60 && 'warn')} onClick={() => go('internet')}>
              <Gauge size={16} />
              <b>{s.speed.avgDown != null ? `${s.speed.avgDown} Mbps average` : 'No speed tests'}</b>
              <span>{s.speed.avgDown == null ? 'Turn on automatic tests on the Internet page' : plan > 0 && s.speed.pctOfPlan != null ? `${s.speed.pctOfPlan}% of your ${plan} Mbps plan · ${s.speed.tests} test${s.speed.tests === 1 ? '' : 's'}` : `${s.speed.tests} test${s.speed.tests === 1 ? '' : 's'} · add your plan to compare`}</span>
            </button>
            <button type="button" className="weekly-item" onClick={() => go('devices')}>
              <Sparkles size={16} />
              <b>{s.newDeviceCount ? `${s.newDeviceCount} new device${s.newDeviceCount === 1 ? '' : 's'}` : 'No new devices'}</b>
              <span className="ellipsis">{s.newDevices.length ? s.newDevices.slice(0, 3).map((d) => d.name).join(', ') + (s.newDeviceCount > 3 ? '…' : '') : 'Nothing joined for the first time'}</span>
            </button>
            <button type="button" className={cx('weekly-item', s.eeros.length > 0 && 'warn')} onClick={() => go('eeros')}>
              <Router size={16} />
              <b>{s.eeros.length ? `${s.eeros.length} eero${s.eeros.length === 1 ? '' : 's'} went offline` : 'All eeros stayed online'}</b>
              <span className="ellipsis">{s.eeros.length ? s.eeros.slice(0, 2).map((e) => `${e.location} ${duration(e.offlineMs)}`).join(', ') : 'No eero dropped out'}</span>
            </button>
          </div>
          {topUser && (
            <div className="weekly-foot"><Zap size={13} />Most data: <b>{topUser.name}</b> · {fmtBytes(topUser.bytes)}</div>
          )}
        </>
      )}
    </Card>
  );
}
