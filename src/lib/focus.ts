import { useEffect, useRef } from 'react';

/**
 * "Open this device on that page": used by quick search and right-click menus to jump to a page
 * and select something there (a device on Devices or the map, an eero on eeros).
 */
type Target = { page: string; id: string };
let pending: Target | null = null;
const EVENT = 'zeroplus:focus';

export function requestFocus(page: string, id: string) {
  pending = { page, id };
  window.dispatchEvent(new CustomEvent<Target>(EVENT, { detail: pending }));
}

function take(page: string) {
  if (pending?.page !== page) return null;
  const { id } = pending;
  pending = null;
  return id;
}

/** Calls `onFocus(id)` when something asks this page to select an item (now, or on arrival). */
export function useFocusTarget(page: string, onFocus: (id: string) => void) {
  const cb = useRef(onFocus);
  cb.current = onFocus;
  useEffect(() => {
    const now = take(page);
    if (now) cb.current(now);
    const on = (e: Event) => {
      if ((e as CustomEvent<Target>).detail?.page !== page) return;
      const id = take(page);
      if (id) cb.current(id);
    };
    window.addEventListener(EVENT, on);
    return () => window.removeEventListener(EVENT, on);
  }, [page]);
}
