import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowLeft, Gauge, Info, KeyRound, Lock, Mail, MessageSquareText, Phone, Router, ShieldCheck, Sparkles, Wifi } from 'lucide-react';
import { appApi, auth, isDesktop } from '../lib/api';
import { redactText } from '../lib/redact';
import { useApp } from '../state';
import { Button, Field, Input, Notice, Segmented } from '../components/ui';
import { BrandMark } from '../components/BrandMark';

/** Country calling codes (with an example local mobile number) for the country picker. */
const COUNTRIES: { id: string; name: string; cc: string; example: string }[] = [
  { id: 'AU', name: 'Australia', cc: '61', example: '0412 345 678' },
  { id: 'NZ', name: 'New Zealand', cc: '64', example: '021 123 4567' },
  { id: 'US', name: 'United States', cc: '1', example: '(555) 123-4567' },
  { id: 'CA', name: 'Canada', cc: '1', example: '(555) 123-4567' },
  { id: 'GB', name: 'United Kingdom', cc: '44', example: '07700 900123' },
  { id: 'IE', name: 'Ireland', cc: '353', example: '085 123 4567' },
  { id: 'DE', name: 'Germany', cc: '49', example: '01512 3456789' },
  { id: 'FR', name: 'France', cc: '33', example: '06 12 34 56 78' },
  { id: 'NL', name: 'Netherlands', cc: '31', example: '06 12345678' },
  { id: 'BE', name: 'Belgium', cc: '32', example: '0470 12 34 56' },
  { id: 'ES', name: 'Spain', cc: '34', example: '612 34 56 78' },
  { id: 'IT', name: 'Italy', cc: '39', example: '312 345 6789' },
  { id: 'SE', name: 'Sweden', cc: '46', example: '070 123 45 67' },
  { id: 'NO', name: 'Norway', cc: '47', example: '412 34 567' },
  { id: 'DK', name: 'Denmark', cc: '45', example: '20 12 34 56' },
  { id: 'FI', name: 'Finland', cc: '358', example: '041 2345678' },
  { id: 'AT', name: 'Austria', cc: '43', example: '0664 123456' },
  { id: 'CH', name: 'Switzerland', cc: '41', example: '078 123 45 67' },
  { id: 'MX', name: 'Mexico', cc: '52', example: '55 1234 5678' },
  { id: 'JP', name: 'Japan', cc: '81', example: '090-1234-5678' },
  { id: 'SG', name: 'Singapore', cc: '65', example: '8123 4567' },
  { id: 'IN', name: 'India', cc: '91', example: '81234 56789' },
  { id: 'ZA', name: 'South Africa', cc: '27', example: '071 123 4567' },
];
const OTHER = { id: 'other', name: 'Other (type + and the country code)', cc: '', example: '+61 412 345 678' };
/**
 * This PC's country. The time zone is the better clue (many Australians run Windows in
 * English (US)), with the display language as a fallback.
 */
const REGION = (() => {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone ?? '';
    if (tz.startsWith('Australia/')) return 'AU';
    if (/^Pacific\/(Auckland|Chatham)$/.test(tz)) return 'NZ';
    if (/^Europe\/(London|Belfast)$/.test(tz)) return 'GB';
    if (tz === 'Europe/Dublin') return 'IE';
    return new Intl.Locale(navigator.language).maximize().region ?? '';
  } catch { return ''; }
})();
const DEFAULT_COUNTRY = COUNTRIES.find((c) => c.id === REGION)?.id ?? 'other';
const countryOf = (id: string) => COUNTRIES.find((c) => c.id === id) ?? OTHER;

/**
 * Turn a phone number into international format (+61412345678) using the chosen country:
 * "0412 345 678" in Australia, "(555) 123-4567" in the US. Numbers starting with + or 00 are
 * taken as already international, whatever country is picked.
 */
function normalizePhone(raw: string, countryId: string): string | null {
  const v = raw.trim();
  const d = v.replace(/\D/g, '');
  let out: string | null = null;
  if (v.startsWith('+')) out = `+${d}`;
  else if (d.startsWith('00')) out = `+${d.slice(2)}`;
  else {
    const c = countryOf(countryId);
    if (!c.cc) return null;
    if (c.cc === '1') out = d.length === 10 ? `+1${d}` : d.length === 11 && d.startsWith('1') ? `+${d}` : null;
    else if (d.startsWith('0')) out = `+${c.cc}${d.replace(/^0+/, '')}`;
    else if (d.startsWith(c.cc) && d.length >= c.cc.length + 8) out = `+${d}`;
    else out = `+${c.cc}${d}`;
  }
  // E.164: a country code then the number, 8 to 15 digits in all.
  return out && /^\+[1-9]\d{7,14}$/.test(out) ? out : null;
}

/** "+61412345678" → "+61 412 345 678", just so people can check the number that is sent. */
function prettyPhone(e164: string, countryId: string) {
  const cc = countryOf(countryId).cc;
  if (!cc || !e164.startsWith(`+${cc}`)) return e164;
  return `+${cc} ${e164.slice(cc.length + 1).replace(/(\d{3})(?=\d{3})/g, '$1 ')}`;
}

function maskTarget(v: string) {
  if (v.includes('@')) {
    const [u, d] = v.split('@');
    return `${u.slice(0, 2)}•••@${d}`;
  }
  return `•••• ${v.slice(-4)}`;
}

export default function Login() {
  const { enterDemo, onSignedIn, confirm } = useApp();
  const [step, setStep] = useState<'id' | 'code'>('id');
  const [method, setMethod] = useState<'email' | 'phone'>('email');
  const [identifier, setIdentifier] = useState('');
  const [country, setCountry] = useState(DEFAULT_COUNTRY);
  const [sentTo, setSentTo] = useState('');
  const [code, setCode] = useState('');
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
  /** eero's own error code for the last sign-in problem, shown small so people can report it. */
  const [reference, setReference] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const codeRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  const showError = (err: any) => {
    setError(err?.message || 'That didn’t work. Try again.');
    setReference(err?.reference ?? (err?.code && err.code !== 'client' ? `${err.code}${err.status ? ` · HTTP ${err.status}` : ''}` : null));
  };
  const clearError = () => { setError(null); setReference(null); };

  const phonePreview = method === 'phone' && identifier.trim() ? normalizePhone(identifier, country) : null;

  const send = async (e?: FormEvent) => {
    e?.preventDefault();
    clearError();
    let value: string;
    if (method === 'email') {
      value = identifier.trim().toLowerCase();
      if (!/^\S+@\S+\.\S+$/.test(value)) return setError('Enter a valid email address.');
    } else {
      const p = normalizePhone(identifier, country);
      if (!p) return setError(country === 'other' ? 'Enter your mobile number starting with + and your country code, like +61 412 345 678.' : `Enter your full mobile number, like ${countryOf(country).example}.`);
      value = p;
    }
    setBusy('send');
    try {
      await auth.login(value);
      setSentTo(value);
      setStep('code');
      setCode('');
      setCooldown(30);
      setTimeout(() => codeRef.current?.focus(), 50);
    } catch (err: any) {
      showError(err);
    } finally {
      setBusy(null);
    }
  };

  const verify = async (digits = code) => {
    if (digits.length < 4) return;
    clearError();
    setBusy('verify');
    try {
      await auth.verify(digits, remember);
      await onSignedIn();
    } catch (err: any) {
      showError(err);
      setTimeout(() => { codeRef.current?.focus(); codeRef.current?.select(); }, 50);
    } finally {
      setBusy(null);
    }
  };

  const resend = async () => {
    clearError();
    setBusy('resend');
    try {
      await auth.resend();
      setCooldown(30);
    } catch (err: any) {
      showError(err);
    } finally {
      setBusy(null);
    }
  };

  /** One box for the code: eero's codes are usually 6 digits, but any 4–10 digit code is accepted. */
  const onCode = (v: string, pasted = false) => {
    const d = v.replace(/\D/g, '').slice(0, 10);
    setCode(d);
    if (pasted && d.length >= 4) verify(d);
  };

  /** What happened during sign-in, for a bug report. No codes, tokens or full addresses. */
  const signInDetails = async () => {
    const [info, log] = await Promise.all([appApi.info().catch(() => null), appApi.apiLog().catch(() => [])]);
    const steps = (log as any[]).filter((l) => /\/login/.test(l.path)).slice(0, 8).reverse()
      .map((l) => `${l.time?.slice(11, 19) ?? ''} ${l.method} ${l.path} → ${l.status || 'no answer'}${l.error ? ` (${l.error})` : ''} ${l.ms ?? ''}ms`);
    return redactText([
      `Zero+ ${info?.version ?? '?'} · Windows ${info?.osRelease ?? '?'} · ${info?.locale ?? navigator.language}`,
      `Method: ${sentTo ? (sentTo.includes('@') ? 'email' : 'mobile') : method}${method === 'phone' ? ` · country ${country}` : ''}${sentTo ? ` · to ${maskTarget(sentTo)}` : ''}`,
      `Problem: ${error ?? '—'}${reference ? ` [${reference}]` : ''}`,
      'Sign-in requests:',
      ...(steps.length ? steps : ['(none recorded)']),
    ].join('\n'));
  };

  /** Opens a GitHub bug report for a sign-in problem, after a reminder that it's public. */
  const reportSignIn = async () => {
    const ok = await confirm({
      title: 'Bug reports on GitHub are public',
      body: <>Anyone can read what you post there. <b>Don’t type your email address, phone number or sign-in codes into the report.</b> Your sign-in details are copied for you without them; paste them into the “What happened?” box.</>,
      confirmLabel: 'Open GitHub',
    });
    if (!ok) return;
    const [info, details] = await Promise.all([appApi.info().catch(() => null), signInDetails()]);
    await appApi.copy(details).catch(() => {});
    const build = Number(String(info?.osRelease ?? '').split('.')[2]) || 0;
    const q = new URLSearchParams({ template: 'bug_report.yml', title: 'Sign-in problem', version: info?.version ?? '', windows: build >= 22000 ? 'Windows 11' : build ? 'Windows 10' : 'Other' });
    await appApi.openExternal(`https://github.com/JakeCoolnia/ZeroPlus/issues/new?${q}`).catch(() => {});
  };

  const errorBlock = error && (
    <div className="login-error" role="alert">
      <div className="field-error">{error}</div>
      <div className="login-error-meta">
        {reference && <span>Reference: <code>{reference}</code></span>}
        <button type="button" className="linklike" onClick={async () => { await appApi.copy(await signInDetails()).catch(() => {}); setCopied(true); setTimeout(() => setCopied(false), 1800); }}>
          {copied ? 'Copied' : 'Copy sign-in details'}
        </button>
        <button type="button" className="linklike" onClick={reportSignIn}>Report this problem</button>
      </div>
    </div>
  );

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
              <Segmented<'email' | 'phone'> value={method} onChange={(m) => { setMethod(m); setIdentifier(''); clearError(); }}
                options={[{ value: 'email', label: 'Email' }, { value: 'phone', label: 'Mobile number' }]} />
              <div className="mt-16">
                {method === 'email' ? (
                  <Field label="Email address">
                    <div className="login-input"><Mail size={15} /><Input autoFocus type="email" value={identifier} onChange={(e) => setIdentifier(e.target.value)} placeholder="you@example.com" autoComplete="username" disabled={!isDesktop} /></div>
                  </Field>
                ) : (
                  <Field label="Mobile number" hint={phonePreview ? `eero will text ${prettyPhone(phonePreview, country)}` : country === 'other' ? 'Start with + and your country code, like +61 412 345 678.' : `Local format like ${countryOf(country).example} works, or start with + and a country code.`}>
                    <div className="login-phone">
                      <select className="input login-country" value={country} onChange={(e) => setCountry(e.target.value)} aria-label="Country" disabled={!isDesktop}>
                        {COUNTRIES.map((c) => <option key={c.id} value={c.id}>{c.name} (+{c.cc})</option>)}
                        <option value={OTHER.id}>{OTHER.name}</option>
                      </select>
                      <div className="login-input"><Phone size={15} /><Input autoFocus type="tel" value={identifier} onChange={(e) => setIdentifier(e.target.value)} placeholder={countryOf(country).example} autoComplete="tel" disabled={!isDesktop} /></div>
                    </div>
                  </Field>
                )}
                {errorBlock}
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
              <button type="button" className="linklike row" style={{ marginBottom: 18, gap: 6 }} onClick={() => { setStep('id'); clearError(); }}>
                <ArrowLeft size={14} /> {sentTo.includes('@') ? 'Use a different email' : 'Use a different number'}
              </button>
              <span className="login-code-ico">{sentTo.includes('@') ? <Mail size={20} /> : <MessageSquareText size={20} />}</span>
              <h2>Enter your code</h2>
              <p className="sub">eero {sentTo.includes('@') ? 'emailed' : 'texted'} a code to <b style={{ color: 'var(--text)' }}>{sentTo.includes('@') ? maskTarget(sentTo) : prettyPhone(sentTo, country)}</b>.</p>
              <input ref={codeRef} className="login-code" value={code} inputMode="numeric" autoComplete="one-time-code" maxLength={14} aria-label="Verification code" placeholder="••••••"
                onChange={(e) => onCode(e.target.value)} onPaste={(e) => { e.preventDefault(); onCode(e.clipboardData.getData('text'), true); }} />
              {errorBlock}
              <div style={{ height: 20 }} />
              <Button variant="primary" type="submit" icon={KeyRound} loading={busy === 'verify'} disabled={code.length < 4}>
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
                    <button type="button" className="linklike" onClick={() => { setStep('id'); setMethod(sentTo.includes('@') ? 'phone' : 'email'); setIdentifier(''); clearError(); }}>
                      {sentTo.includes('@') ? 'Try your mobile number' : 'Try your email instead'}
                    </button>
                  </li>
                  <li>
                    <b>Set up eero with Amazon?</b> Go back and use <b>Sign in with Amazon</b>; codes don’t always arrive for these accounts.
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
