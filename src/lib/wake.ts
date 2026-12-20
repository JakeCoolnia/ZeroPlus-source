import { useState } from 'react';
import { useApp } from '../state';
import { bridge } from './api';
import { deviceName } from './format';

// Here rather than in the Devices page so the quick search (always loaded) can use it without
// loading the whole Devices page at startup.
/**
 * Wake-on-LAN for an offline device: Zero+ sends the "wake up" packet from this PC across the
 * home network. Works for wired devices that have Wake-on-LAN switched on.
 */
export function useWake() {
  const { toast, mode } = useApp();
  const [busy, setBusy] = useState(false);
  const wake = async (d: any) => {
    if (mode === 'demo' || !bridge?.app.wake) return toast('Wake-on-LAN works with a real network in the desktop app.', 'info');
    setBusy(true);
    try {
      const r = await bridge.app.wake(d.mac);
      if (!r.ok) throw new Error(r.error.message);
      toast(`Wake-up signal sent to ${deviceName(d)}. It can take up to a minute to come online.`, 'good');
    } catch (e: any) {
      toast(e?.message || 'Couldn’t send the wake-up signal.', 'bad');
    } finally {
      setBusy(false);
    }
  };
  return { wake, busy };
}
