import {
  achievements, and, desc, eq, gameStatistics, gte, inArray, matchPlayers, matches, sql, userAchievements, userProfiles, users,
} from '@playverse/database';
import { GAME_CATALOG, type GameType, levelForXp, xpForLevel } from '@playverse/shared';
import { leaderboardQuerySchema, uuidSchema } from '@playverse/validation';
import { requireAuth, selfView } from '../auth';
import type { Ctx } from '../context';
import { asyncRouter } from '../http';
import { challengesFor } from './extras';
import { friendIds } from './social';

export function dataRoutes(ctx: Ctx) {
  const { db, presence, games } = ctx;
  const r = asyncRouter();

  r.get('/games', (_req, res) => {
    const activity = ctx.rooms.activity();
    // `activity` is live server data: connected players in running matches and players in the matchmaking queue.
    res.json({ games: GAME_CATALOG.map((g) => ({ ...g, defaultSettings: games[g.id].defaultSettings, activity: activity[g.id] ?? { playing: 0, searching: 0 } })), online: presence.onlineCount });
  });

  async function leaderboard(q: { period: 'all' | 'weekly' | 'monthly'; game?: GameType; mode: 'ranked' | 'casual' }, limit = 50) {
    const since = q.period === 'weekly' ? new Date(Date.now() - 7 * 86_400_000) : q.period === 'monthly' ? new Date(Date.now() - 30 * 86_400_000) : null;
    const points = sql<number>`coalesce(sum(${matchPlayers.points}), 0)::int`;
    const wins = sql<number>`(count(*) filter (where ${matchPlayers.result} = 'win'))::int`;
    const rows = await db
      .select({ id: users.id, username: users.username, avatar: users.avatarUrl, level: userProfiles.level, points, wins, games: sql<number>`count(*)::int` })
      .from(matchPlayers)
      .innerJoin(matches, eq(matches.id, matchPlayers.matchId))
      .innerJoin(users, eq(users.id, matchPlayers.userId))
      .innerJoin(userProfiles, eq(userProfiles.userId, users.id))
      .where(
        and(
          eq(matches.status, 'finished'),
          q.mode === 'ranked' ? eq(matches.ranked, true) : undefined,
          since ? gte(matches.finishedAt, since) : undefined,
          q.game ? eq(matches.gameType, q.game) : undefined,
        ),
      )
      .groupBy(users.id, users.username, users.avatarUrl, userProfiles.level)
      .orderBy(desc(q.mode === 'ranked' ? points : wins), desc(wins), users.username)
      .limit(limit);
    return rows.map((row, i) => ({ rank: i + 1, ...row, winRate: row.games ? Math.round((row.wins / row.games) * 100) : 0 }));
  }

  r.get('/leaderboard', async (req, res) => {
    const q = leaderboardQuerySchema.parse(req.query);
    res.json({ ...q, entries: await leaderboard(q) });
  });

  r.get('/achievements', async (_req, res) => res.json({ achievements: await db.select().from(achievements) }));

  const auth = requireAuth(db);

  async function history(userId: string, limit: number) {
    const mine = await db
      .select({
        matchId: matches.id, gameType: matches.gameType, ranked: matches.ranked, finishedAt: matches.finishedAt, startedAt: matches.startedAt,
        result: matchPlayers.result, placement: matchPlayers.placement, score: matchPlayers.finalScore, points: matchPlayers.points, xp: matchPlayers.xp,
      })
      .from(matchPlayers)
      .innerJoin(matches, eq(matches.id, matchPlayers.matchId))
      .where(and(eq(matchPlayers.userId, userId), eq(matches.status, 'finished')))
      .orderBy(desc(matches.finishedAt))
      .limit(limit);
    if (mine.length === 0) return [];
    const everyone = await db
      .select({ matchId: matchPlayers.matchId, name: matchPlayers.displayName, type: matchPlayers.playerType, placement: matchPlayers.placement, userId: matchPlayers.userId })
      .from(matchPlayers)
      .where(inArray(matchPlayers.matchId, mine.map((m) => m.matchId)));
    return mine.map((m) => ({
      ...m,
      players: everyone.filter((p) => p.matchId === m.matchId).sort((a, b) => a.placement - b.placement).map((p) => ({ name: p.name, isAI: p.type === 'ai', placement: p.placement, you: p.userId === userId })),
    }));
  }

  async function profileBundle(userId: string) {
    const stats = await db.select({ gameType: gameStatistics.gameType, gamesPlayed: gameStatistics.gamesPlayed, wins: gameStatistics.wins, losses: gameStatistics.losses }).from(gameStatistics).where(eq(gameStatistics.userId, userId));
    const unlocked = await db
      .select({ id: achievements.id, name: achievements.name, description: achievements.description, icon: achievements.icon, unlockedAt: userAchievements.unlockedAt })
      .from(userAchievements)
      .innerJoin(achievements, eq(achievements.id, userAchievements.achievementId))
      .where(eq(userAchievements.userId, userId))
      .orderBy(desc(userAchievements.unlockedAt));
    const favorite = stats.slice().sort((a, b) => b.gamesPlayed - a.gamesPlayed)[0]?.gameType ?? null;
    const [extra] = await db.select({ rating: userProfiles.rating, winStreak: userProfiles.winStreak, bestStreak: userProfiles.bestStreak }).from(userProfiles).where(eq(userProfiles.userId, userId));
    return { stats, achievements: unlocked, favoriteGame: favorite, rating: extra?.rating ?? 1000, winStreak: extra?.winStreak ?? 0, bestStreak: extra?.bestStreak ?? 0 };
  }

  r.get('/matches', auth, async (req, res) => res.json({ matches: await history(req.user!.id, 30) }));

  r.get('/profile', auth, async (req, res) => {
    const user = await selfView(db, req.user!.id);
    const all = await db.select().from(achievements);
    res.json({
      user: { ...user, xpIntoLevel: user.xp - xpForLevel(user.level), xpForNext: xpForLevel(user.level + 1) - xpForLevel(user.level) },
      ...(await profileBundle(req.user!.id)),
      allAchievements: all.map((a) => ({ id: a.id, name: a.name, description: a.description, icon: a.icon })),
      matches: await history(req.user!.id, 20),
    });
  });

  r.get('/profile/:id', auth, async (req, res) => {
    const id = uuidSchema.parse(req.params.id);
    const [u] = await db
      .select({ id: users.id, username: users.username, avatar: users.avatarUrl, xp: userProfiles.experiencePoints, totalGames: userProfiles.totalGames, totalWins: userProfiles.totalWins, totalLosses: userProfiles.totalLosses, createdAt: users.createdAt })
      .from(users)
      .innerJoin(userProfiles, eq(userProfiles.userId, users.id))
      .where(eq(users.id, id));
    if (!u) return res.status(404).json({ error: 'Player not found' });
    res.json({ user: { ...u, level: levelForXp(u.xp), online: presence.isOnline(id) }, ...(await profileBundle(id)) });
  });

  r.get('/dashboard', auth, async (req, res) => {
    const me = req.user!.id;
    const user = await selfView(db, me);
    const bundle = await profileBundle(me);
    const ids = await friendIds(db, me);
    const online = ids.filter((id) => presence.isOnline(id));
    const onlineFriends = online.length
      ? await db.select({ id: users.id, username: users.username, avatar: users.avatarUrl, level: userProfiles.level }).from(users).innerJoin(userProfiles, eq(userProfiles.userId, users.id)).where(inArray(users.id, online.slice(0, 12)))
      : [];
    const played = new Map(bundle.stats.map((s) => [s.gameType, s.gamesPlayed]));
    res.json({
      user: { ...user, xpIntoLevel: user.xp - xpForLevel(user.level), xpForNext: xpForLevel(user.level + 1) - xpForLevel(user.level) },
      stats: bundle.stats,
      favoriteGame: bundle.favoriteGame,
      rating: bundle.rating,
      winStreak: bundle.winStreak,
      daily: await challengesFor(db, me),
      recentAchievements: bundle.achievements.slice(0, 4),
      recentMatches: await history(me, 5),
      onlineFriends,
      friendCount: ids.length,
      activeRoom: ctx.rooms.activeRoomFor(me),
      // least-played first, so the dashboard nudges players toward games they have not tried
      recommended: GAME_CATALOG.map((g) => g.id).sort((a, b) => (played.get(a) ?? 0) - (played.get(b) ?? 0)),
      leaderboard: (await leaderboard({ period: 'all', mode: 'casual' }, 5)),
      onlinePlayers: presence.onlineCount,
    });
  });

  return r;
}
