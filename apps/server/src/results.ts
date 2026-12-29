import {
  ACHIEVEMENTS, type Db, and, dailyProgress, eq, gameStatistics, inArray, matchPlayers, matches, sql, userAchievements, userProfiles,
} from '@playverse/database';
import type { GameResult } from '@playverse/game-engine';
import { type DailyChallengeDef, GAME_TYPES, type Difficulty, type GameType, dailyChallenges, dayKey, levelForXp } from '@playverse/shared';

export interface FinalSeat {
  seat: number;
  userId: string | null;
  name: string;
  isAI: boolean;
  difficulty?: Difficulty;
  /** Human who walked out mid-match: always recorded as a loss. */
  left: boolean;
}
export interface Reward {
  xp: number;
  points: number;
  newAchievements: string[];
  challengesCompleted: string[];
  ratingDelta: number;
}

/** Leaderboard points. Only ranked (public matchmaking, all-human) matches award any. */
export function pointsFor(placement: number, players: number, ranked: boolean): number {
  if (!ranked) return 0;
  if (placement === 1) return 20 + 5 * (players - 1);
  if (placement === 2 && players > 2) return 8;
  return 2;
}
export function xpFor(won: boolean, ranked: boolean): number {
  return (won ? 60 : 20) + (ranked ? 20 : 0);
}

/** Multiplayer Elo: every pair of players is treated as one game; K is shared across opponents. */
export function ratingDeltas(players: Array<{ seat: number; rating: number; placement: number }>, k = 32): Record<number, number> {
  const out: Record<number, number> = {};
  for (const a of players) {
    let sum = 0;
    for (const b of players) {
      if (a === b) continue;
      const expected = 1 / (1 + 10 ** ((b.rating - a.rating) / 400));
      const actual = a.placement < b.placement ? 1 : a.placement > b.placement ? 0 : 0.5;
      sum += actual - expected;
    }
    out[a.seat] = Math.round((k * sum) / Math.max(1, players.length - 1));
  }
  return out;
}

/** How much one finished match advances a daily challenge for one player. */
export function challengeGain(def: DailyChallengeDef, gameType: GameType, won: boolean, words: number): number {
  if (def.game && def.game !== gameType) return 0;
  if (def.kind === 'play') return 1;
  if (def.kind === 'win') return won ? 1 : 0;
  return words;
}

/**
 * Records a finished match atomically: match row, per-player rows, profile totals, streaks,
 * skill rating, per-game statistics, daily challenges and newly unlocked achievements.
 * Called only by the server with a result computed by the authoritative engine.
 */
export async function finalizeMatch(
  db: Db,
  input: { matchId: string; gameType: GameType; ranked: boolean; seats: FinalSeat[]; result: GameResult; now?: Date },
): Promise<Record<number, Reward>> {
  const { matchId, gameType, ranked, seats, result } = input;
  const rewards: Record<number, Reward> = {};
  const beatHardAI = seats.some((s) => s.isAI && s.difficulty === 'hard');
  const day = dayKey(input.now ?? new Date());
  const challenges = dailyChallenges(day);
  const isHuman = (s: FinalSeat) => !s.isAI && s.userId !== null;
  const placementOf = (s: FinalSeat) => result.ranking.indexOf(s.seat) + 1;

  await db.transaction(async (tx) => {
    const winnerSeat = seats.find((s) => s.seat === result.winner);
    const winnerId = winnerSeat && !winnerSeat.isAI && !winnerSeat.left ? winnerSeat.userId : null;
    const updated = await tx
      .update(matches)
      .set({ status: 'finished', finishedAt: new Date(), winnerId })
      .where(and(eq(matches.id, matchId), eq(matches.status, 'active')))
      .returning({ id: matches.id });
    if (updated.length === 0) return; // already finalized — never count a match twice

    let elo: Record<number, number> = {};
    if (ranked) {
      const ids = seats.filter(isHuman).map((s) => s.userId!);
      const rows = ids.length ? await tx.select({ userId: userProfiles.userId, rating: userProfiles.rating }).from(userProfiles).where(inArray(userProfiles.userId, ids)) : [];
      // A player who walked out is rated as having finished last.
      elo = ratingDeltas(seats.filter(isHuman).map((s) => ({ seat: s.seat, rating: rows.find((r) => r.userId === s.userId)?.rating ?? 1000, placement: s.left ? seats.length + 1 : placementOf(s) })));
    }

    for (const s of seats) {
      const placement = placementOf(s);
      const human = isHuman(s);
      const won = human && !s.left && s.seat === result.winner;
      const points = human && !s.left ? pointsFor(placement, seats.length, ranked) : 0;
      let xp = human && !s.left ? xpFor(won, ranked) : 0;
      const ratingDelta = human ? (elo[s.seat] ?? 0) : 0;
      const completed: string[] = [];

      if (human && !s.left) {
        const words = result.extra?.[s.seat]?.words ?? 0;
        for (const def of challenges) {
          const gain = challengeGain(def, gameType, won, words);
          if (gain <= 0) continue;
          const [row] = await tx.select().from(dailyProgress).where(and(eq(dailyProgress.userId, s.userId!), eq(dailyProgress.day, day), eq(dailyProgress.challengeId, def.id)));
          if (row?.completedAt) continue;
          const progress = Math.min(def.goal, (row?.progress ?? 0) + gain);
          const done = progress >= def.goal;
          await tx
            .insert(dailyProgress)
            .values({ userId: s.userId!, day, challengeId: def.id, progress, completedAt: done ? new Date() : null })
            .onConflictDoUpdate({ target: [dailyProgress.userId, dailyProgress.day, dailyProgress.challengeId], set: { progress, completedAt: done ? new Date() : null } });
          if (done) {
            completed.push(def.id);
            xp += def.xp;
          }
        }
      }

      await tx.insert(matchPlayers).values({
        matchId, userId: human ? s.userId : null, seat: s.seat, playerType: s.isAI ? 'ai' : 'human', displayName: s.name,
        finalScore: Math.round(result.scores[s.seat] ?? 0), placement, result: won ? 'win' : 'loss', points, xp,
      });
      if (!human) continue;
      const userId = s.userId!;
      const [profile] = await tx
        .update(userProfiles)
        .set({
          totalGames: sql`${userProfiles.totalGames} + 1`,
          totalWins: sql`${userProfiles.totalWins} + ${won ? 1 : 0}`,
          totalLosses: sql`${userProfiles.totalLosses} + ${won ? 0 : 1}`,
          experiencePoints: sql`${userProfiles.experiencePoints} + ${xp}`,
          rating: sql`greatest(100, ${userProfiles.rating} + ${ratingDelta})`,
          winStreak: won ? sql`${userProfiles.winStreak} + 1` : 0,
          bestStreak: won ? sql`greatest(${userProfiles.bestStreak}, ${userProfiles.winStreak} + 1)` : userProfiles.bestStreak,
        })
        .where(eq(userProfiles.userId, userId))
        .returning();
      if (!profile) continue;
      const level = levelForXp(profile.experiencePoints);
      if (level !== profile.level) await tx.update(userProfiles).set({ level }).where(eq(userProfiles.userId, userId));
      await tx
        .insert(gameStatistics)
        .values({ userId, gameType, gamesPlayed: 1, wins: won ? 1 : 0, losses: won ? 0 : 1 })
        .onConflictDoUpdate({
          target: [gameStatistics.userId, gameStatistics.gameType],
          set: {
            gamesPlayed: sql`${gameStatistics.gamesPlayed} + 1`,
            wins: sql`${gameStatistics.wins} + ${won ? 1 : 0}`,
            losses: sql`${gameStatistics.losses} + ${won ? 0 : 1}`,
          },
        });

      const stats = await tx.select().from(gameStatistics).where(eq(gameStatistics.userId, userId));
      const have = new Set((await tx.select({ id: userAchievements.achievementId }).from(userAchievements).where(eq(userAchievements.userId, userId))).map((r) => r.id));
      const winsIn = (g: string) => stats.find((x) => x.gameType === g)?.wins ?? 0;
      const unlocked: string[] = [];
      for (const a of ACHIEVEMENTS) {
        if (have.has(a.id)) continue;
        const q = a.requirements;
        const met =
          q.kind === 'games' ? profile.totalGames >= q.count!
          : q.kind === 'wins' ? profile.totalWins >= q.count!
          : q.kind === 'game_wins' ? winsIn(q.game!) >= q.count!
          : q.kind === 'all_games' ? GAME_TYPES.every((g) => winsIn(g) > 0)
          : q.kind === 'level' ? level >= q.count!
          : q.kind === 'streak' ? profile.winStreak >= q.count!
          : q.kind === 'hard_ai_win' ? won && beatHardAI
          : q.kind === 'ranked_win' ? won && ranked
          : false;
        if (met) unlocked.push(a.id);
      }
      if (unlocked.length) await tx.insert(userAchievements).values(unlocked.map((achievementId) => ({ userId, achievementId }))).onConflictDoNothing();
      rewards[s.seat] = { xp, points, newAchievements: unlocked, challengesCompleted: completed, ratingDelta };
    }
  });
  return rewards;
}
