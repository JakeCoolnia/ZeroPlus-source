/** A tiny cache + subscription layer so pages share data and refresh together. */
import { useEffect, useReducer, useRef } from 'react';

interface Entry { data?: any; error?: any; promise?: Promise<any>; ts: number }
const cache = new Map<string, Entry>();
const fns = new Map<string, () => Promise<any>>();
const subs = new Map<string, Set<() => void>>();
// Bumped by clearCache (sign-out, demo/live switch): replies to requests made before then are dropped,
// so a slow answer can't put the previous session's data back into the cache.
let generation = 0;

/**
 * Last-known data, kept between launches for the main lists (network, eeros, devices, profiles)
 * of a real network, so pages show something straight away while fresh data loads, and still
 * show it when eero's servers can't be reached. Cleared on sign-out.
 */
const SAVE_PREFIX = 'zeroplus.data.';
const SAVED = /^net:[^:]+:live:(network|eeros|devices|profiles)$/;
let newestData = 0;
/** When the newest data on screen was fetched (0 = nothing yet). */
export const lastDataAt = () => newestData;

const lastSaved = new Map<string, { at: number; data: unknown }>();
function saveData(key: string, data: unknown, at: number) {
  if (!SAVED.test(key)) return;
  // Refreshes come every 30-60 s; the saved copy only needs to be roughly current.
  const prev = lastSaved.get(key);
  if (prev && (prev.data === data || at - prev.at < 60_000)) return;
  lastSaved.set(key, { at, data });
  try {
    const json = JSON.stringify({ at, data });
    if (json.length < 1_500_000) localStorage.setItem(SAVE_PREFIX + key, json);
  } catch { /* storage full or unavailable: not important */ }
}
function savedData(key: string): { at: number; data: any } | null {
  if (!SAVED.test(key)) return null;
  try {
    const v = JSON.parse(localStorage.getItem(SAVE_PREFIX + key) ?? 'null');
    return v && typeof v.at === 'number' ? v : null;
  } catch { return null; }
}
/** Forget the saved data (sign-out). */
export function clearSavedData() {
  lastSaved.clear();
  try {
    for (const k of Object.keys(localStorage)) if (k.startsWith(SAVE_PREFIX)) localStorage.removeItem(k);
  } catch { /* ignore */ }
}

function notify(key: string) {
  subs.get(key)?.forEach((fn) => fn());
}

function load(key: string) {
  const fn = fns.get(key);
  if (!fn) return;
  const entry = cache.get(key) ?? { ts: 0 };
  if (entry.promise) return entry.promise;
  const gen = generation;
  const promise = fn()
    .then((data) => {
      if (gen !== generation) return;
      const now = Date.now();
      cache.set(key, { data, ts: now });
      newestData = Math.max(newestData, now);
      saveData(key, data, now);
    })
    .catch((error) => {
      if (gen === generation) cache.set(key, { data: entry.data, error, ts: Date.now() });
    })
    .finally(() => notify(key));
  cache.set(key, { ...entry, promise });
  notify(key);
  return promise;
}

export function useQuery<T = any>(key: string | null, fn: () => Promise<T>) {
  const [, force] = useReducer((x: number) => x + 1, 0);
  // The latest fetch function, through a ref so the registered loader never goes stale.
  const fnRef = useRef(fn);
  fnRef.current = fn;
  if (key && !fns.has(key)) fns.set(key, () => fnRef.current());
  // Show last-known data in the very first render (marked old, so it refreshes right away).
  if (key && !cache.has(key)) {
    const saved = savedData(key);
    if (saved) { cache.set(key, { data: saved.data, ts: 0 }); newestData = Math.max(newestData, saved.at); }
  }

  useEffect(() => {
    if (!key) return;
    // (Re)register on mount: React's development double-mount runs the cleanup below once.
    fns.set(key, () => fnRef.current());
    let set = subs.get(key);
    if (!set) subs.set(key, (set = new Set()));
    set.add(force);
    const e = cache.get(key);
    if (!e || (!e.promise && Date.now() - e.ts > 15000)) load(key);
    return () => {
      set!.delete(force);
      // Last subscriber gone: drop the bookkeeping, including the fetch function, which
      // would otherwise keep the closed page's data alive. The cached data stays until the
      // next refresh, so going back to the page is still instant.
      if (!set!.size) {
        subs.delete(key);
        fns.delete(key);
      }
    };
  }, [key]);

  const e = key ? cache.get(key) : undefined;
  return {
    data: e?.data as T | undefined,
    error: e?.error as Error | undefined,
    loading: !!e?.promise && e?.data === undefined,
    refreshing: !!e?.promise,
    refetch: () => (key ? load(key) : Promise.resolve()),
  };
}

/**
 * Re-fetch every active query under a key prefix ("net:123" covers "net:123:…" but not
 * "net:1234:…"); drop inactive ones.
 */
export function invalidate(prefix: string) {
  const jobs: Promise<any>[] = [];
  const under = prefix.endsWith(':') ? prefix : `${prefix}:`;
  // oxlint-disable-next-line unicorn/no-useless-spread -- copy: the loop deletes from the cache as it goes
  for (const key of [...cache.keys()]) {
    if (key !== prefix && !key.startsWith(under)) continue;
    if (subs.get(key)?.size) jobs.push(load(key) ?? Promise.resolve());
    else cache.delete(key);
  }
  return Promise.all(jobs);
}

export function clearCache() {
  generation++;
  newestData = 0;
  cache.clear();
  subs.forEach((_s, k) => notify(k));
}
