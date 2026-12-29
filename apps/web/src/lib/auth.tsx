'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { type Me, api, tokenStore } from './api';

interface AuthCtx {
  user: Me | null;
  /** True until the stored session has been checked. */
  loading: boolean;
  token: string | null;
  /** True right after an explicit sign-out, so guards send the user home instead of to the login form. */
  signedOut: boolean;
  login(identifier: string, password: string): Promise<void>;
  register(username: string, email: string, password: string): Promise<void>;
  guest(): Promise<void>;
  google(idToken: string): Promise<void>;
  logout(everywhere?: boolean): Promise<void>;
  refresh(): Promise<void>;
  setSession(token: string, user?: Me): void;
  setUser(user: Me): void;
}

const Ctx = createContext<AuthCtx>(null as unknown as AuthCtx);
export const useAuth = () => useContext(Ctx);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<Me | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [signedOut, setSignedOut] = useState(false);

  const refresh = useCallback(async () => {
    const t = tokenStore.get();
    if (!t) {
      setUser(null);
      setToken(null);
      return;
    }
    try {
      const { user } = await api<{ user: Me }>('/auth/me', { token: t });
      setUser(user);
      setToken(t);
    } catch (e: any) {
      if (e?.status === 401) {
        tokenStore.clear();
        setUser(null);
        setToken(null);
      }
    }
  }, []);

  useEffect(() => {
    refresh().finally(() => setLoading(false));
  }, [refresh]);

  const setSession = useCallback((t: string, u?: Me) => {
    tokenStore.set(t);
    setSignedOut(false);
    setToken(t);
    if (u) setUser(u);
  }, []);

  const value = useMemo<AuthCtx>(() => {
    const enter = async (path: string, body: unknown) => {
      const res = await api<{ token: string; user: Me }>(path, { body, token: null });
      setSession(res.token, res.user);
    };
    return {
      user, loading, token, signedOut, refresh, setSession, setUser,
      login: (identifier, password) => enter('/auth/login', { identifier, password }),
      register: (username, email, password) => enter('/auth/register', { username, email, password }),
      guest: () => enter('/auth/guest', {}),
      google: (idToken) => enter('/auth/google', { idToken }),
      async logout(everywhere = false) {
        try {
          await api(everywhere ? '/auth/logout-all' : '/auth/logout', { method: 'POST', body: {} });
        } catch {
          /* the local session is cleared regardless */
        }
        tokenStore.clear();
        setSignedOut(true);
        setUser(null);
        setToken(null);
      },
    };
  }, [user, loading, token, signedOut, refresh, setSession]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
