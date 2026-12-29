'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from './api';

/** Fetches an authenticated endpoint; `deps` trigger a silent refetch (no loading flash). */
export function useApi<T>(path: string | null, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [offline, setOffline] = useState(false);
  const [loading, setLoading] = useState(true);
  const latest = useRef(0);

  const load = useCallback(async () => {
    if (!path) return;
    const id = ++latest.current;
    try {
      const res = await api<T>(path);
      if (id !== latest.current) return;
      setData(res);
      setError(null);
      setOffline(false);
    } catch (e: any) {
      if (id === latest.current) {
        setError(e.message);
        setOffline(e.code === 'NETWORK');
      }
    } finally {
      if (id === latest.current) setLoading(false);
    }
  }, [path]);

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [load, ...deps]);

  return { data, error, offline, loading, reload: load };
}

export const GAME_NAME: Record<string, string> = { ludo: 'Ludo', 'word-battle': 'Word Battle', 'color-clash': 'Color Clash' };

export function timeAgo(iso: string | null): string {
  if (!iso) return '';
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}
