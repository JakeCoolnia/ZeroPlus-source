/** A tiny cache + subscription layer so pages share data and refresh together. */
import { useEffect, useReducer, useRef } from 'react';

interface Entry { data?: any; error?: any; promise?: Promise<any>; ts: number }
const cache = new Map<string, Entry>();
const fns = new Map<string, () => Promise<any>>();
const subs = new Map<string, Set<() => void>>();
// Bumped by clearCache (sign-out, demo/live switch): replies to requests made before then are dropped,
// so a slow answer can't put the previous session's data back into the cache.
let generation = 0;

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
      if (gen === generation) cache.set(key, { data, ts: Date.now() });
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
  for (const key of [...cache.keys()]) {
    if (key !== prefix && !key.startsWith(under)) continue;
    if (subs.get(key)?.size) jobs.push(load(key) ?? Promise.resolve());
    else cache.delete(key);
  }
  return Promise.all(jobs);
}

export function clearCache() {
  generation++;
  cache.clear();
  subs.forEach((_s, k) => notify(k));
}
