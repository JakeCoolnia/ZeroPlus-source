import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowLeft, Gauge, Info, KeyRound, Lock, Mail, MessageSquareText, Phone, Router, ShieldCheck, Sparkles, Wifi } from 'lucide-react';
import { auth, isDesktop } from '../lib/api';
import { useApp } from '../state';
import { Button, Field, Input, Notice, Segmented } from '../components/ui';
import { BrandMark } from '../components/BrandMark';

/** Country calling codes and example numbers for the regions most eero owners are in. */
const REGIONS: Record<string, { cc: string; example: string }> = {
  AU: { cc: '61', example: '0412 345 678' }, NZ: { cc: '64', example: '021 123 4567' },
  GB: { cc: '44', example: '07700 900123' }, IE: { cc: '353', example: '085 123 4567' },
  US: { cc: '1', example: '(555) 123-4567' }, CA: { cc: '1', example: '(555) 123-4567' },
};
/**
 * This PC's country. The time zone is the better clue (many Australians run Windows in
 * English (US)), with the display language as a fallback.
 */
const REGION = (() => {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone ?? '';
    if (/^Australia\//.test(tz)) return 'AU';
    if (/^Pacific\/(Auckland|Chatham)$/.test(tz)) return 'NZ';
    if (/^Europe\/(London|Belfast)$/.test(tz)) return 'GB';
    if (tz === 'Europe/Dublin') return 'IE';
    return new Intl.Locale(navigator.language).maximize().region ?? '';
  } catch { return ''; }
})();
const LOCAL = REGIONS[REGION];

/**
 * Turn a phone number into international format (+61412345678) using this PC's region:
 * "0412 345 678" in Australia, "(555) 123-4567" in the US. Numbers starting with + or 00 are
 * taken as already international.
 */
function normalizePhone(raw: string): string | null {
  const v = raw.trim();
  if (v.startsWith('+')) return `+${v.replace(/\D/g, '')}`;
  const d = v.replace(/\D/g, '');
  if (d.startsWith('00')) return `+${d.slice(2)}`;
  if (!LOCAL) return null;
  if (LOCAL.cc === '1') {
    if (d.length === 10) return `+1${d}`;
    if (d.length === 11 && d.startsWith('1')) return `+${d}`;
    return null;
  }
  if (d.startsWith('0')) return `+${LOCAL.cc}${d.slice(1)}`;
  if (d.startsWith(LOCAL.cc)) return `+${d}`;
  return null;
}

function maskTarget(v: string) {
  if (v.includes('@')) {
    const [u, d] = v.split('@');
    return `${u.slice(0, 2)}•••@${d}`;
  }
  return `•••• ${v.slice(-4)}`;
}

export default function Login() {
  const { enterDemo, onSignedIn } = useApp();
  const [step, setStep] = useState<'id' | 'code'>('id');
  const [method, setMethod] = useState<'email' | 'phone'>('email');
  const [identifier, setIdentifier] = useState('');
  const [sentTo, setSentTo] = useState('');
  const [code, setCode] = useState<string[]>(Array(6).fill(''));
  const [remember, setRemember] = useState(true);
  const [busy, setBusy] = useState<'send' | 'verify' | 'demo' | 'resend' | 'amazon' | 'website' | null>(null);
  const [outsideError, setOutsideError] = useState<string | null>(null);

  /** Amazon or eero's website: a separate sign-in window; Zero+ carries on once eero accepts it. */
  const signInOutside = async (kind: 'amazon' | 'website') => {
    setError(null); setOutsideError(null); setBusy(kind);
    try {
      if (kind === 'amazon') await auth.amazon(remember); else await auth.eeroWebsite(remember);
      await onSignedIn();
    } catch (err: any) {
      if (err?.code !== 'signin.cancelled') setOutsideError(err?.message || 'That sign-in didn’t work. Try again.');
    } finally {
      setBusy(null);
    }
  };
  const [error, setError] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(0);
  const refs = useRef<(HTMLInputElement | null)[]>([]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  const send = async (e?: FormEvent) => {
    e?.preventDefault();
    setError(null);
    let value: string;
    if (method === 'email') {
      value = identifier.trim().toLowerCase();
      if (!/^\S+@\S+\.\S+$/.test(value)) return setError('Enter a valid email address.');
    } else {
      const p = normalizePhone(identifier);
      if (!p || p.replace(/\D/g, '').length < 8) return setError(`Enter your full mobile number${LOCAL ? `, like ${LOCAL.example}` : ' with its country code, like +61 412 345 678'}.`);
      value = p;
    }
    setBusy('send');
    try {
      await auth.login(value);
      setSentTo(value);
      setStep('code');
      setCode(Array(6).fill(''));
      setCooldown(30);
      setTimeout(() => refs.current[0]?.focus(), 50);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(null);
    }
  };

  const verify = async (digits = code.join('')) => {
    if (digits.length < 6) return;
    setError(null);
    setBusy('verify');
    try {
      await auth.verify(digits, remember);
      await onSignedIn();
    } catch (err: any) {
      setError(err.message);
      setCode(Array(6).fill(''));
      setTimeout(() => refs.current[0]?.focus(), 50);
    } finally {
      setBusy(null);
    }
  };

  const resend = async () => {
    setError(null);
    setBusy('resend');
    try {
      await auth.resend();
      setCooldown(30);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(null);
    }
  };

  const setDigit = (i: number, v: string) => {
    const d = v.replace(/\D/g, '');
    if (d.length > 1) {
      // pasted a whole code
      const next = d.slice(0, 6).split('');
      while (next.length < 6) next.push('');
      setCode(next);
      refs.current[Math.min(5, d.length)]?.focus();
      if (d.length >= 6) verify(d.slice(0, 6));
      return;
    }
    const next = [...code];
    next[i] = d;
    setCode(next);
    if (d && i < 5) refs.current[i + 1]?.focus();
    if (next.every(Boolean)) verify(next.join(''));
  };

  const unofficial = (
    <>
      <b>Unofficial app.</b> Zero+ uses eero’s unofficial cloud API, the same one the eero mobile app talks to. It isn’t made, endorsed or supported by eero or Amazon, and features may stop working if eero changes its service.
    </>
  );

  return (
    <div className="login">
      <div className="login-art drag scope-dark">
        <MeshBackdrop />
        <div className="login-brand">
          <BrandMark size={44} />
          <div><span className="login-wordmark">Zero+</span><span className="login-tag">for eero</span></div>
        </div>
        <div className="login-pitch">
          <h1>Your eero network, <em>on your desktop.</em></h1>
          <p className="lead">See every eero, device and profile at a glance. Change Wi‑Fi, guest access, reservations and ports, and get alerts when something goes wrong.</p>
          <div className="login-feats">
            <div className="login-feat"><span><Wifi size={16} /></span>Wi‑Fi, guest and advanced settings in one place</div>
            <div className="login-feat"><span><Router size={16} /></span>Every eero and device, with a live network map</div>
            <div className="login-feat"><span><Gauge size={16} /></span>Speed, signal and data usage insights</div>
            <div className="login-feat"><span><ShieldCheck size={16} /></span>Your sign-in stays encrypted on this PC</div>
          </div>
        </div>
        <div className="login-notice"><Info size={15} /><p>{unofficial}</p></div>
      </div>

      <div className="login-form-wrap">
        <div className="login-form">
          {step === 'id' ? (
            <form onSubmit={send}>
              <div className="login-form-brand"><BrandMark size={34} /><span className="login-wordmark">Zero+</span></div>
              <h2>Sign in with your eero account</h2>
              <p className="sub">Enter the email or mobile number on your eero account and eero sends you a one-time code, just like the eero app. If your eero account is linked to Amazon, use <b>Sign in with Amazon</b> below.</p>
              {!isDesktop && (
                <div style={{ marginBottom: 16 }}><Notice tone="warn" title="Browser preview">You can only sign in to eero from the Zero+ desktop app. You can still explore demo mode here.</Notice></div>
              )}
              <Segmented<'email' | 'phone'> value={method} onChange={(m) => { setMethod(m); setIdentifier(''); setError(null); }}
                options={[{ value: 'email', label: 'Email' }, { value: 'phone', label: 'Mobile number' }]} />
              <div className="mt-16">
                {method === 'email' ? (
                  <Field label="Email address" error={error}>
                    <div className="login-input"><Mail size={15} /><Input autoFocus type="email" value={identifier} onChange={(e) => setIdentifier(e.target.value)} placeholder="you@example.com" autoComplete="username" disabled={!isDesktop} /></div>
                  </Field>
                ) : (
                  <Field label="Mobile number" error={error} hint={LOCAL ? `Local format like ${LOCAL.example} works, or start with + and your country code.` : 'Start with + and your country code, like +61 412 345 678.'}>
                    <div className="login-input"><Phone size={15} /><Input autoFocus type="tel" value={identifier} onChange={(e) => setIdentifier(e.target.value)} placeholder={LOCAL?.example ?? '+61 412 345 678'} autoComplete="tel" disabled={!isDesktop} /></div>
                  </Field>
                )}
              </div>
              <label className="check">
                <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
                Keep me signed in on this computer
              </label>
              <Button variant="primary" type="submit" icon={method === 'email' ? Mail : MessageSquareText} loading={busy === 'send'} disabled={!isDesktop || !identifier.trim()}>
                {method === 'email' ? 'Email me a code' : 'Text me a code'}
              </Button>
              <div className="login-alt">or</div>
              <div className="login-outside">
                <Button type="button" icon={KeyRound} loading={busy === 'amazon'} disabled={!isDesktop || (!!busy && busy !== 'amazon')} onClick={() => signInOutside('amazon')}>
                  Sign in with Amazon
                </Button>
                <p>For eero accounts linked to Amazon, including ones that ask for a code from an authenticator app. Amazon’s own page opens in a private window; Zero+ never sees your password or codes.</p>
                <button type="button" className="login-link" disabled={!isDesktop || !!busy} onClick={() => signInOutside('website')}>
                  {busy === 'website' ? 'Waiting for eero’s website…' : 'Or sign in on eero’s website'}
                </button>
                {outsideError && <Notice tone="bad">{outsideError}</Notice>}
              </div>
              <Button type="button" variant="ghost" icon={Sparkles} loading={busy === 'demo'} onClick={async () => { setBusy('demo'); await enterDemo(); }}>
                Explore with a demo network
              </Button>
              <p className="login-foot"><Lock size={12} />Zero+ talks straight to eero from this PC. Your sign-in is encrypted with Windows data protection and never leaves this computer.</p>
              <div className="login-notice compact"><Info size={14} /><p>{unofficial}</p></div>
            </form>
          ) : (
            <form onSubmit={(e) => { e.preventDefault(); verify(); }}>
              <button type="button" className="linklike row" style={{ marginBottom: 18, gap: 6 }} onClick={() => { setStep('id'); setError(null); }}>
                <ArrowLeft size={14} /> {sentTo.includes('@') ? 'Use a different email' : 'Use a different number'}
              </button>
              <span className="login-code-ico">{sentTo.includes('@') ? <Mail size={20} /> : <MessageSquareText size={20} />}</span>
              <h2>Enter your code</h2>
              <p className="sub">eero {sentTo.includes('@') ? 'emailed' : 'texted'} a 6‑digit code to <b style={{ color: 'var(--text)' }}>{maskTarget(sentTo)}</b>.</p>
              <div className="otp">
                {code.map((c, i) => (
                  <input key={i} ref={(el) => { refs.current[i] = el; }} value={c} inputMode="numeric" autoComplete={i === 0 ? 'one-time-code' : 'off'} maxLength={6} aria-label={`Digit ${i + 1}`}
                    onChange={(e) => setDigit(i, e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Backspace' && !code[i] && i > 0) refs.current[i - 1]?.focus();
                      if (e.key === 'ArrowLeft' && i > 0) refs.current[i - 1]?.focus();
                      if (e.key === 'ArrowRight' && i < 5) refs.current[i + 1]?.focus();
                    }} />
                ))}
              </div>
              {error && <div className="field-error" style={{ marginTop: 10 }}>{error}</div>}
              <div style={{ height: 20 }} />
              <Button variant="primary" type="submit" icon={KeyRound} loading={busy === 'verify'} disabled={code.join('').length < 6}>
                Verify and sign in
              </Button>
              <p className="login-foot">
                Didn’t get it?{' '}
                {cooldown > 0 ? <span>You can resend in {cooldown}s.</span> : (
                  <button type="button" className="linklike" onClick={resend} disabled={busy === 'resend'}>Resend code</button>
                )}
              </p>
              <details className="login-help">
                <summary>Code not arriving?</summary>
                <ul>
                  <li>Codes can take 1–2 minutes. Check your spam folder or blocked-texts list.</li>
                  <li>
                    Use the exact phone or email shown in the eero app under Settings → Account.{' '}
                    <button type="button" className="linklike" onClick={() => { setStep('id'); setMethod(sentTo.includes('@') ? 'phone' : 'email'); setIdentifier(''); setError(null); }}>
                      {sentTo.includes('@') ? 'Try your mobile number' : 'Try your email instead'}
                    </button>
                  </li>
                  <li>
                    <b>Signed up with “Login with Amazon”?</b> Texts don’t always arrive for these accounts. Email sign-in usually works.
                  </li>
                </ul>
              </details>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}

function MeshBackdrop() {
  const nodes = [[12, 22], [34, 14], [58, 26], [82, 16], [22, 48], [48, 52], [74, 46], [90, 62], [14, 78], [40, 84], [66, 76], [86, 90]];
  const links = [[0, 1], [1, 2], [2, 3], [0, 4], [1, 5], [2, 5], [2, 6], [3, 6], [6, 7], [4, 5], [5, 6], [4, 8], [5, 9], [8, 9], [9, 10], [6, 10], [10, 11], [7, 11]];
  return (
    <svg className="mesh-bg" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
      {links.map(([a, b], i) => (
        <line key={i} x1={nodes[a][0]} y1={nodes[a][1]} x2={nodes[b][0]} y2={nodes[b][1]} stroke="rgba(160,180,255,.10)" strokeWidth="0.15" />
      ))}
      {nodes.map(([x, y], i) => <circle key={i} cx={x} cy={y} r="0.55" fill="rgba(190,205,255,.35)" />)}
    </svg>
  );
}
