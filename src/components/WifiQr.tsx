import { useEffect, useState } from 'react';
import { Download, QrCode } from 'lucide-react';
import { Button, CopyButton, Modal } from './ui';

/** The standard Wi‑Fi QR payload phones understand (special characters escaped). */
export function wifiPayload(ssid: string, password: string | null | undefined, security: 'WPA' | 'nopass' = 'WPA') {
  const esc = (s: string) => s.replace(/([\\;,:"])/g, '\\$1');
  return password && security !== 'nopass'
    ? `WIFI:T:${security};S:${esc(ssid)};P:${esc(password)};H:false;;`
    : `WIFI:T:nopass;S:${esc(ssid)};;`;
}

/** A button that opens a scannable QR code for joining a Wi‑Fi network. */
export function WifiQrButton({ ssid, password, label = 'QR code', size = 'md' }: { ssid: string; password?: string | null; label?: string; size?: 'sm' | 'md' }) {
  const [open, setOpen] = useState(false);
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    if (!open || !ssid) return;
    // Dark modules on white: phones scan this most reliably, whatever the app theme.
    // The QR library is loaded only when a code is first opened.
    import('qrcode').then(({ default: QRCode }) => QRCode.toDataURL(wifiPayload(ssid, password), { margin: 2, width: 280, errorCorrectionLevel: 'M', color: { dark: '#0b0d14', light: '#ffffff' } }))
      .then(setSrc).catch(() => setSrc(null));
  }, [open, ssid, password]);
  const save = () => {
    if (!src) return;
    const a = document.createElement('a');
    a.href = src;
    a.download = `${ssid.replace(/[^\w-]+/g, '_')}-wifi-qr.png`;
    a.click();
  };
  return (
    <>
      <Button size={size} icon={QrCode} disabled={!ssid} onClick={() => setOpen(true)}>{label}</Button>
      <Modal open={open} title={`Join “${ssid}”`} onClose={() => setOpen(false)} width={400}
        footer={<>
          <Button variant="ghost" icon={Download} disabled={!src} onClick={save}>Save image</Button>
          <Button variant="primary" onClick={() => setOpen(false)}>Done</Button>
        </>}>
        <div className="qr-wrap">
          {src ? <img src={src} alt={`QR code to join ${ssid}`} width={240} height={240} /> : <div className="skeleton" style={{ width: 240, height: 240, borderRadius: 12 }} />}
        </div>
        <p className="muted" style={{ textAlign: 'center', fontSize: 13, margin: '12px 0 4px' }}>Point a phone camera at the code to join. Works on iPhone and Android.</p>
        <div className="row" style={{ justifyContent: 'center', gap: 6 }}>
          <span className="mono" style={{ fontSize: 12.5 }}>{password ? '•'.repeat(Math.min(12, password.length)) : 'No password'}</span>
          {password && <CopyButton text={password} label="Copy password" />}
        </div>
      </Modal>
    </>
  );
}
