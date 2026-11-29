import { useEffect, useMemo, useState } from 'react';
import { bridge, macKey, unwrap, type Timeline, type TimelineDevice } from '../lib/api';
import { useApp } from '../state';
import { saveNote, useNotes } from '../lib/notes';
import { timeAgo } from '../lib/format';

const DAY = 86400e3;
const HOUR = 3600e3;

/** A believable week for a demo device: phones home evenings and nights, computers in the day. */
function demoTimeline(d: any): TimelineDevice {
  const seed = [...String(d.mac ?? '')].reduce((a, c) => a + c.charCodeAt(0), 0);
  const now = Date.now();
  const midnight = new Date(); midnight.setHours(0, 0, 0, 0);
  const spans: [number, number | null][] = [];
  const always = /hue|bridge|switch|plug|camera|tv|nest|echo|pi/i.test(`${d.nickname ?? ''} ${d.hostname ?? ''} ${d.manufacturer ?? ''}`) || d.wireless === false;
  for (let day = 7; day >= 0; day--) {
    const base = midnight.getTime() - day * DAY;
    if (always) { spans.push([base, base + DAY - (seed % 3) * HOUR * 0.2]); continue; }
    const start = base + (7 + ((seed + day) % 3)) * HOUR;
    const lunchGap = base + (12 + ((seed * day) % 2)) * HOUR;
    spans.push([start, lunchGap]);
    spans.push([lunchGap + HOUR * (1 + (day % 2)), base + (22 + ((seed + day) % 2)) * HOUR]);
  }
  const clipped = spans.map(([s, e]) => [s, Math.min(e ?? now, now)] as [number, number]).filter(([s, e]) => s < now && e > s);
  if (d.connected && clipped.length) {
    const last = clipped[clipped.length - 1];
    if (now - last[1] < 4 * HOUR) last[1] = now; else clipped.push([now - HOUR, now]);
  }
  return { first: now - 30 * DAY, last: d.connected ? now : (clipped.at(-1)?.[1] ?? null), spans: clipped.map(([s, e], i) => [s, d.connected && i === clipped.length - 1 ? null : e]) };
}

/** The device's record from the background monitor (or a demo week). */
function useDeviceTimeline(d: any) {
  const { mode } = useApp();
  const [tl, setTl] = useState<TimelineDevice | null | undefined>(undefined);
  useEffect(() => {
    if (!d) return;
    if (mode === 'demo' || !bridge?.app.timeline) { setTl(mode === 'demo' ? demoTimeline(d) : null); return; }
    let live = true;
    unwrap(bridge.app.timeline()).then((t: Timeline) => { if (live) setTl(t?.devices?.[macKey(d.mac)] ?? null); }).catch(() => live && setTl(null));
    return () => { live = false; };
  }, [d?.mac, d?.connected, mode]); // eslint-disable-line react-hooks/exhaustive-deps
  return tl;
}

/** Online periods for the last 7 days, one bar per day, plus first/last seen. */
export function DeviceTimeline({ d }: { d: any }) {
  const tl = useDeviceTimeline(d);
  const days = useMemo(() => {
    if (!tl) return null;
    const now = Date.now();
    const midnight = new Date(); midnight.setHours(0, 0, 0, 0);
    const spans = tl.spans.map(([s, e]) => [s, e ?? now] as [number, number]);
    const out: { label: string; start: number; segs: [number, number][]; future: number }[] = [];
    let online = 0, observed = 0;
    for (let i = 0; i < 7; i++) {
      const start = midnight.getTime() - i * DAY, end = start + DAY;
      const segs = spans.filter(([s, e]) => e > start && s < end).map(([s, e]) => [Math.max(s, start), Math.min(e, end)] as [number, number]);
      online += segs.reduce((a, [s, e]) => a + (e - s), 0);
      observed += Math.max(0, Math.min(end, now) - Math.max(start, tl.first));
      const label = i === 0 ? 'Today' : i === 1 ? 'Yesterday' : new Date(start).toLocaleDateString(undefined, { weekday: 'short' });
      out.push({ label, start, segs, future: now < end ? (end - now) / DAY : 0 });
    }
    return { rows: out, pct: observed > 0 ? Math.round((online / observed) * 100) : null };
  }, [tl]);

  if (tl === undefined) return null;
  if (!tl || !days) {
    return <p className="muted" style={{ fontSize: 12.5, margin: 0 }}>Zero+ records when this device is online while it’s running in the background. Check back after a while to see its week.</p>;
  }
  return (
    <div className="tl">
      <div className="tl-facts">
        <span>{d.connected ? <b className="tl-on">Online now</b> : <>Last online <b>{tl.last ? timeAgo(new Date(tl.last).toISOString()) : 'not seen yet'}</b></>}</span>
        {days.pct != null && <span>Online <b>{days.pct}%</b> of the last 7 days</span>}
        <span>First seen by Zero+ <b>{new Date(tl.first).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}</b></span>
      </div>
      <div className="tl-grid" role="img" aria-label={`When ${d.nickname ?? 'this device'} was online over the last 7 days`}>
        {days.rows.map((r) => (
          <div key={r.start} className="tl-row">
            <span className="tl-day">{r.label}</span>
            <span className="tl-bar">
              {r.segs.map(([s, e], i) => (
                <i key={i} style={{ left: `${((s - r.start) / DAY) * 100}%`, width: `${Math.max(0.4, ((e - s) / DAY) * 100)}%` }}
                  title={`${new Date(s).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })} – ${new Date(e).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}`} />
              ))}
              {r.future > 0 && <em style={{ width: `${r.future * 100}%` }} />}
            </span>
          </div>
        ))}
        <div className="tl-row tl-axis"><span className="tl-day" /><span className="tl-hours"><span>12am</span><span>6am</span><span>12pm</span><span>6pm</span><span>12am</span></span></div>
      </div>
    </div>
  );
}

/** Your own note on a device, saved on this PC when you click away. */
export function DeviceNote({ d }: { d: any }) {
  const notes = useNotes();
  const saved = notes[macKey(d.mac)] ?? '';
  const [text, setText] = useState(saved);
  const [state, setState] = useState<'idle' | 'saving' | 'saved'>('idle');
  useEffect(() => { setText(saved); }, [d.mac, saved]);
  const save = async () => {
    if (text.trim() === saved) return;
    setState('saving');
    try { await saveNote(d.mac, text); setState('saved'); setTimeout(() => setState('idle'), 1500); } catch { setState('idle'); }
  };
  if (!d.mac) return null;
  return (
    <div className="dv-note">
      <textarea className="input" rows={2} maxLength={2000} value={text} placeholder="Add a note, e.g. “Mum’s work laptop” or “smart plug in the garage”"
        onChange={(e) => setText(e.target.value)} onBlur={save} aria-label="Note about this device" />
      <span className="muted">{state === 'saving' ? 'Saving…' : state === 'saved' ? 'Saved' : 'Only on this PC. Searchable from the device list and Ctrl+K.'}</span>
    </div>
  );
}
