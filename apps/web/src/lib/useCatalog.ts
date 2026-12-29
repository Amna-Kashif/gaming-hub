'use client';

import { useCallback, useEffect, useState } from 'react';
import { GAME_CATALOG, type GameCatalogEntry, type GameType } from '@playverse/shared';
import { api } from './api';
import { useRealtime } from './realtime';

export interface LiveGame extends GameCatalogEntry {
  /** Real numbers from the server; undefined until loaded (never estimated). */
  activity?: { playing: number; searching: number };
}

/** Game catalog with live activity, refreshed periodically, plus the player's favourite games. */
export function useCatalog() {
  const { queue, room } = useRealtime();
  const [games, setGames] = useState<LiveGame[]>(GAME_CATALOG);
  const [favorites, setFavorites] = useState<GameType[]>([]);

  const load = useCallback(() => {
    api<{ games: LiveGame[] }>('/games').then((d) => setGames(d.games)).catch(() => {});
  }, []);
  useEffect(() => {
    load();
    const id = setInterval(load, 20_000);
    return () => clearInterval(id);
  }, [load, queue?.waiting, room?.status]);
  useEffect(() => {
    api<{ settings: { favoriteGames: GameType[] } }>('/settings').then((d) => setFavorites(d.settings.favoriteGames)).catch(() => {});
  }, []);

  const toggleFavorite = useCallback((id: GameType) => {
    setFavorites((prev) => {
      const next = prev.includes(id) ? prev.filter((g) => g !== id) : [...prev, id];
      api('/settings', { method: 'PATCH', body: { favoriteGames: next } }).catch(() => setFavorites(prev));
      return next;
    });
  }, []);

  return { games, favorites, toggleFavorite };
}

export function activityLine(a?: { playing: number; searching: number }): string | null {
  if (!a || a.playing + a.searching === 0) return null;
  const parts = [];
  if (a.playing) parts.push(`${a.playing} playing now`);
  if (a.searching) parts.push(`${a.searching} looking for a match`);
  return parts.join(' · ');
}
