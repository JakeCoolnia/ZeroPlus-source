import { Timer } from 'lucide-react';
import { PAUSE_CHOICES, pauseTimers, remainingLabel, untilFor, type PauseTimer } from '../lib/pauseTimers';
import { cx } from './ui';

/** A compact "Pause for…" picker: 30 minutes, 1 hour, 2 hours or until 7 am. */
export function PauseForSelect({ onPick, disabled, label, className }: { onPick(choiceId: string): void; disabled?: boolean; label: string; className?: string }) {
  return (
    <label className={cx('pause-for', className)} title="Pause for a while; Zero+ resumes it by itself">
      <Timer size={14} aria-hidden />
      <select value="" disabled={disabled} aria-label={label} onChange={(e) => { const v = e.target.value; e.target.value = ''; if (v) onPick(v); }}>
        <option value="" disabled>Pause for…</option>
        {PAUSE_CHOICES.map((c) => <option key={c.id} value={c.id}>{c.short}</option>)}
      </select>
    </label>
  );
}

/** "⏱ 42 min left": shown next to something paused on a timer. */
export function PauseLeft({ timer, className }: { timer?: PauseTimer; className?: string }) {
  if (!timer) return null;
  const text = remainingLabel(timer.until);
  const at = new Date(timer.until).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  return <span className={cx('pause-left', className)} title={`Resumes at ${at}`}><Timer size={12} aria-hidden />{text}</span>;
}

type Run = (key: string, fn: () => Promise<unknown>, success?: string, undo?: () => Promise<unknown>) => unknown;

/**
 * Pause something for a while: pause it with eero, then start the timer that resumes it.
 * Undo resumes it (which also ends the timer).
 */
export function timedPause(run: Run, busyKey: string, target: Omit<PauseTimer, 'until' | 'setAt'>, choiceId: string,
  pause: () => Promise<unknown>, resume: () => Promise<unknown>) {
  const until = untilFor(choiceId);
  const choice = PAUSE_CHOICES.find((c) => c.id === choiceId);
  const how = choiceId === 'morning' ? 'until 7 am' : `for ${choice?.short ?? 'a while'}`;
  return run(busyKey, async () => { await pause(); await pauseTimers.set(target, until); }, `${target.name} paused ${how}.`, resume);
}
