'use client';

import { ArrowRight, Flame, Swords, Trophy, Users } from 'lucide-react';
import Link from 'next/link';
import { GAME_CATALOG, type GameType } from '@playverse/shared';
import { GameCover } from '@/components/brand';
import { AchievementIcon, DailyChallenges, type DailyData, MatchList, type MatchRow, StatTile, XpBar } from '@/components/shared';
import { Avatar, ButtonLink, Card, EmptyState, LoadError, PageSkeleton, SectionTitle } from '@/components/ui';
import { useRealtime } from '@/lib/realtime';
import { GAME_NAME, useApi } from '@/lib/useApi';

interface Dashboard {
  user: { username: string; avatar: string; level: number; xpIntoLevel: number; xpForNext: number; totalGames: number; totalWins: number; totalLosses: number; isGuest: boolean };
  stats: Array<{ gameType: GameType; gamesPlayed: number; wins: number; losses: number }>;
  favoriteGame: GameType | null;
  rating: number;
  winStreak: number;
  daily: DailyData;
  recentAchievements: Array<{ id: string; name: string; description: string; icon: string }>;
  recentMatches: MatchRow[];
  onlineFriends: Array<{ id: string; username: string; avatar: string; level: number }>;
  friendCount: number;
  activeRoom: { code: string; gameType: GameType; status: string } | null;
  recommended: GameType[];
  leaderboard: Array<{ rank: number; id: string; username: string; avatar: string; wins: number; games: number }>;
  onlinePlayers: number;
}
const more = 'inline-flex items-center gap-1 text-[13px] font-semibold text-primary hover:underline';

export default function DashboardPage() {
  const { socialTick, room, finished } = useRealtime();
  const { data, error, offline, loading, reload } = useApi<Dashboard>('/dashboard', [socialTick, room?.status, finished?.code]);
  if (loading) return <PageSkeleton />;
  if (error || !data) return <LoadError message={error} offline={offline} onRetry={reload} />;
  const { user } = data;
  const winRate = user.totalGames ? Math.round((user.totalWins / user.totalGames) * 100) : 0;
  const games = data.recommended.map((id) => GAME_CATALOG.find((g) => g.id === id)!);
  const done = data.daily.challenges.filter((c) => c.completed).length;

  return (
    <div className="space-y-10">
      <section className="grid gap-4 lg:grid-cols-[1.3fr_1fr]">
        <Card className="flex flex-col justify-between gap-6 p-6">
          <div className="flex items-center gap-4">
            <Avatar avatar={user.avatar} size={60} />
            <div className="min-w-0">
              <p className="text-sm text-muted">Welcome back</p>
              <h1 className="truncate text-3xl sm:text-4xl">{user.username}</h1>
            </div>
          </div>
          <XpBar level={user.level} into={user.xpIntoLevel} total={user.xpForNext} />
          {user.isGuest && (
            <p className="rounded-xl border border-amber/35 bg-amber/10 px-3 py-2 text-[13px] text-amber">
              You are playing as a guest. <Link href="/settings" className="font-bold underline">Create an account</Link> to keep your progress on other devices.
            </p>
          )}
        </Card>
        <div className="grid grid-cols-2 gap-4">
          <StatTile label="Games played" value={user.totalGames} sub={`${user.totalWins} wins · ${user.totalLosses} losses`} />
          <StatTile label="Win rate" value={`${winRate}%`} sub={data.winStreak >= 2 ? `${data.winStreak} wins in a row` : undefined} />
          <StatTile label="Skill rating" value={data.rating} sub="Changes in ranked matches" />
          <StatTile label="Online now" value={data.onlinePlayers} sub={`${data.onlineFriends.length} of ${data.friendCount} friends`} />
        </div>
      </section>

      {data.activeRoom && (
        <Card className="flex flex-wrap items-center justify-between gap-3 border-teal/40 bg-teal/10">
          <p className="flex items-center gap-2 text-sm font-semibold">
            <Swords className="size-4 text-teal" />
            {data.activeRoom.status === 'playing' ? `Your ${GAME_NAME[data.activeRoom.gameType]} match is still running.` : `You are waiting in a ${GAME_NAME[data.activeRoom.gameType]} room.`}
          </p>
          <ButtonLink href={`/room/${data.activeRoom.code}`} size="sm">Return to room</ButtonLink>
        </Card>
      )}

      <section aria-labelledby="daily-title">
        <div className="mb-3 flex items-baseline justify-between gap-3">
          <h2 id="daily-title" className="text-lg">Daily challenges</h2>
          <span className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-muted"><Flame className="size-4 text-accent" /> {done} of {data.daily.challenges.length} done today</span>
        </div>
        <DailyChallenges data={data.daily} />
      </section>

      <section>
        <SectionTitle action={<Link href="/games" className={more}>All games <ArrowRight className="size-3.5" /></Link>}>Pick up a game</SectionTitle>
        <div className="grid gap-4 md:grid-cols-3">
          {games.map((g) => {
            const played = data.stats.find((s) => s.gameType === g.id)?.gamesPlayed ?? 0;
            return (
              <Link key={g.id} href={`/games/${g.id}`} className="group flex items-center gap-4 rounded-2xl border border-line bg-surface p-3 hover:shadow-card">
                <span className="block h-20 w-28 shrink-0 overflow-hidden rounded-xl border border-line"><GameCover game={g.id} className="block h-full w-full" /></span>
                <span className="min-w-0">
                  <span className="block font-display text-xl leading-tight font-semibold">{g.name}</span>
                  <span className="mt-0.5 block text-xs text-muted">{played ? `${played} played` : 'New for you'} · {g.duration}</span>
                  <span className="mt-2 inline-flex items-center gap-1 text-[13px] font-semibold text-primary">Play <ArrowRight className="size-3.5 transition-transform group-hover:translate-x-0.5" /></span>
                </span>
              </Link>
            );
          })}
        </div>
      </section>

      <div className="grid gap-10 lg:grid-cols-[1.4fr_1fr]">
        <section>
          <SectionTitle action={<Link href="/profile" className={more}>Full history</Link>}>Recently played</SectionTitle>
          <MatchList matches={data.recentMatches} />
        </section>

        <div className="space-y-10">
          <section>
            <SectionTitle action={<Link href="/friends" className={more}>Manage</Link>}>Friends online</SectionTitle>
            {data.onlineFriends.length === 0 ? (
              <EmptyState icon={<Users className="size-5" />} title={data.friendCount ? 'No friends online right now' : 'Add your first friend'} body={data.friendCount ? undefined : 'Search for players by username and invite them to a room.'} action={data.friendCount ? undefined : <ButtonLink href="/friends" size="sm">Find players</ButtonLink>} />
            ) : (
              <ul className="divide-y divide-line overflow-hidden rounded-card border border-line bg-surface">
                {data.onlineFriends.map((f) => (
                  <li key={f.id} className="flex items-center gap-3 px-3 py-2.5">
                    <Avatar avatar={f.avatar} size={34} online />
                    <span className="flex-1 truncate text-sm font-semibold">{f.username}</span>
                    <span className="text-xs text-muted">Level {f.level}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section>
            <SectionTitle>Recent achievements</SectionTitle>
            {data.recentAchievements.length === 0 ? (
              <EmptyState icon={<Trophy className="size-5" />} title="Nothing unlocked yet" body="Finish a match to earn your first badge." />
            ) : (
              <ul className="grid grid-cols-2 gap-2">
                {data.recentAchievements.map((a) => (
                  <li key={a.id} className="rounded-card border border-line bg-surface p-3" title={a.description}>
                    <AchievementIcon name={a.icon} className="size-5 text-accent" />
                    <p className="mt-2 text-sm font-semibold">{a.name}</p>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section>
            <SectionTitle action={<Link href="/leaderboards" className={more}>Leaderboards</Link>}>Top players</SectionTitle>
            {data.leaderboard.length === 0 ? (
              <EmptyState icon={<Trophy className="size-5" />} title="The board is empty" body="Be the first to finish a match." />
            ) : (
              <ol className="divide-y divide-line overflow-hidden rounded-card border border-line bg-surface">
                {data.leaderboard.map((e) => (
                  <li key={e.id} className="flex items-center gap-3 px-3 py-2">
                    <span className="w-5 text-center font-display font-semibold text-muted">{e.rank}</span>
                    <Avatar avatar={e.avatar} size={30} />
                    <span className="flex-1 truncate text-sm font-semibold">{e.username}</span>
                    <span className="text-xs text-muted">{e.wins} wins</span>
                  </li>
                ))}
              </ol>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
