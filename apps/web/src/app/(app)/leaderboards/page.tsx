'use client';

import { Trophy } from 'lucide-react';
import { useState } from 'react';
import { GAME_CATALOG, type GameType } from '@playverse/shared';
import { Avatar, ButtonLink, EmptyState, LoadError, PageSkeleton, Segmented, cx } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { useApi } from '@/lib/useApi';

interface Entry {
  rank: number;
  id: string;
  username: string;
  avatar: string;
  level: number;
  points: number;
  wins: number;
  games: number;
  winRate: number;
}
const MEDAL = ['#C9932F', '#8C9189', '#B66D43'];

export default function LeaderboardsPage() {
  const { user } = useAuth();
  const [period, setPeriod] = useState<'all' | 'weekly' | 'monthly'>('all');
  const [game, setGame] = useState<GameType | 'any'>('any');
  const [mode, setMode] = useState<'ranked' | 'casual'>('ranked');
  const { data, error, offline, loading, reload } = useApi<{ entries: Entry[] }>(`/leaderboard?period=${period}&mode=${mode}${game === 'any' ? '' : `&game=${game}`}`);

  return (
    <div>
      <h1 className="text-4xl">Leaderboards</h1>
      <p className="mt-1 max-w-2xl text-muted">
        {mode === 'ranked'
          ? 'Ranked points come only from public matchmaking games between real players, recorded by the server.'
          : 'Every finished match counts here, including games against AI. Ordered by wins.'}
      </p>

      <div className="mt-6 flex flex-wrap items-center gap-3">
        <Segmented value={period} onChange={setPeriod} options={[{ value: 'all', label: 'Global' }, { value: 'weekly', label: 'Weekly' }, { value: 'monthly', label: 'Monthly' }]} />
        <Segmented value={mode} onChange={setMode} options={[{ value: 'ranked', label: 'Ranked' }, { value: 'casual', label: 'All matches' }]} />
        <label className="ml-auto flex items-center gap-2 text-sm font-semibold text-muted">
          Game
          <select value={game} onChange={(e) => setGame(e.target.value as GameType | 'any')} className="h-9 rounded-xl border border-line bg-surface px-3 text-sm text-ink outline-none focus:border-primary">
            <option value="any">All games</option>
            {GAME_CATALOG.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
          </select>
        </label>
      </div>

      <div className="mt-6">
        {loading ? (
          <PageSkeleton variant="list" />
        ) : error || !data ? (
          <LoadError message={error} offline={offline} onRetry={reload} />
        ) : data.entries.length === 0 ? (
          <EmptyState
            icon={<Trophy className="size-5" />}
            title="No results for this board yet"
            body={mode === 'ranked' ? 'Win a public matchmaking game to claim the first spot.' : 'Finish a match to appear here.'}
            action={<ButtonLink href="/games" size="sm">Play a match</ButtonLink>}
          />
        ) : (
          <div className="overflow-x-auto rounded-card border border-line bg-surface">
            <table className="w-full min-w-[520px] text-sm">
              <thead>
                <tr className="border-b border-line text-left text-xs text-muted">
                  <th className="w-14 px-4 py-3 font-semibold">Rank</th>
                  <th className="px-2 py-3 font-semibold">Player</th>
                  <th className="px-3 py-3 text-right font-semibold">{mode === 'ranked' ? 'Points' : 'Wins'}</th>
                  <th className="px-3 py-3 text-right font-semibold">{mode === 'ranked' ? 'Wins' : 'Games'}</th>
                  <th className="px-4 py-3 text-right font-semibold">Win rate</th>
                </tr>
              </thead>
              <tbody>
                {data.entries.map((e) => (
                  <tr key={e.id} className={cx('border-b border-line last:border-0', e.id === user?.id && 'bg-accent/8')}>
                    <td className="px-4 py-2.5">
                      <span className="inline-grid size-7 place-items-center rounded-full font-display text-sm font-semibold" style={e.rank <= 3 ? { background: `${MEDAL[e.rank - 1]}26`, color: MEDAL[e.rank - 1] } : undefined}>{e.rank}</span>
                    </td>
                    <td className="px-2 py-2.5">
                      <span className="flex items-center gap-3">
                        <Avatar avatar={e.avatar} size={32} />
                        <span className="min-w-0">
                          <span className="block truncate font-semibold">{e.username}{e.id === user?.id && <span className="ml-1.5 text-xs font-normal text-primary">you</span>}</span>
                          <span className="block text-xs text-muted">Level {e.level}</span>
                        </span>
                      </span>
                    </td>
                    <td className="px-3 py-2.5 text-right font-display font-bold tabular-nums">{mode === 'ranked' ? e.points : e.wins}</td>
                    <td className="px-3 py-2.5 text-right text-muted tabular-nums">{mode === 'ranked' ? e.wins : e.games}</td>
                    <td className="px-4 py-2.5 text-right text-muted tabular-nums">{e.winRate}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
