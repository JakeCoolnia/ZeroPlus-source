/**
 * eeroOS update progress: the full card on the Updates page, a banner on the Overview and a short
 * row in the tray quick view. What it shows comes from src/lib/updateRun.ts.
 */
import { AlertTriangle, ChevronRight, CircleCheck, Loader2, Router } from 'lucide-react';
import { Button, Meter, Notice, cx } from './ui';
import { PHASE_LABEL, finishedMessage, minutesLabel, progressOf, shortVer, type UpdatePhase, type UpdateRun } from '../lib/updateRun';

const STEPS: UpdatePhase[] = ['installing', 'restarting', 'updated'];
const stepIndex = (p: UpdatePhase) => (p === 'stuck' ? 1 : STEPS.indexOf(p));
const clock = (ms: number) => new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }).toLowerCase();

/** "About 4 min left", or a gentler line once it's running long. */
function timeLine(run: UpdateRun, now: number) {
  const p = progressOf(run, now);
  if (p.late) return 'Taking longer than usual';
  return p.leftSecs < 60 ? 'Almost done' : `About ${minutesLabel(p.leftSecs)} left`;
}

function headline(run: UpdateRun) {
  const ver = shortVer(run.target);
  if (run.result === 'done') return 'eeroOS update finished';
  if (run.result === 'partial') return 'eeroOS update didn’t finish';
  return ver ? `Updating to eeroOS ${ver}` : 'Updating eeroOS';
}

export function UpdateProgressCard({ run, now, onDismiss, onEeros }: { run: UpdateRun; now: number; onDismiss(): void; onEeros(): void }) {
  const p = progressOf(run, now);
  const finished = !!run.finishedAt;
  const msg = finished ? finishedMessage(run) : null;
  const typical = run.past?.typical;
  return (
    <section className={cx('card up-status up-run', run.result === 'partial' ? 'pending' : run.result === 'done' ? 'current' : 'running')} aria-live="polite" data-update-run={run.result ?? 'running'}>
      <div className="up-head">
        <span className={cx('orb', run.result === 'partial' ? 'warn' : run.result === 'done' ? 'good' : 'accent')}>
          {run.result === 'partial' ? <AlertTriangle size={22} /> : run.result === 'done' ? <CircleCheck size={22} /> : <Loader2 size={22} className="spin-slow" />}
        </span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <h2>{headline(run)}</h2>
          <p className="muted">{msg ? msg.body : [
            `Started ${clock(run.startedAt)}${run.source === 'eero' ? ' by eero (automatic update)' : ''}`,
            `expected to take about ${minutesLabel(run.expectedSecs || typical || 600)}${run.demo ? ' (sped up for the demo)' : ''}`,
          ].join(' · ')}</p>
        </div>
        {finished && run.result === 'partial' && <Button variant="primary" onClick={onEeros}>Go to eeros</Button>}
        {finished && <Button variant="ghost" onClick={onDismiss}>Dismiss</Button>}
      </div>

      {!finished && (
        <div className="up-run-bar">
          <Meter value={p.pct} tone={p.late ? 'warn' : 'accent'} />
          <div className="up-run-meta"><b>{p.pct}%</b><span>{timeLine(run, now)}</span></div>
        </div>
      )}

      {!finished && run.unreachable && <div className="up-pad"><Notice>Zero+ can’t reach eero right now. That’s normal while your gateway eero restarts, and the internet comes back with it.</Notice></div>}
      {!finished && !run.unreachable && p.late && <div className="up-pad"><Notice tone="warn">This is taking longer than your past updates. eero keeps trying for a while; you don’t need to do anything yet.</Notice></div>}

      <div className="up-eeros">
        {run.eeros.map((e) => {
          const at = stepIndex(e.phase);
          return (
            <div key={e.id} className="up-eero up-run-eero" data-phase={e.phase}>
              <span className="up-eero-ico"><Router size={15} /></span>
              <div style={{ flex: 1, minWidth: 0 }}>
                <b className="ellipsis">{e.name}</b>
                <span>{PHASE_LABEL[e.phase]}{e.phase === 'restarting' && !finished ? ` · since ${clock(e.since)}` : ''}</span>
              </div>
              <div className="up-steps" aria-label={PHASE_LABEL[e.phase]}>
                {STEPS.map((s, i) => (
                  <span key={s} title={PHASE_LABEL[s]} className={cx('up-step', e.phase === 'stuck' && i >= 1 ? 'bad' : i < at || e.phase === 'updated' ? 'done' : i === at ? 'now' : null)} />
                ))}
              </div>
              <span className="mono up-ver">{shortVer(e.version ?? e.from)}</span>
            </div>
          );
        })}
      </div>
    </section>
  );
}

/** The Overview's one-line version. */
export function UpdateBanner({ run, now, onOpen, onDismiss }: { run: UpdateRun; now: number; onOpen(): void; onDismiss(): void }) {
  const finished = !!run.finishedAt;
  const p = progressOf(run, now);
  const msg = finished ? finishedMessage(run) : null;
  const restarting = run.eeros.filter((e) => e.phase === 'restarting').map((e) => e.name);
  return (
    <section className={cx('card up-banner', run.result === 'partial' ? 'warn' : run.result === 'done' ? 'good' : 'running')} data-update-run={run.result ?? 'running'}>
      <span className="up-banner-ico">{run.result === 'partial' ? <AlertTriangle size={17} /> : run.result === 'done' ? <CircleCheck size={17} /> : <Loader2 size={17} className="spin-slow" />}</span>
      <div className="up-banner-text">
        <b>{headline(run)}</b>
        <span>{msg ? msg.body : restarting.length ? `${restarting.join(' and ')} restarting. Wi‑Fi may drop for a few minutes.` : `${timeLine(run, now)}. Your eeros will restart when it’s installed.`}</span>
        {!finished && <Meter value={p.pct} tone={p.late ? 'warn' : 'accent'} />}
      </div>
      {finished && <Button size="sm" variant="ghost" onClick={onDismiss}>Dismiss</Button>}
      <Button size="sm" variant="ghost" icon={ChevronRight} onClick={onOpen} aria-label="Open Updates" title="Open Updates" />
    </section>
  );
}

/** The tray quick view's row. */
export function UpdateQuickRow({ run, now, onOpen }: { run: UpdateRun; now: number; onOpen(): void }) {
  const finished = !!run.finishedAt;
  const p = progressOf(run, now);
  return (
    <section className="quick-section" data-update-run={run.result ?? 'running'}>
      <h4><Router size={12} /> eeroOS update</h4>
      <button className="quick-row quick-update" onClick={onOpen}>
        <span className="quick-row-name">{run.result === 'done' ? `Finished · on ${shortVer(run.target)}` : run.result === 'partial' ? 'Didn’t finish on every eero' : `Updating to ${shortVer(run.target) || 'the new version'}`}</span>
        <small>{finished ? clock(run.finishedAt!) : timeLine(run, now)}</small>
      </button>
      {!finished && <div className="quick-update-bar"><Meter value={p.pct} tone={p.late ? 'warn' : 'accent'} /></div>}
    </section>
  );
}
