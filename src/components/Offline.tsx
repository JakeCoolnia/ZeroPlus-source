import { useEffect, useState } from 'react';
import { CloudOff, RefreshCw } from 'lucide-react';
import { useApp } from '../state';
import { bridge, isCloudDown, unwrap, type LocalCheck } from '../lib/api';
import { lastDataAt } from '../lib/query';
import { Button } from './ui';

/** True while eero's servers can't be reached (updates when that changes). */
export function useCloudDown() {
  const [down, setDown] = useState(isCloudDown());
  useEffect(() => {
    const on = (e: Event) => setDown((e as CustomEvent<string>).detail === 'down');
    window.addEventListener('zeroplus:cloud', on);
    return () => window.removeEventListener('zeroplus:cloud', on);
  }, []);
  return down;
}

/** What the local check means, in plain words. */
function verdict(c: LocalCheck | null) {
  if (!c) return { title: 'Can’t reach eero’s servers', body: 'Checking this PC’s connection…' };
  if (!c.connected) return { title: 'This PC is offline', body: 'It isn’t connected to any network. Check its Wi‑Fi or network cable.' };
  if (c.internet) return { title: 'eero’s servers aren’t answering', body: 'Your internet works, so this is on eero’s side. It usually clears up by itself within a few minutes.' };
  if (c.gatewayUp) return { title: 'Your internet is down', body: `Your gateway eero${c.gatewayIp ? ` (${c.gatewayIp})` : ''} is answering, so your home network is fine. The problem is between your eero and your internet provider.` };
  return { title: 'This PC can’t reach your eero or the internet', body: 'Check this PC’s Wi‑Fi or cable. If other devices are also offline, try restarting your gateway eero.' };
}

/**
 * When eero's cloud can't be reached, Zero+ can't load anything new. This banner says what this
 * PC can still see for itself (is it the internet, the eero, or this PC?) and keeps showing the
 * last data Zero+ had.
 */
export function OfflineBanner() {
  const { mode, refreshAll } = useApp();
  const down = useCloudDown();
  const [check, setCheck] = useState<LocalCheck | null>(null);
  const [retrying, setRetrying] = useState(false);

  useEffect(() => {
    if (!down || mode === 'demo' || !bridge?.app.localCheck) { setCheck(null); return; }
    let live = true;
    const run = () => unwrap(bridge!.app.localCheck!()).then((c) => live && setCheck(c)).catch(() => {});
    run();
    const t = setInterval(run, 30_000);
    return () => { live = false; clearInterval(t); };
  }, [down, mode]);

  if (!down || mode === 'demo') return null;
  const v = verdict(check);
  const at = lastDataAt();
  return (
    <div className="offline-banner" role="status">
      <CloudOff size={18} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <b>{v.title}</b>
        <span>{v.body}{at ? ` Showing the last data Zero+ had, from ${new Date(at).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}.` : ''}</span>
      </div>
      <Button size="sm" icon={RefreshCw} loading={retrying} onClick={async () => { setRetrying(true); try { await refreshAll(); } finally { setRetrying(false); } }}>Try again</Button>
    </div>
  );
}
