'use strict';
/**
 * Alert history: every alert Zero+ raises (internet down, eero offline, new device, arrivals,
 * slow speed, eeroOS updates, data alerts, timers ending, the weekly summary), kept on this PC so
 * the bell's "From Zero+" tab can show what you missed. Desktop notifications vanish after a few
 * seconds; this list doesn't. Alerts held back by quiet hours are kept too, marked as such.
 *
 * alerts.json: { seenAt, items: [{ id, at, kind, title, body, page, quiet? }] }, newest first,
 * at most MAX items and KEEP_DAYS days.
 */

const FILE = 'alerts.json';
const MAX = 300;
const KEEP_DAYS = 30;
const DAY = 24 * 3600_000;
const PAGE_RE = /^[a-z-]{1,30}$/;
const KIND_RE = /^[a-z]{1,20}$/;

const text = (v, n) => (typeof v === 'string' ? v.slice(0, n) : '');

class AlertLog {
  /** store: readJson/writeJson; onChange(state): tell open windows. */
  constructor({ store, onChange, now = () => Date.now() }) {
    this.store = store;
    this.onChange = onChange;
    this.now = now;
    this.cache = null; // this process is the only writer, so the file is read once
    this.seq = 0;
  }

  state() {
    if (!this.cache) {
      const raw = this.store.readJson(FILE, null);
      const cutoff = this.now() - KEEP_DAYS * DAY;
      const items = (Array.isArray(raw?.items) ? raw.items : [])
        .filter((a) => a && typeof a.title === 'string' && Number.isFinite(a.at) && a.at >= cutoff)
        .slice(0, MAX);
      this.cache = { seenAt: Number(raw?.seenAt) || 0, items };
    }
    return { seenAt: this.cache.seenAt, items: this.cache.items.map((a) => ({ ...a })) };
  }

  save(next) {
    this.cache = next;
    this.store.writeJson(FILE, next);
    try { this.onChange?.(this.state()); } catch { /* a window closing mid-send */ }
  }

  /**
   * Record one alert. Returns the saved entry.
   * @param {{ kind?: string, title?: string, body?: string, page?: string, quiet?: boolean }} [entry]
   */
  add({ kind, title, body, page, quiet } = {}) {
    if (!title) return null;
    const at = this.now();
    const entry = {
      id: `${at.toString(36)}-${(this.seq++).toString(36)}`,
      at,
      kind: KIND_RE.test(String(kind)) ? String(kind) : 'other',
      title: text(title, 160),
      body: text(body, 400),
      page: PAGE_RE.test(String(page)) ? String(page) : '',
      ...(quiet ? { quiet: true } : {}),
    };
    const cur = this.state();
    const cutoff = at - KEEP_DAYS * DAY;
    this.save({ seenAt: cur.seenAt, items: [entry, ...cur.items.filter((a) => a.at >= cutoff)].slice(0, MAX) });
    return entry;
  }

  /** Everything up to now has been looked at (the bell's dot goes out). */
  markSeen() {
    const cur = this.state();
    if (!cur.items.length || cur.seenAt >= cur.items[0].at) return cur;
    this.save({ seenAt: this.now(), items: cur.items });
    return this.state();
  }

  /** Read the file again (after "Clear data recorded on this PC" deleted it). */
  reload() {
    this.cache = null;
    return this.state();
  }

  clear() {
    this.save({ seenAt: this.now(), items: [] });
    return this.state();
  }
}

module.exports = { AlertLog, MAX, KEEP_DAYS };
