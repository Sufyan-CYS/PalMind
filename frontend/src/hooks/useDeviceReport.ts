import { useEffect } from 'react';
import { usePower } from '../context/PowerContext';
import { apiSend } from '../services/api';

const EVERY_MS = 5 * 60 * 1000;

/** A short device name for the teacher's «أجهزة الصف» list (no identifiers, just the kind of device). */
export function deviceLabel(ua = navigator.userAgent): string {
  if (/iPad/i.test(ua)) return 'iPad';
  if (/iPhone/i.test(ua)) return 'iPhone';
  if (/Android/i.test(ua)) return /Mobile/i.test(ua) ? 'Android phone' : 'Android tablet';
  if (/Windows/i.test(ua)) return 'Windows';
  if (/Mac OS X/i.test(ua)) return 'Mac';
  if (/Linux/i.test(ua)) return 'Linux';
  return 'Device';
}

/** Student devices tell the teacher their battery and power-save state every five minutes (and on change). */
export function useDeviceReport(enabled: boolean) {
  const { powerSave, battery } = usePower();
  const level = battery ? Math.round(battery.level * 100) : null;
  const charging = battery ? battery.charging : null;
  useEffect(() => {
    if (!enabled) return;
    const send = () => {
      if (!navigator.onLine) return;
      void apiSend('/api/me/device', 'POST', { battery: level, charging, power_save: powerSave, device: deviceLabel() }).catch(() => undefined);
    };
    send();
    const id = window.setInterval(send, EVERY_MS);
    return () => window.clearInterval(id);
  }, [enabled, level, charging, powerSave]);
}
