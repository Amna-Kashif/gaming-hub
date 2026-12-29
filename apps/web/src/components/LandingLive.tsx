'use client';

import { Trophy } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { DailyChallenges, type DailyData } from './shared';
import { Avatar, Skeleton } from './ui';

/** Today's real challenges from the server. Renders nothing if the server cannot be reached. */
export function DailyPreview() {
  const [data, setData] = useState<DailyData | null | 'error'>(null);
  useEffect(() => {
    api<DailyData>('/challenges/today', { token: null }).then(setData).catch(() => setData('error'));
  }, []);
  if (data === 'error') return <p className="text-sm text-muted">Today’s challenges will appear here once you are connected.</p>;
  if (!data) return <div className="grid gap-3 md:grid-cols-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-28" />)}</div>;
  return <DailyChallenges data={data} preview />;
}

interface Entry {
  rank: number;
  id: string;
  username: string;
  avatar: string;
  level: number;
  wins: number;
  games: number;
}

/** Live top five. Shows an honest empty state instead of invented players. */
export function LeaderboardPreview() {
  const [rows, setRows] = useState<Entry[] | null | 'error'>(null);
  useEffect(() => {
    api<{ entries: Entry[] }>('/leaderboard?mode=casual&period=all', { token: null }).then((d) => setRows(d.entries.slice(0, 5))).catch(() => setRows('error'));
  }, []);
  if (!rows) return <div className="space-y-2">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-12" />)}</div>;
  if (rows === 'error' || rows.length === 0)
    return (
      <div className="rounded-card border border-dashed border-line px-6 py-10 text-center">
        <Trophy className="mx-auto size-6 text-muted" />
        <p className="mt-3 font-semibold">The board is wide open</p>
        <p className="mt-1 text-sm text-muted">Nobody has claimed a spot yet — the first finished match takes first place.</p>
      </div>
    );
  return (
    <ol className="divide-y divide-line overflow-hidden rounded-card border border-line bg-surface">
      {rows.map((e) => (
        <li key={e.id} className="flex items-center gap-3 px-4 py-2.5">
          <span className="w-5 text-center font-display text-lg font-semibold text-muted">{e.rank}</span>
          <Avatar avatar={e.avatar} size={34} />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-semibold">{e.username}</span>
            <span className="block text-xs text-muted">Level {e.level}</span>
          </span>
          <span className="text-sm font-semibold tabular-nums">{e.wins} <span className="font-normal text-muted">wins</span></span>
        </li>
      ))}
    </ol>
  );
}
