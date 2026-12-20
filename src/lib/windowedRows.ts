import { useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react';

/** Lists up to this long draw every row; longer ones draw only what's on screen (plus a margin). */
export const WINDOW_FROM = 120;
const MARGIN_PX = 900; // rows drawn above and below the visible part, so fast scrolling stays filled in

/**
 * Draws only the table rows near the visible part of the page, for very long lists (a network
 * with hundreds of devices). Rows of each kind are measured once drawn, so the spacers above and
 * below keep the scroll bar the same size as the full list. `kinds[i]` names row i's kind (e.g.
 * 'row' or 'group'); rows of a kind are assumed to be the same height.
 */
export function useWindowedRows(kinds: string[], bodyRef: RefObject<HTMLTableSectionElement | null>, guess: Record<string, number>) {
  const on = kinds.length > WINDOW_FROM;
  const [heights, setHeights] = useState(guess);
  const [range, setRange] = useState<[number, number]>([0, Math.min(kinds.length, 60)]);
  const offsets = useMemo(() => {
    const o = new Float64Array(kinds.length + 1);
    for (let i = 0; i < kinds.length; i++) o[i + 1] = o[i] + (heights[kinds[i]] ?? 50);
    return o;
  }, [kinds, heights]);
  const latest = useRef(offsets);
  latest.current = offsets;

  // Follow the page's scrolling and the window's size.
  useLayoutEffect(() => {
    if (!on) return;
    const body = bodyRef.current;
    const scroller = body?.closest('.content') as HTMLElement | null;
    if (!body || !scroller) return;
    let frame = 0;
    const update = () => {
      frame = 0;
      const o = latest.current;
      const n = o.length - 1;
      const top = body.getBoundingClientRect().top - scroller.getBoundingClientRect().top; // where the rows start, on screen
      const from = -top - MARGIN_PX;
      const to = -top + scroller.clientHeight + MARGIN_PX;
      let lo = 0, hi = n;
      while (lo < hi) { const mid = (lo + hi) >> 1; if (o[mid + 1] <= from) lo = mid + 1; else hi = mid; }
      const start = lo;
      let end = start;
      while (end < n && o[end] < to) end++;
      setRange((r) => (r[0] === start && r[1] === end ? r : [start, end]));
    };
    const soon = () => { if (!frame) frame = requestAnimationFrame(update); };
    update();
    scroller.addEventListener('scroll', soon, { passive: true });
    const ro = new ResizeObserver(soon);
    ro.observe(scroller);
    return () => { cancelAnimationFrame(frame); scroller.removeEventListener('scroll', soon); ro.disconnect(); };
  }, [on, offsets, bodyRef]);

  // Measure the rows actually drawn, once per kind (and again if the text size changes them).
  useLayoutEffect(() => {
    if (!on || !bodyRef.current) return;
    const seen: Record<string, number> = {};
    for (const tr of bodyRef.current.querySelectorAll<HTMLTableRowElement>('tr[data-kind]')) {
      const k = tr.dataset.kind!;
      if (!(k in seen)) seen[k] = tr.getBoundingClientRect().height;
    }
    const changed = Object.entries(seen).some(([k, h]) => h > 0 && Math.abs((heights[k] ?? 0) - h) > 0.5);
    if (changed) setHeights((old) => ({ ...old, ...Object.fromEntries(Object.entries(seen).filter(([, h]) => h > 0)) }));
  }, [on, range, kinds, heights, bodyRef]);

  if (!on) return { on, start: 0, end: kinds.length, padTop: 0, padBottom: 0 };
  const start = Math.min(range[0], kinds.length);
  const end = Math.min(Math.max(range[1], start), kinds.length);
  return { on, start, end, padTop: offsets[start], padBottom: offsets[kinds.length] - offsets[end] };
}
