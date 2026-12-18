import { useEffect, useReducer } from 'react';
import { bridge, getMode, macKey, unwrap } from './api';

/**
 * Your own notes on devices ("Dad's work laptop", "smart plug in the garage"), saved on this PC
 * only. Shared by the device panel, device search and quick search. In demo mode they live in
 * memory.
 */
let notes: Record<string, string> | null = null;
let loading: Promise<void> | null = null;
const subs = new Set<() => void>();
// The demo network starts with one note, so the note icon in the device list has something to show.
const DEMO_NOTES: Record<string, string> = { '641666a10012': 'In the study. Shared with the whole family.' }; // the HP Printer
const demoNotes: Record<string, string> = { ...DEMO_NOTES };
const emit = () => subs.forEach((f) => f());

function load() {
  if (notes || loading) return;
  if (getMode() === 'demo' || !bridge?.app.notes) { notes = demoNotes; emit(); return; }
  loading = unwrap(bridge.app.notes()).then((n) => { notes = n ?? {}; }).catch(() => { notes = {}; }).finally(() => { loading = null; emit(); });
}

/** Forget the cache, e.g. after switching between demo and a real network. */
export function resetNotes() {
  notes = null;
  if (subs.size) load(); // anything still on screen gets the right set of notes
  emit();
}

export async function saveNote(mac: string, text: string) {
  const key = macKey(mac);
  if (key.length !== 12) return;
  const clean = text.trim().slice(0, 2000);
  if (getMode() === 'demo' || !bridge?.app.setNote) {
    if (clean) demoNotes[key] = clean; else delete demoNotes[key];
    notes = { ...demoNotes };
  } else {
    notes = await unwrap(bridge.app.setNote(mac, clean));
  }
  emit();
}

export function noteFor(mac?: string | null) {
  return notes?.[macKey(mac)] ?? '';
}

export function useNotes() {
  const [, force] = useReducer((x: number) => x + 1, 0);
  useEffect(() => {
    subs.add(force);
    load();
    return () => { subs.delete(force); };
  }, []);
  return notes ?? {};
}
