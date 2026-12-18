import { useEffect, useState } from 'react';
import { ExternalLink, History } from 'lucide-react';
import { useApp } from '../state';
import { appApi } from '../lib/api';
import { KINDS, KIND_ORDER, RELEASES, releasesSince, type Release } from '../lib/releases';
import { BrandMark } from './BrandMark';
import { Badge, Button, cx } from './ui';

const fmtDate = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' });

function ReleaseBlock({ r, latest }: { r: Release; latest?: boolean }) {
  return (
    <section className={cx('wn-release', latest && 'latest')}>
      <div className="wn-release-head">
        <Badge tone={latest ? 'accent' : 'neutral'}>v{r.version}</Badge>
        <b>{r.headline}</b>
        <span className="wn-date">{fmtDate(r.date)}</span>
      </div>
      {KIND_ORDER.filter((k) => r.changes.some((c) => c.kind === k)).map((k) => (
        <div key={k} className={`wn-group wn-${k}`}>
          <div className="wn-group-title"><span className="wn-chip">{KINDS[k].emoji} {KINDS[k].label}</span></div>
          <ul>
            {r.changes.filter((c) => c.kind === k).map((c) => (
              <li key={c.title}><b>{c.title}</b>{c.detail && <span>{c.detail}</span>}</li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}

/**
 * Installer downloads so far, rounded down, for the thank-you card. Update it every release from
 * the GitHub release counts (the .exe files only: latest.yml and .blockmap are update checks).
 */
export const DOWNLOADS = 200;
const SITE = 'https://jclabs.pages.dev';

/** A thank-you to everyone using Zero+, shown above the changes in every update pop-up. */
function ThanksCard() {
  return (
    <section className="wn-thanks" aria-labelledby="wn-thanks-title">
      <h3 id="wn-thanks-title">💙 Thank you!</h3>
      <p>A big thank you to everyone using Zero+. We’ve just passed <b>{DOWNLOADS} downloads</b>! I started it as a small app to look after my own eero network, and every download, bug report, idea and kind word since has helped make it better. Your support means a lot and it keeps me building.</p>
      <p>Zero+ is one of a few free apps I make under <b>JC Labs</b>. If you like it, check out my other apps at <b>jclabs.pages.dev</b>, like <b>DriverDuel</b>, which lets you test two graphics drivers side by side on your PC. More are on the way.</p>
      <p>Thanks again for being here.<br /><span className="wn-thanks-sign">— Jake Coolnia</span></p>
      <Button icon={ExternalLink} onClick={() => { appApi.openExternal(SITE).catch(() => {}); }}>Visit jclabs.pages.dev</Button>
    </section>
  );
}

/**
 * The update catalog. In "update" mode it lists every version since the one you last saw;
 * in "history" mode it lists every version.
 */
export function WhatsNewDialog({ releases, mode, version, onClose }: { releases: Release[]; mode: 'update' | 'history'; version: string; onClose(): void }) {
  const [showAll, setShowAll] = useState(mode === 'history');
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  const list = showAll ? RELEASES : releases;
  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal wn-modal" role="dialog" aria-modal="true" aria-label="What's new in Zero+">
        <header className="wn-hero">
          <BrandMark size={52} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <h2>{mode === 'update' ? `Zero+ updated to ${version}` : 'What’s new in Zero+'}</h2>
            <p>{mode === 'update'
              ? releases.length > 1 ? `Here’s everything that changed in the last ${releases.length} updates.` : 'Here’s what’s new in this version.'
              : `Every version of Zero+, newest first. You’re on ${version}.`}</p>
          </div>
        </header>
        <div className="wn-body">
          {mode === 'update' && <ThanksCard />}
          {list.map((r, i) => <ReleaseBlock key={r.version} r={r} latest={i === 0 && r.version === version} />)}
        </div>
        <footer className="modal-foot">
          {!showAll && RELEASES.length > releases.length && (
            <Button variant="ghost" icon={History} onClick={() => setShowAll(true)}>Earlier versions</Button>
          )}
          <Button variant="primary" onClick={onClose} autoFocus>{mode === 'update' ? 'Got it' : 'Close'}</Button>
        </footer>
      </div>
    </div>
  );
}

/** Shows the update catalog once, the first time Zero+ opens after an update. */
export function WhatsNewOnLaunch() {
  const { prefs, updatePrefs } = useApp();
  const [state, setState] = useState<{ version: string; releases: Release[] } | null>(null);
  useEffect(() => {
    let cancelled = false;
    appApi.info().then((info) => {
      if (cancelled || !info?.version || info.platform === 'web') return;
      if (prefs.lastSeenVersion === info.version) return;
      const releases = releasesSince(prefs.lastSeenVersion || null, info.version);
      // Someone updating from a version before this window existed sees just the latest release.
      const show = prefs.lastSeenVersion ? releases : releases.slice(0, 1);
      if (show.length) setState({ version: info.version, releases: show });
      else updatePrefs({ lastSeenVersion: info.version });
    }).catch(() => {});
    return () => { cancelled = true; };
    // Only on launch.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  if (!state) return null;
  return (
    <WhatsNewDialog mode="update" version={state.version} releases={state.releases}
      onClose={() => { updatePrefs({ lastSeenVersion: state.version }); setState(null); }} />
  );
}
