'use client';

import { Check, Lock, Pencil, Trophy, Users } from 'lucide-react';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { AVATARS, AVATAR_LABELS, GAME_CATALOG, type GameType } from '@playverse/shared';
import { usernameSchema } from '@playverse/validation';
import { AchievementIcon, MatchList, type MatchRow, StatTile, XpBar } from '@/components/shared';
import { Avatar, Badge, Button, ButtonLink, Card, EmptyState, ErrorNote, Field, LoadError, Modal, PageSkeleton, SectionTitle, cx, useToast } from '@/components/ui';
import { type Me, api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useRealtime } from '@/lib/realtime';
import { GAME_NAME, timeAgo, useApi } from '@/lib/useApi';

interface Profile {
  user: Me & { xpIntoLevel: number; xpForNext: number };
  stats: Array<{ gameType: GameType; gamesPlayed: number; wins: number; losses: number }>;
  achievements: Array<{ id: string; name: string; unlockedAt: string }>;
  allAchievements: Array<{ id: string; name: string; description: string; icon: string }>;
  favoriteGame: GameType | null;
  rating: number;
  winStreak: number;
  bestStreak: number;
  matches: MatchRow[];
}
interface Friend {
  id: string;
  username: string;
  avatar: string;
  level: number;
  online: boolean;
}

export default function ProfilePage() {
  const { setUser } = useAuth();
  const { socialTick } = useRealtime();
  const toast = useToast();
  const { data, error, offline, loading, reload } = useApi<Profile>('/profile');
  const friends = useApi<{ friends: Friend[] }>('/friends', [socialTick]);
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState('');
  const [avatar, setAvatar] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Matches and unlocked achievements merged into one timeline.
  const activity = useMemo(() => {
    if (!data) return [];
    return [
      ...data.matches.map((m) => ({ key: m.matchId, at: m.finishedAt, text: `${m.result === 'win' ? 'Won' : 'Played'} ${GAME_NAME[m.gameType]}`, sub: `+${m.xp} XP`, win: m.result === 'win' })),
      ...data.achievements.map((a) => ({ key: a.id, at: a.unlockedAt, text: `Unlocked “${a.name}”`, sub: 'Achievement', win: true })),
    ]
      .sort((a, b) => new Date(b.at ?? 0).getTime() - new Date(a.at ?? 0).getTime())
      .slice(0, 8);
  }, [data]);

  if (loading) return <PageSkeleton />;
  if (error || !data) return <LoadError message={error} offline={offline} onRetry={reload} />;
  const { user } = data;
  const winRate = user.totalGames ? Math.round((user.totalWins / user.totalGames) * 100) : 0;
  const unlocked = new Set(data.achievements.map((a) => a.id));

  const openEditor = () => {
    setName(user.username);
    setAvatar(user.avatar.replace('preset:', ''));
    setFormError(null);
    setEditing(true);
  };
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = usernameSchema.safeParse(name);
    if (!parsed.success) return setFormError(parsed.error.issues[0]!.message);
    setSaving(true);
    try {
      const res = await api<{ user: Me }>('/auth/profile', { method: 'PATCH', body: { ...(parsed.data !== user.username ? { username: parsed.data } : {}), avatar } });
      setUser(res.user);
      await reload();
      setEditing(false);
      toast('Profile updated', 'success');
    } catch (err: any) {
      setFormError(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-10">
      <Card className="flex flex-wrap items-center gap-6 p-6">
        <Avatar avatar={user.avatar} size={88} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="truncate text-4xl">{user.username}</h1>
            {user.isGuest && <Badge tone="amber">Guest</Badge>}
          </div>
          <p className="mt-1 text-sm text-muted">{user.email ?? 'No email on this account'} · Joined {new Date(user.createdAt).toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</p>
          <div className="mt-4 max-w-sm"><XpBar level={user.level} into={user.xpIntoLevel} total={user.xpForNext} /></div>
        </div>
        <div className="flex gap-2">
          <Button variant="secondary" onClick={openEditor}><Pencil className="size-4" /> Edit profile</Button>
          <ButtonLink href="/settings" variant="ghost">Settings</ButtonLink>
        </div>
      </Card>

      <section className="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-6">
        <StatTile label="Games played" value={user.totalGames} />
        <StatTile label="Wins" value={user.totalWins} />
        <StatTile label="Losses" value={user.totalLosses} />
        <StatTile label="Win rate" value={`${winRate}%`} />
        <StatTile label="Skill rating" value={data.rating} />
        <StatTile label="Best streak" value={data.bestStreak} sub={data.winStreak ? `${data.winStreak} right now` : undefined} />
      </section>

      <div className="grid gap-10 lg:grid-cols-[1.5fr_1fr]">
        <div className="space-y-10">
          <section>
            <SectionTitle action={data.favoriteGame ? <span className="text-[13px] text-muted">Favorite: <b className="font-semibold text-ink">{GAME_NAME[data.favoriteGame]}</b></span> : undefined}>By game</SectionTitle>
            <div className="grid gap-3 sm:grid-cols-3">
              {GAME_CATALOG.map((g) => {
                const s = data.stats.find((x) => x.gameType === g.id) ?? { gamesPlayed: 0, wins: 0, losses: 0 };
                const rate = s.gamesPlayed ? Math.round((s.wins / s.gamesPlayed) * 100) : 0;
                return (
                  <Card key={g.id} className="p-4">
                    <h3 className="text-lg">{g.name}</h3>
                    <p className="text-xs text-muted">{s.gamesPlayed} played</p>
                    <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-raised"><div className="h-full rounded-full bg-accent" style={{ width: `${rate}%` }} /></div>
                    <p className="mt-2 text-xs text-muted">{s.wins} W · {s.losses} L · {rate}%</p>
                  </Card>
                );
              })}
            </div>
          </section>

          <section>
            <SectionTitle>Achievements · {unlocked.size}/{data.allAchievements.length}</SectionTitle>
            <ul className="grid grid-cols-2 gap-3 md:grid-cols-3">
              {data.allAchievements.map((a) => {
                const has = unlocked.has(a.id);
                return (
                  <li key={a.id} className={cx('rounded-card border p-4', has ? 'border-accent/40 bg-accent/8' : 'border-line bg-surface')}>
                    <div className="flex items-center justify-between">
                      <AchievementIcon name={a.icon} className={cx('size-6', has ? 'text-accent' : 'text-muted/60')} />
                      {has ? <Check className="size-4 text-teal" aria-label="Unlocked" /> : <Lock className="size-3.5 text-muted/60" aria-label="Locked" />}
                    </div>
                    <p className={cx('mt-3 text-sm font-semibold', !has && 'text-muted')}>{a.name}</p>
                    <p className="mt-0.5 text-xs text-muted">{a.description}</p>
                  </li>
                );
              })}
            </ul>
          </section>

          <section>
            <SectionTitle>Match history</SectionTitle>
            <MatchList matches={data.matches} />
          </section>
        </div>

        <div className="space-y-10">
          <section>
            <SectionTitle>Recent activity</SectionTitle>
            {activity.length === 0 ? (
              <EmptyState icon={<Trophy className="size-5" />} title="No activity yet" body="Play a match and it will show up here." />
            ) : (
              <ol className="relative ml-2 space-y-4 border-l border-line pl-5">
                {activity.map((a) => (
                  <li key={a.key} className="relative">
                    <span className={cx('absolute top-1.5 -left-[25px] size-2.5 rounded-full border-2 border-bg', a.win ? 'bg-accent' : 'bg-line')} />
                    <p className="text-sm font-semibold">{a.text}</p>
                    <p className="text-xs text-muted">{a.sub} · {timeAgo(a.at)}</p>
                  </li>
                ))}
              </ol>
            )}
          </section>

          <section>
            <SectionTitle action={<Link href="/friends" className="text-[13px] font-semibold text-primary hover:underline">Manage</Link>}>Friends{friends.data ? ` · ${friends.data.friends.length}` : ''}</SectionTitle>
            {!friends.data || friends.data.friends.length === 0 ? (
              <EmptyState icon={<Users className="size-5" />} title="No friends yet" action={<ButtonLink href="/friends" size="sm" variant="secondary">Find players</ButtonLink>} />
            ) : (
              <ul className="divide-y divide-line overflow-hidden rounded-card border border-line bg-surface">
                {friends.data.friends.slice(0, 8).map((f) => (
                  <li key={f.id} className="flex items-center gap-3 px-3 py-2.5">
                    <Avatar avatar={f.avatar} size={32} online={f.online} />
                    <span className="flex-1 truncate text-sm font-semibold">{f.username}</span>
                    <span className="text-xs text-muted">Level {f.level}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>

      <Modal open={editing} onClose={() => setEditing(false)} title="Edit profile">
        <form onSubmit={save} className="space-y-5">
          <Field label="Username" value={name} onChange={(e) => setName(e.target.value)} maxLength={20} />
          <div>
            <p className="mb-2 text-[13px] font-semibold">Emblem</p>
            <div className="grid grid-cols-6 gap-2" role="radiogroup" aria-label="Avatar emblem">
              {AVATARS.map((a) => (
                <button key={a} type="button" role="radio" aria-checked={avatar === a} aria-label={AVATAR_LABELS[a]} title={AVATAR_LABELS[a]} onClick={() => setAvatar(a)} className={cx('grid aspect-square place-items-center rounded-xl border-2 transition-colors', avatar === a ? 'border-primary bg-primary/8' : 'border-transparent hover:bg-raised')}>
                  <Avatar avatar={`preset:${a}`} size={40} />
                </button>
              ))}
            </div>
          </div>
          {formError && <ErrorNote>{formError}</ErrorNote>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setEditing(false)}>Cancel</Button>
            <Button type="submit" loading={saving}>Save changes</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
