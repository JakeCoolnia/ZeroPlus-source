import { Timer } from 'lucide-react';
import { GUEST_CHOICES, PAUSE_CHOICES, guestTarget, guestUntil, pauseTimers, remainingLabel, untilFor, type PauseTimer } from '../lib/pauseTimers';
import { eero } from '../lib/api';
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

// ---------- Guest Wi-Fi timer ----------

/** "On for…" (guest network off) or "Off after…" (on, no timer yet): 1 to 8 hours or until 10 am. */
export function GuestForSelect({ onPick, disabled, on, className }: { onPick(choiceId: string): void; disabled?: boolean; on: boolean; className?: string }) {
  const label = on ? 'Turn the guest network off after a while' : 'Turn the guest network on for a while';
  return (
    <label className={cx('pause-for', className)} title={on ? 'Zero+ turns the guest network off when the time is up' : 'Turn it on now; Zero+ turns it off again by itself'}>
      <Timer size={14} aria-hidden />
      <select value="" disabled={disabled} aria-label={label} onChange={(e) => { const v = e.target.value; e.target.value = ''; if (v) onPick(v); }}>
        <option value="" disabled>{on ? 'Off after…' : 'On for…'}</option>
        {GUEST_CHOICES.map((c) => <option key={c.id} value={c.id}>{c.short}</option>)}
      </select>
    </label>
  );
}

/** "10:00 am" or "10:00 am tomorrow". */
const clockAt = (at: number, now = Date.now()) => {
  const time = new Date(at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }).toLowerCase();
  return new Date(at).toDateString() === new Date(now).toDateString() ? time : `${time} tomorrow`;
};

/** "Off in 42 min", "Off in 1 h 20 min" or "Off at 10:00 am tomorrow": when a guest timer ends. */
export function guestLeftLabel(until: number, now = Date.now()): string {
  const ms = until - now;
  if (ms <= 60_000) return 'Turning off…';
  const mins = Math.ceil(ms / 60_000);
  if (mins < 60) return `Off in ${mins} min`;
  if (mins < 120) return `Off in 1 h${mins - 60 ? ` ${mins - 60} min` : ''}`;
  return `Off at ${clockAt(until, now)}`;
}

/** "⏱ Off in 42 min" next to a guest network on a timer. */
export function GuestLeft({ timer, className }: { timer?: PauseTimer; className?: string }) {
  if (!timer) return null;
  return <span className={cx('pause-left', className)} title={`Zero+ turns the guest network off at ${clockAt(timer.until)}`}><Timer size={12} aria-hidden />{guestLeftLabel(timer.until)}</span>;
}

/**
 * Guest network on a timer. Off now: turn it on, then start the timer (Undo turns it off again).
 * Already on: just start the timer (Undo keeps it on with no timer).
 */
export function guestTimed(run: Run, busyKey: string, nid: string, name: string, on: boolean, choiceId: string) {
  const target = guestTarget(nid, name);
  const until = guestUntil(choiceId);
  const c = GUEST_CHOICES.find((x) => x.id === choiceId);
  const fixed = choiceId === 'tomorrow';
  if (on) return run(busyKey, () => pauseTimers.set(target, until), `Guest network turns off ${fixed ? `at ${clockAt(until)}` : `in ${c?.short ?? 'a while'}`}.`, () => pauseTimers.cancel(target.key));
  return run(busyKey, async () => { await eero.setGuestEnabled(nid, true); await pauseTimers.set(target, until); },
    `Guest network is on ${fixed ? `until ${clockAt(until)}` : `for ${c?.short ?? 'a while'}`}.`, () => eero.setGuestEnabled(nid, false));
}
