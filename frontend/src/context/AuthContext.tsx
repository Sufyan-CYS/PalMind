import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { ApiError, flushOutbox, setCacheOwner } from '../services/api';
import { authApi } from '../services/endpoints';
import { cacheClear, cacheGet, cachePut } from '../services/offlineStore';
import type { SessionUser } from '../services/types';

interface AuthState {
  user: SessionUser | null;
  loading: boolean;
  offlineSession: boolean;
  studentLogin: (username: string, avatarId: number, symbols: string[]) => Promise<SessionUser>;
  adminLogin: (username: string, password: string) => Promise<SessionUser>;
  logout: () => Promise<void>;
  refresh: () => Promise<void>;
}

const Ctx = createContext<AuthState | null>(null);
const SESSION_KEY = 'session:last-user'; // display data only - the real credential is the httpOnly cookie

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [offlineSession, setOfflineSession] = useState(false);

  const accept = useCallback(async (u: SessionUser) => {
    setCacheOwner(`u${u.id}`);
    setUser(u);
    setOfflineSession(false);
    await cachePut(SESSION_KEY, u);
    void flushOutbox();
  }, []);

  const refresh = useCallback(async () => {
    try {
      const { data } = await authApi.me();
      await accept(data);
    } catch (err) {
      if (err instanceof ApiError && err.isOffline) {
        // Server unreachable: keep the student inside with cached data; writes are queued.
        const cached = await cacheGet<SessionUser>(SESSION_KEY);
        if (cached) {
          setCacheOwner(`u${cached.data.id}`);
          setUser(cached.data);
          setOfflineSession(true);
        }
      } else {
        setUser(null);
      }
    } finally {
      setLoading(false);
    }
  }, [accept]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const value = useMemo<AuthState>(
    () => ({
      user,
      loading,
      offlineSession,
      refresh,
      studentLogin: async (username, avatarId, symbols) => {
        const r = await authApi.studentLogin({ username, avatar_id: avatarId, symbols });
        await accept(r.user);
        return r.user;
      },
      adminLogin: async (username, password) => {
        const r = await authApi.adminLogin({ username, password });
        await accept(r.user);
        return r.user;
      },
      logout: async () => {
        try {
          await authApi.logout();
        } catch {
          /* already logged out / offline */
        }
        await cacheClear();
        setCacheOwner('anon');
        setUser(null);
      },
    }),
    [user, loading, offlineSession, refresh, accept],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth(): AuthState {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}

/** Like useAuth, but returns null outside an AuthProvider (for small widgets that only personalise). */
export function useOptionalAuth(): AuthState | null {
  return useContext(Ctx);
}
