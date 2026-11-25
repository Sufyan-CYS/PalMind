import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { checkServer, flushOutbox, onOutboxChange, pendingCount } from '../services/api';

interface Connectivity {
  serverOnline: boolean;
  pending: number;
  syncNow: () => Promise<void>;
}

const Ctx = createContext<Connectivity>({ serverOnline: true, pending: 0, syncNow: async () => {} });

/** Watches whether the local PalMind server is reachable and replays the offline outbox. */
export function ConnectivityProvider({ children, intervalMs = 15000 }: { children: ReactNode; intervalMs?: number }) {
  const [serverOnline, setServerOnline] = useState(true);
  const [pending, setPending] = useState(0);

  const updatePending = useCallback(async () => setPending(await pendingCount()), []);

  const syncNow = useCallback(async () => {
    const ok = await checkServer();
    setServerOnline(ok);
    if (ok) await flushOutbox();
    await updatePending();
  }, [updatePending]);

  useEffect(() => {
    void syncNow();
    const id = window.setInterval(() => void syncNow(), intervalMs);
    const off = onOutboxChange(() => void updatePending());
    const onOnline = () => void syncNow();
    const onOffline = () => setServerOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.clearInterval(id);
      off();
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [syncNow, updatePending, intervalMs]);

  return <Ctx.Provider value={{ serverOnline, pending, syncNow }}>{children}</Ctx.Provider>;
}

export const useConnectivity = () => useContext(Ctx);
