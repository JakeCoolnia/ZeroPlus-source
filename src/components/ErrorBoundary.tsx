import { Component, type ErrorInfo, type ReactNode } from 'react';
import { ClipboardCopy, RotateCcw, TriangleAlert } from 'lucide-react';
import { appApi, bridge } from '../lib/api';
import { Button } from './ui';

/** Saves an error to errors.log (desktop app), so it shows up in the diagnostic report. */
export function logError(where: string, e: unknown) {
  try {
    let text: string;
    try { text = typeof e === 'string' ? e : JSON.stringify(e) ?? String(e); } catch { text = String(e); }
    const err = e instanceof Error ? e : new Error(text);
    bridge?.app.logError?.({ where, message: err.message, stack: err.stack }).catch(() => {});
  } catch { /* logging must never throw */ }
}

/** Records errors that happen outside React (timers, promises nobody awaited). */
export function installGlobalErrorLogging() {
  window.addEventListener('error', (e) => logError('window', e.error ?? e.message));
  window.addEventListener('unhandledrejection', (e) => logError('promise', e.reason));
}

/**
 * If a page hits a bug, show a small "something went wrong" card in its place instead of
 * blanking the whole app. The rest of Zero+ (sidebar, other pages) keeps working.
 */
export class PageErrorBoundary extends Component<{ page: string; children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    logError(`page:${this.props.page}`, Object.assign(error, { stack: `${error.stack ?? ''}\n${info.componentStack ?? ''}`.trim() }));
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    return (
      <div className="page">
        <div className="crash-card" role="alert">
          <span className="crash-ico"><TriangleAlert size={22} /></span>
          <h2>Something went wrong on this page</h2>
          <p>The rest of Zero+ still works. Reloading the page usually fixes it. If it keeps happening, copy the details and include them when you report the problem.</p>
          <code className="crash-msg">{error.message || String(error)}</code>
          <div className="row" style={{ justifyContent: 'center', gap: 10 }}>
            <Button variant="primary" icon={RotateCcw} onClick={() => this.setState({ error: null })}>Reload page</Button>
            <Button icon={ClipboardCopy} onClick={() => appApi.copy(`Zero+ error on "${this.props.page}"\n${error.message}\n\n${error.stack ?? ''}`).catch(() => {})}>Copy details</Button>
          </div>
        </div>
      </div>
    );
  }
}

/**
 * Last line of defence for errors outside a page (sidebar, top bar, dialogs): a full-window
 * message with a Reload button instead of a blank window.
 */
export class AppErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    logError('app', Object.assign(error, { stack: `${error.stack ?? ''}\n${info.componentStack ?? ''}`.trim() }));
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    return (
      <div className="boot">
        <div className="crash-card" role="alert">
          <span className="crash-ico"><TriangleAlert size={22} /></span>
          <h2>Zero+ ran into a problem</h2>
          <p>Reloading usually fixes it. Your settings and sign-in are safe. If it keeps happening, copy the details and include them when you report the problem.</p>
          <code className="crash-msg">{error.message || String(error)}</code>
          <div className="row" style={{ justifyContent: 'center', gap: 10 }}>
            <Button variant="primary" icon={RotateCcw} onClick={() => location.reload()}>Reload Zero+</Button>
            <Button icon={ClipboardCopy} onClick={() => appApi.copy(`Zero+ error\n${error.message}\n\n${error.stack ?? ''}`).catch(() => {})}>Copy details</Button>
          </div>
        </div>
      </div>
    );
  }
}
