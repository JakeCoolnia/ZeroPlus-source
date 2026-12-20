// Code coverage for the end-to-end runs (only when ZEROPLUS_COVERAGE_DIR is set, see
// test/coverage.mjs). The background process writes its own coverage through NODE_V8_COVERAGE.
// The page code is built with Istanbul counters (window.__coverage__, vite.config.mts), and this
// file saves each page's counters through DevTools. A page that closes or reloads between two
// saves loses what it ran since the last save, so the numbers are an undercount, never an overcount.
import { writeFileSync } from 'node:fs';
import path from 'node:path';

export const COVERAGE_DIR = process.env.ZEROPLUS_COVERAGE_DIR || null;

async function evaluate(t, expression) {
  const ws = new WebSocket(t.webSocketDebuggerUrl);
  await new Promise((r, j) => { ws.addEventListener('open', r, { once: true }); ws.addEventListener('error', j, { once: true }); });
  try {
    return await new Promise((resolve) => {
      const timer = setTimeout(() => resolve(null), 15000);
      ws.addEventListener('message', (e) => { const m = JSON.parse(e.data); if (m.id === 1) { clearTimeout(timer); resolve(m.result?.result?.value ?? null); } });
      ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression, awaitPromise: true, returnByValue: true } }));
    });
  } finally { ws.close(); }
}

let running = null;
/** Saves the counters of every open page (one file per page load, replaced on each save). */
export async function snapshot(port) {
  if (!COVERAGE_DIR || running) return;
  running = take(port);
  try { await running; } finally { running = null; }
}
async function take(port) {
  let pages = [];
  try { pages = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).filter((p) => p.type === 'page'); } catch { return; }
  for (const p of pages) {
    // Each page load gets its own id, so a reload starts a new file instead of replacing the old one.
    const json = await evaluate(p, 'window.__coverage__ ? JSON.stringify({ id: (window.__zpCoverageId ??= crypto.randomUUID()), map: window.__coverage__ }) : null').catch(() => null);
    if (!json) continue;
    const { id, map } = JSON.parse(json);
    writeFileSync(path.join(COVERAGE_DIR, `istanbul-${id}.json`), JSON.stringify(map));
  }
}

/** Saves the pages' counters and asks the background process to write its coverage now. */
export async function finish(port) {
  if (!COVERAGE_DIR) return;
  await running;
  await snapshot(port);
  let pages = [];
  try { pages = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).filter((p) => p.type === 'page' && !p.url.includes('#quick')); } catch { /* app gone */ }
  if (pages[0]) await evaluate(pages[0], 'window.meshdeck?.test?.flushCoverage?.()').catch(() => null);
}
