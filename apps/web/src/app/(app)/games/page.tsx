'use client';

import { Bot, Clock, Globe2, Heart, Search, SearchX, Users } from 'lucide-react';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import type { GameType } from '@playverse/shared';
import { GameCover } from '@/components/brand';
import { JoinByCode } from '@/components/PlayModes';
import type { MatchRow } from '@/components/shared';
import { ButtonLink, EmptyState, IconButton, Segmented, cx } from '@/components/ui';
import { GAME_NAME, timeAgo, useApi } from '@/lib/useApi';
import { activityLine, useCatalog } from '@/lib/useCatalog';

export default function GamesPage() {
  const { games, favorites, toggleFavorite } = useCatalog();
  const recent = useApi<{ matches: MatchRow[] }>('/matches');
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<'all' | 'favorites'>('all');

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return games.filter((g) => (filter === 'all' || favorites.includes(g.id)) && (!q || `${g.name} ${g.tagline} ${g.description}`.toLowerCase().includes(q)));
  }, [games, favorites, filter, query]);

  // Most recent distinct games the player has finished.
  const recentGames = useMemo(() => {
    const seen = new Map<GameType, string | null>();
    for (const m of recent.data?.matches ?? []) if (!seen.has(m.gameType)) seen.set(m.gameType, m.finishedAt);
    return [...seen];
  }, [recent.data]);

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-4xl">Games</h1>
          <p className="mt-1.5 text-muted">Every game can be played online, with friends in a private room, or against the AI.</p>
        </div>
        <JoinByCode className="w-full sm:w-[300px]" />
      </div>

      {recentGames.length > 0 && (
        <section className="mt-8" aria-label="Recently played">
          <h2 className="text-lg">Jump back in</h2>
          <ul className="mt-3 flex flex-wrap gap-2">
            {recentGames.map(([id, at]) => (
              <li key={id}>
                <Link href={`/games/${id}`} className="flex items-center gap-3 rounded-xl border border-line bg-surface py-1.5 pr-4 pl-1.5 hover:border-primary/50">
                  <span className="block h-10 w-16 overflow-hidden rounded-lg"><GameCover game={id} className="block h-full w-full" /></span>
                  <span>
                    <span className="block text-sm leading-tight font-semibold">{GAME_NAME[id]}</span>
                    <span className="block text-xs leading-tight text-muted">Played {timeAgo(at)}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="mt-8 flex flex-wrap items-center gap-3">
        <div className="relative min-w-56 flex-1 sm:max-w-xs">
          <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted" />
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search games" aria-label="Search games" className="h-10 w-full rounded-xl border border-line bg-surface pr-3 pl-10 text-sm outline-none focus:border-primary" />
        </div>
        <Segmented value={filter} onChange={setFilter} options={[{ value: 'all', label: 'All games' }, { value: 'favorites', label: `Favorites${favorites.length ? ` · ${favorites.length}` : ''}` }]} />
      </div>

      {shown.length === 0 ? (
        <div className="mt-6">
          {filter === 'favorites' && !query ? (
            <EmptyState icon={<Heart className="size-5" />} title="No favorites yet" body="Tap the heart on a game to keep it here." />
          ) : (
            <EmptyState icon={<SearchX className="size-5" />} title={`No games match “${query.trim()}”`} body="Try a different word, or clear the search." />
          )}
        </div>
      ) : (
        <div className="mt-6 grid gap-6 lg:grid-cols-3">
          {shown.map((g) => {
            const fav = favorites.includes(g.id);
            const live = activityLine(g.activity);
            return (
              <article key={g.id} className="flex flex-col overflow-hidden rounded-2xl border border-line bg-surface">
                <div className="relative">
                  <Link href={`/games/${g.id}`} className="group block aspect-[16/10] overflow-hidden border-b border-line" aria-label={`${g.name} details`}>
                    <GameCover game={g.id} className="block h-full w-full transition-transform duration-500 group-hover:scale-[1.03]" />
                  </Link>
                  <IconButton label={fav ? `Remove ${g.name} from favorites` : `Add ${g.name} to favorites`} aria-pressed={fav} onClick={() => toggleFavorite(g.id)} className="absolute top-3 right-3 !bg-surface shadow-soft hover:!bg-raised">
                    <Heart className={cx('size-[18px]', fav && 'fill-accent text-accent')} />
                  </IconButton>
                </div>
                <div className="flex flex-1 flex-col p-5">
                  <h2 className="text-2xl">{g.name}</h2>
                  <p className="mt-2 flex-1 text-sm leading-relaxed text-muted">{g.description}</p>
                  <ul className="mt-4 flex flex-wrap gap-x-4 gap-y-1 text-xs font-medium text-muted">
                    <li className="inline-flex items-center gap-1.5"><Users className="size-3.5" /> {g.minPlayers}–{g.maxPlayers} players</li>
                    <li className="inline-flex items-center gap-1.5"><Clock className="size-3.5" /> {g.duration}</li>
                  </ul>
                  {live && <p className="mt-2 inline-flex items-center gap-2 text-xs font-semibold text-teal"><span className="size-1.5 rounded-full bg-teal" /> {live}</p>}
                  <div className="mt-5 grid grid-cols-3 gap-2 border-t border-line pt-4">
                    <ButtonLink href={`/games/${g.id}#mode-online`} size="sm" className="!px-0"><Globe2 className="size-3.5" /> Online</ButtonLink>
                    <ButtonLink href={`/games/${g.id}#mode-friends`} size="sm" variant="secondary" className="!px-0"><Users className="size-3.5" /> Friends</ButtonLink>
                    <ButtonLink href={`/games/${g.id}#mode-ai`} size="sm" variant="secondary" className="!px-0"><Bot className="size-3.5" /> vs AI</ButtonLink>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
