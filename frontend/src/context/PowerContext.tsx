import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';

/**
 * «وضع توفير الطاقة» for tablets charged from solar panels or a few hours of electricity.
 * On: the 2D city instead of 3D (the biggest drain), no decorative animations, a dimmer picture.
 * "auto" (default) switches it on when the battery is at 30% or less and not charging
 * (where the browser can read the battery; elsewhere it stays as the child or teacher set it).
 * A web page cannot change the screen's real brightness: the dim layer helps OLED screens,
 * the 2D city and still screens help every device.
 */
export type PowerPref = 'auto' | 'on' | 'off';
export interface BatteryInfo { level: number; charging: boolean }
interface Power { powerSave: boolean; pref: PowerPref; setPref: (p: PowerPref) => void; battery: BatteryInfo | null }

const KEY = 'palmind.power';
export const AUTO_BELOW = 0.3;
const Ctx = createContext<Power>({ powerSave: false, pref: 'auto', setPref: () => undefined, battery: null });

interface BatteryManagerLike extends EventTarget { level: number; charging: boolean }

function readPref(): PowerPref {
  try {
    const v = localStorage.getItem(KEY);
    if (v === 'on' || v === 'off' || v === 'auto') return v;
  } catch {
    /* private mode */
  }
  return 'auto';
}

export function decidePowerSave(pref: PowerPref, battery: BatteryInfo | null): boolean {
  if (pref === 'on') return true;
  if (pref === 'off') return false;
  return !!battery && !battery.charging && battery.level <= AUTO_BELOW;
}

export function PowerProvider({ children }: { children: ReactNode }) {
  const [pref, setPrefState] = useState<PowerPref>(readPref);
  const [battery, setBattery] = useState<BatteryInfo | null>(null);

  useEffect(() => {
    const nav = navigator as Navigator & { getBattery?: () => Promise<BatteryManagerLike> };
    if (!nav.getBattery) return;
    let bm: BatteryManagerLike | null = null;
    const update = () => bm && setBattery({ level: bm.level, charging: bm.charging });
    nav.getBattery().then((b) => {
      bm = b;
      update();
      b.addEventListener('levelchange', update);
      b.addEventListener('chargingchange', update);
    }).catch(() => undefined);
    return () => {
      bm?.removeEventListener('levelchange', update);
      bm?.removeEventListener('chargingchange', update);
    };
  }, []);

  const powerSave = decidePowerSave(pref, battery);
  useEffect(() => {
    document.documentElement.classList.toggle('power-save', powerSave);
  }, [powerSave]);

  const setPref = useCallback((p: PowerPref) => {
    setPrefState(p);
    try {
      localStorage.setItem(KEY, p);
    } catch {
      /* ignore */
    }
  }, []);

  return <Ctx.Provider value={{ powerSave, pref, setPref, battery }}>{children}</Ctx.Provider>;
}

export const usePower = () => useContext(Ctx);
