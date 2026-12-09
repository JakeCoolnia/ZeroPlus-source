import { createContext, useContext, useEffect, useId, useRef, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, ArrowLeft, Check, Copy, Eye, EyeOff, Info, Loader2, X, type LucideIcon } from 'lucide-react';
import { appApi } from '../lib/api';

export function cx(...c: (string | false | null | undefined)[]) {
  return c.filter(Boolean).join(' ');
}

// ---------- Layout ----------
export function PageHeader({ title, subtitle, actions, badge }: { title: ReactNode; subtitle?: ReactNode; actions?: ReactNode; badge?: ReactNode }) {
  return (
    <div className="page-header">
      <div>
        <h1>{title}{badge}</h1>
        {subtitle && <p>{subtitle}</p>}
      </div>
      {actions && <div className="page-actions">{actions}</div>}
    </div>
  );
}

export function Card({ title, icon: Icon, actions, children, className, pad = true, subtitle }: {
  title?: ReactNode; subtitle?: ReactNode; icon?: LucideIcon; actions?: ReactNode; children?: ReactNode; className?: string; pad?: boolean;
}) {
  return (
    <section className={cx('card', className)}>
      {(title || actions) && (
        <header className="card-head">
          <div className="card-title">
            {Icon && <span className="card-icon"><Icon size={16} /></span>}
            <div>
              <h3>{title}</h3>
              {subtitle && <p>{subtitle}</p>}
            </div>
          </div>
          {actions && <div className="card-actions">{actions}</div>}
        </header>
      )}
      <div className={cx(pad && 'card-body')}>{children}</div>
    </section>
  );
}

export function Stat({ label, value, sub, icon: Icon, tone }: { label: string; value: ReactNode; sub?: ReactNode; icon?: LucideIcon; tone?: string }) {
  return (
    <div className="stat">
      <div className="stat-top">
        <span>{label}</span>
        {Icon && <span className={cx('stat-icon', tone && `tone-${tone}`)}><Icon size={15} /></span>}
      </div>
      <div className="stat-value">{value}</div>
      {sub && <div className="stat-sub">{sub}</div>}
    </div>
  );
}

// ---------- Controls ----------
type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  size?: 'sm' | 'md';
  icon?: LucideIcon;
  loading?: boolean;
};
export function Button({ variant = 'secondary', size = 'md', icon: Icon, loading, children, className, disabled, ...rest }: BtnProps) {
  // An icon-only button is named by its tooltip, so screen readers say what it does.
  const name = rest['aria-label'] ?? (!children ? rest.title : undefined);
  return (
    <button type="button" className={cx('btn', `btn-${variant}`, size === 'sm' && 'btn-sm', !children && 'btn-icon', className)} disabled={disabled || loading} {...rest} aria-label={name}>
      {loading ? <Loader2 size={size === 'sm' ? 14 : 16} className="spin" /> : Icon && <Icon size={size === 'sm' ? 14 : 16} />}
      {children && <span>{children}</span>}
    </button>
  );
}

export function Toggle({ checked, onChange, disabled, label }: { checked: boolean; onChange(v: boolean): void; disabled?: boolean; label?: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      className={cx('toggle', checked && 'on')}
      onClick={() => onChange(!checked)}
    >
      <span className="toggle-knob" />
    </button>
  );
}

/** A setting's title names the drop-down beside it (see Select), for screen readers. */
const RowLabel = createContext<string | undefined>(undefined);

export function SettingRow({ title, desc, children, badge }: { title: ReactNode; desc?: ReactNode; children?: ReactNode; badge?: ReactNode }) {
  const id = useId();
  return (
    <div className="setting-row">
      <div className="setting-text">
        <div className="setting-title" id={id}>{title}{badge}</div>
        {desc && <div className="setting-desc">{desc}</div>}
      </div>
      <div className="setting-control"><RowLabel.Provider value={id}>{children}</RowLabel.Provider></div>
    </div>
  );
}

export function Field({ label, hint, error, children }: { label: string; hint?: ReactNode; error?: string | null; children: ReactNode }) {
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      {children}
      {error ? <span className="field-error">{error}</span> : hint ? <span className="field-hint">{hint}</span> : null}
    </label>
  );
}

export function Input(props: InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={cx('input', props.className)} />;
}

export function PasswordInput({ value, onChange, placeholder, autoFocus }: { value: string; onChange(v: string): void; placeholder?: string; autoFocus?: boolean }) {
  const [show, setShow] = useState(false);
  return (
    <div className="input-wrap">
      <input className="input mono" type={show ? 'text' : 'password'} value={value} placeholder={placeholder} autoFocus={autoFocus}
        onChange={(e) => onChange(e.target.value)} spellCheck={false} autoComplete="off" />
      <button type="button" className="input-adorn" onClick={() => setShow((s) => !s)} aria-label={show ? 'Hide password' : 'Show password'}>
        {show ? <EyeOff size={15} /> : <Eye size={15} />}
      </button>
    </div>
  );
}

export function Select({ value, onChange, options, className, disabled, label }: { value: string | number; onChange(v: string): void; options: { value: string | number; label: string }[]; className?: string; disabled?: boolean; label?: string }) {
  const rowLabel = useContext(RowLabel);
  return (
    <select className={cx('input select', className)} value={value} disabled={disabled} aria-label={label} aria-labelledby={label ? undefined : rowLabel} onChange={(e) => onChange(e.target.value)}>
      {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
    </select>
  );
}

export function Segmented<T extends string>({ value, onChange, options }: { value: T; onChange(v: T): void; options: { value: NoInfer<T>; label: string; count?: number }[] }) {
  return (
    <div className="segmented" role="tablist">
      {options.map((o) => (
        <button key={o.value} type="button" role="tab" aria-selected={value === o.value} className={cx(value === o.value && 'active')} onClick={() => onChange(o.value)}>
          {o.label}
          {o.count != null && <span className="seg-count">{o.count}</span>}
        </button>
      ))}
    </div>
  );
}

export function CopyButton({ text, label }: { text: string; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <Button size="sm" variant="ghost" icon={done ? Check : Copy} title={label ? undefined : done ? 'Copied' : `Copy ${text}`} onClick={async () => {
      try { await appApi.copy(text); setDone(true); setTimeout(() => setDone(false), 1500); } catch { /* ignore */ }
    }}>{label}</Button>
  );
}

/**
 * A table that scrolls when the window is too small for it. Only then can it take keyboard focus
 * (so the arrow keys can scroll it), and screen readers announce it by its label.
 */
export function TableWrap({ label, maxHeight, children }: { label: string; maxHeight?: number; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [scrolls, setScrolls] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const check = () => setScrolls(el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1);
    check();
    const ro = new ResizeObserver(check);
    ro.observe(el);
    if (el.firstElementChild) ro.observe(el.firstElementChild);
    return () => ro.disconnect();
  }, []);
  return (
    <div ref={ref} className="table-wrap" style={maxHeight ? { maxHeight, overflowY: 'auto' } : undefined}
      tabIndex={scrolls ? 0 : undefined} role={scrolls ? 'region' : undefined} aria-label={scrolls ? label : undefined}>
      {children}
    </div>
  );
}

// ---------- Display ----------
export function Badge({ tone = 'neutral', children, title }: { tone?: 'neutral' | 'good' | 'warn' | 'bad' | 'accent' | 'beta'; children: ReactNode; title?: string }) {
  return <span className={cx('badge', `badge-${tone}`)} title={title}>{children}</span>;
}

export const BetaBadge = () => (
  <Badge tone="beta" title="Uses an unconfirmed eero endpoint. If a change fails, check Troubleshooting → API log.">Beta</Badge>
);

export function StatusDot({ tone }: { tone: 'good' | 'warn' | 'bad' | 'off' }) {
  return <span className={cx('dot', `dot-${tone}`)} />;
}

export function SignalBars({ bars, max = 4, size = 14 }: { bars: number; max?: number; size?: number }) {
  const tone = bars >= 3 ? 'good' : bars === 2 ? 'warn' : 'bad';
  return (
    <span className={cx('bars', `bars-${tone}`)} style={{ height: size }} role="img" aria-label={`Signal: ${bars} of ${max} bars`}>
      {Array.from({ length: max }, (_, i) => (
        <i key={i} className={cx(i < bars && 'lit')} style={{ height: `${((i + 1) / max) * 100}%` }} />
      ))}
    </span>
  );
}

export function Meter({ value, tone = 'accent' }: { value: number; tone?: string }) {
  return (
    <div className="meter"><div className={cx('meter-fill', `tone-${tone}`)} style={{ width: `${Math.max(0, Math.min(100, value))}%` }} /></div>
  );
}

export function Skeleton({ h = 16, w = '100%', r = 8 }: { h?: number; w?: number | string; r?: number }) {
  return <div className="skeleton" style={{ height: h, width: w, borderRadius: r }} />;
}

export function Empty({ icon: Icon = Info, title, children, action }: { icon?: LucideIcon; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="empty">
      <div className="empty-icon"><Icon size={20} /></div>
      <div className="empty-title">{title}</div>
      {children && <div className="empty-body">{children}</div>}
      {action}
    </div>
  );
}

export function Notice({ tone = 'info', children, title }: { tone?: 'info' | 'warn' | 'bad'; title?: string; children: ReactNode }) {
  const Icon = tone === 'info' ? Info : AlertTriangle;
  return (
    <div className={cx('notice', `notice-${tone}`)}>
      <Icon size={16} />
      <div>{title && <strong>{title}</strong>}<div>{children}</div></div>
    </div>
  );
}

export function ErrorState({ error, onRetry }: { error: any; onRetry?: () => void }) {
  return (
    <Empty icon={AlertTriangle} title="Couldn’t load this" action={onRetry && <Button size="sm" onClick={onRetry}>Try again</Button>}>
      {error?.message || 'Unknown error'}
    </Empty>
  );
}

// ---------- Overlays ----------
const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * For an open panel or dialog: Tab and Shift+Tab stay inside it, Esc closes it, and focus goes
 * back to whatever had it when it closes. With one open on top of another (a confirm over a
 * panel), only the top one responds.
 */
// Whether the last thing the user did was click/tap or press a key. A panel opened with the mouse
// still moves focus inside it (for screen readers and Tab), but without the keyboard focus ring.
let lastInput: 'pointer' | 'keyboard' = 'keyboard';
if (typeof window !== 'undefined') {
  window.addEventListener('pointerdown', () => { lastInput = 'pointer'; }, true);
  window.addEventListener('keydown', () => { lastInput = 'keyboard'; }, true);
}
function focusQuietly(el: HTMLElement) {
  if (lastInput === 'pointer') {
    el.setAttribute('data-quiet-focus', '');
    const clear = () => { el.removeAttribute('data-quiet-focus'); el.removeEventListener('blur', clear); window.removeEventListener('keydown', clear, true); };
    el.addEventListener('blur', clear);
    window.addEventListener('keydown', clear, true);
  }
  el.focus();
}

function useDialog(open: boolean, onClose: () => void) {
  const ref = useRef<HTMLElement | null>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    if (!open) return;
    const before = document.activeElement as HTMLElement | null;
    const isTop = () => {
      const all = document.querySelectorAll('[aria-modal="true"]');
      return all[all.length - 1] === ref.current;
    };
    const items = () => [...(ref.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? [])].filter((el) => el.getClientRects().length > 0);
    // Start inside (unless something in it already took focus, like an autofocus field).
    const start = setTimeout(() => {
      const box = ref.current;
      if (box && !box.contains(document.activeElement)) focusQuietly(items()[0] ?? box);
    }, 0);
    const onKey = (e: KeyboardEvent) => {
      const box = ref.current;
      if (!box) return;
      // Another dialog has focus (quick search, What's new, a confirm): leave the keys to it.
      const owner = (document.activeElement as HTMLElement | null)?.closest?.('[aria-modal="true"]');
      if (owner && owner !== box) return;
      if (!owner && !isTop()) return;
      if (e.key === 'Escape') { e.stopPropagation(); closeRef.current(); return; }
      if (e.key !== 'Tab') return;
      const list = items();
      if (!list.length) { e.preventDefault(); box.focus(); return; }
      const first = list[0], last = list[list.length - 1];
      const active = document.activeElement as HTMLElement | null;
      if (!active || !box.contains(active)) { e.preventDefault(); (e.shiftKey ? last : first).focus(); }
      else if (e.shiftKey && active === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && active === last) { e.preventDefault(); first.focus(); }
    };
    window.addEventListener('keydown', onKey, true);
    return () => {
      clearTimeout(start);
      window.removeEventListener('keydown', onKey, true);
      if (before && before.isConnected) before.focus?.();
    };
  }, [open]);
  return ref;
}

export function Modal({ open, title, onClose, children, footer, width = 520 }: {
  open: boolean; title: ReactNode; onClose(): void; children: ReactNode; footer?: ReactNode; width?: number;
}) {
  const ref = useDialog(open, onClose);
  if (!open) return null;
  return createPortal(
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" style={{ width }} role="dialog" aria-modal="true" tabIndex={-1} ref={(el) => { ref.current = el; }}>
        <header className="modal-head">
          <h3>{title}</h3>
          <button className="icon-btn" onClick={onClose} aria-label="Close" title="Close (Esc)"><X size={16} /></button>
        </header>
        <div className="modal-body">{children}</div>
        {footer && <footer className="modal-foot">{footer}</footer>}
      </div>
    </div>,
    document.body,
  );
}

export function Drawer({ open, title, onClose, children, footer }: { open: boolean; title: ReactNode; onClose(): void; children: ReactNode; footer?: ReactNode }) {
  const ref = useDialog(open, onClose);
  if (!open) return null;
  // Rendered on <body> (not inside the draggable top bar) and kept below the title bar, so
  // Windows' own minimise/maximise/close buttons never cover the panel's way out.
  return createPortal(
    <div className="overlay overlay-drawer" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <aside className="drawer" role="dialog" aria-modal="true" tabIndex={-1} ref={(el) => { ref.current = el; }}>
        <header className="modal-head">
          <div className="drawer-title">
            <button className="icon-btn" onClick={onClose} aria-label="Back" title="Back"><ArrowLeft size={16} /></button>
            <h3>{title}</h3>
          </div>
          <button className="icon-btn" onClick={onClose} aria-label="Close" title="Close (Esc)"><X size={16} /></button>
        </header>
        <div className="drawer-body">{children}</div>
        <footer className="modal-foot">
          <Button variant="ghost" className="drawer-close" onClick={onClose}>Close</Button>
          {footer}
        </footer>
      </aside>
    </div>,
    document.body,
  );
}

export function SaveBar({ dirty, saving, onSave, onDiscard, message = 'You have unsaved changes', disabled }: {
  dirty: boolean; saving?: boolean; onSave(): void; onDiscard(): void; message?: string; disabled?: boolean;
}) {
  return (
    <div className={cx('savebar', dirty && 'show')} aria-hidden={!dirty}>
      <span className="savebar-msg"><span className="pulse" />{message}</span>
      <div className="savebar-actions">
        <Button variant="ghost" onClick={onDiscard} disabled={saving}>Discard</Button>
        <Button variant="primary" onClick={onSave} loading={saving} disabled={disabled}>Save changes</Button>
      </div>
    </div>
  );
}

export function KV({ items }: { items: [ReactNode, ReactNode][] }) {
  return (
    <dl className="kv">
      {items.map(([k, v], i) => (
        <div key={i} className="kv-row"><dt>{k}</dt><dd>{v ?? '—'}</dd></div>
      ))}
    </dl>
  );
}
