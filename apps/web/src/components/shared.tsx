'use client';

import { Award, Bot, CalendarCheck, Check, Coffee, Dice5, Flame, Footprints, History, Layers, Medal, Sparkles, SpellCheck, Star, Swords, Trophy } from 'lucide-react';
import { GAME_ACCENT } from './brand';
import { Badge, EmptyState, cx } from './ui';
import { GAME_NAME, timeAgo } from '@/lib/useApi';
import type { GameType } from '@playverse/shared';

export interface MatchRow {
  matchId: string;
  gameType: GameType;
  ranked: boolean;
  finishedAt: string | null;
  result: 'win' | 'loss';
  placement: number;
  score: number;
  points: number;
  xp: number;
  players: Array<{ name: string; isAI: boolean; placement: number; you: boolean }>;
}

export function MatchList({ matches, empty }: { matches: MatchRow[]; empty?: React.ReactNode }) {
  if (matches.length === 0) return <>{empty ?? <EmptyState icon={<History className="size-5" />} title="No matches yet" body="Finished games will show up here with the result and who you played." />}</>;
  return (
    <ul className="divide-y divide-line overflow-hidden rounded-card border border-line bg-surface">
      {matches.map((m) => (
        <li key={m.matchId} className="flex items-center gap-3 px-4 py-3">
          <span className="h-9 w-1.5 shrink-0 rounded-full" style={{ background: GAME_ACCENT[m.gameType] }} />
          <div className="min-w-0 flex-1">
            <p className="flex items-center gap-2 text-sm font-semibold">
              {GAME_NAME[m.gameType]}
              {m.ranked && <Badge tone="primary">Ranked</Badge>}
            </p>
            <p className="truncate text-xs text-muted">
              vs {m.players.filter((p) => !p.you).map((p) => p.name).join(', ')} · {timeAgo(m.finishedAt)}
            </p>
          </div>
          <div className="text-right">
            <p className={cx('text-sm font-bold', m.result === 'win' ? 'text-teal' : 'text-muted')}>{m.result === 'win' ? 'Victory' : `${ordinal(m.placement)} place`}</p>
            <p className="text-xs text-muted">+{m.xp} XP{m.points ? ` · +${m.points} pts` : ''}</p>
          </div>
        </li>
      ))}
    </ul>
  );
}

export function ordinal(n: number): string {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]!);
}

const ACHIEVEMENT_ICONS: Record<string, typeof Bot> = {
  footprints: Footprints, trophy: Trophy, flame: Flame, 'calendar-check': CalendarCheck, 'dice-5': Dice5, 'spell-check': SpellCheck,
  layers: Layers, sparkles: Sparkles, bot: Bot, swords: Swords, star: Star, medal: Medal, coffee: Coffee,
};
export function AchievementIcon({ name, className }: { name: string; className?: string }) {
  const Icon = ACHIEVEMENT_ICONS[name] ?? Award;
  return <Icon className={className} />;
}

export function StatTile({ label, value, sub, tone }: { label: string; value: React.ReactNode; sub?: string; tone?: string }) {
  return (
    <div className="rounded-card border border-line bg-surface p-4">
      <p className="text-xs font-semibold text-muted">{label}</p>
      <p className="mt-1 font-display text-[1.7rem] leading-tight font-semibold" style={tone ? { color: tone } : undefined}>{value}</p>
      {sub && <p className="mt-0.5 text-xs text-muted">{sub}</p>}
    </div>
  );
}

export function XpBar({ into, total, level }: { into: number; total: number; level: number }) {
  const pct = Math.min(100, Math.round((into / Math.max(1, total)) * 100));
  return (
    <div>
      <div className="mb-1.5 flex justify-between text-xs font-semibold text-muted">
        <span>Level {level}</span>
        <span>{into} / {total} XP</span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-raised" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Progress to next level">
        <div className="h-full rounded-full bg-accent transition-[width] duration-500" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

export interface DailyData {
  day: string;
  resetsAt: number;
  challenges: Array<{ id: string; title: string; description: string; goal: number; xp: number; progress: number; completed: boolean }>;
}

function untilReset(resetsAt: number): string {
  const mins = Math.max(0, Math.round((resetsAt - Date.now()) / 60000));
  return mins >= 60 ? `${Math.floor(mins / 60)}h ${mins % 60}m` : `${mins}m`;
}

/** Today's three challenges. With `preview` it shows the goals only (signed-out landing page). */
export function DailyChallenges({ data, preview }: { data: DailyData; preview?: boolean }) {
  return (
    <ul className="grid gap-3 md:grid-cols-3">
      {data.challenges.map((c) => {
        const pct = Math.round((Math.min(c.progress, c.goal) / c.goal) * 100);
        return (
          <li key={c.id} className={cx('rounded-card border bg-surface p-4', c.completed ? 'border-teal/40' : 'border-line')}>
            <div className="flex items-start justify-between gap-3">
              <h3 className="text-[17px] leading-snug">{c.title}</h3>
              <span className="shrink-0 rounded-md bg-accent/12 px-1.5 py-0.5 text-[11px] font-bold text-accent">+{c.xp} XP</span>
            </div>
            <p className="mt-1 text-sm text-muted">{c.description}</p>
            {!preview && (
              <div className="mt-4">
                <div className="h-1.5 overflow-hidden rounded-full bg-raised" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={c.title}>
                  <div className={cx('h-full rounded-full transition-[width] duration-500', c.completed ? 'bg-teal' : 'bg-accent')} style={{ width: `${pct}%` }} />
                </div>
                <p className="mt-1.5 flex items-center justify-between text-xs text-muted">
                  <span>{c.completed ? <span className="inline-flex items-center gap-1 font-semibold text-teal"><Check className="size-3.5" /> Completed</span> : `${c.progress} / ${c.goal}`}</span>
                  <span>Resets in {untilReset(data.resetsAt)}</span>
                </p>
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
