import {
  type Db, achievements, and, blocks, dailyProgress, desc, eq, friends, inArray, matchPlayers, matches, or, reports, sql, userAchievements, userProfiles, userSettings, users,
} from '@playverse/database';
import { type GameType, dailyChallenges, dayKey } from '@playverse/shared';
import { reportSchema, userSettingsSchema, uuidSchema } from '@playverse/validation';
import { HttpError, requireAuth } from '../auth';
import type { Ctx } from '../context';
import { asyncRouter } from '../http';
import type { SocialInfo } from '../realtime/roomManager';
import { friendIds } from './social';

export const DEFAULT_SETTINGS = { chatEnabled: true, friendRequests: 'everyone' as const, gameInvites: 'friends' as const, showOnline: true, favoriteGames: [] as string[] };

export async function getSettings(db: Db, userId: string) {
  const [row] = await db.select().from(userSettings).where(eq(userSettings.userId, userId));
  if (!row) return { ...DEFAULT_SETTINGS };
  return { chatEnabled: row.chatEnabled, friendRequests: row.friendRequests, gameInvites: row.gameInvites, showOnline: row.showOnline, favoriteGames: row.favoriteGames };
}

/** Everyone `userId` has blocked or is blocked by. */
export async function blockedIds(db: Db, userId: string): Promise<string[]> {
  const rows = await db.select().from(blocks).where(or(eq(blocks.blockerId, userId), eq(blocks.blockedId, userId)));
  return rows.map((r) => (r.blockerId === userId ? r.blockedId : r.blockerId));
}

export async function loadSocial(db: Db, userId: string): Promise<SocialInfo> {
  const [settings, blocked, [profile]] = await Promise.all([
    getSettings(db, userId),
    blockedIds(db, userId),
    db.select({ rating: userProfiles.rating }).from(userProfiles).where(eq(userProfiles.userId, userId)),
  ]);
  return { blocked: new Set(blocked), chatEnabled: settings.chatEnabled, rating: profile?.rating ?? 1000 };
}

export async function challengesFor(db: Db, userId: string | null) {
  const day = dayKey();
  const defs = dailyChallenges(day);
  const rows = userId ? await db.select().from(dailyProgress).where(and(eq(dailyProgress.userId, userId), eq(dailyProgress.day, day))) : [];
  const resetsAt = new Date(`${day}T00:00:00.000Z`).getTime() + 86_400_000;
  return {
    day,
    resetsAt,
    challenges: defs.map((d) => {
      const row = rows.find((r) => r.challengeId === d.id);
      return { ...d, progress: row?.progress ?? 0, completed: !!row?.completedAt };
    }),
  };
}

export function extraRoutes(ctx: Ctx) {
  const { db, rooms, io } = ctx;
  const r = asyncRouter();

  /** Public: today's challenge definitions (the landing page preview). */
  r.get('/challenges/today', async (_req, res) => res.json(await challengesFor(db, null)));

  const auth = requireAuth(db);

  r.get('/challenges', auth, async (req, res) => res.json(await challengesFor(db, req.user!.id)));

  r.get('/settings', auth, async (req, res) => res.json({ settings: await getSettings(db, req.user!.id) }));

  r.patch('/settings', auth, async (req, res) => {
    const patch = userSettingsSchema.parse(req.body);
    const merged = { ...(await getSettings(db, req.user!.id)), ...patch };
    if (patch.favoriteGames) merged.favoriteGames = [...new Set(patch.favoriteGames)];
    await db.insert(userSettings).values({ userId: req.user!.id, ...merged, updatedAt: new Date() }).onConflictDoUpdate({ target: userSettings.userId, set: { ...merged, updatedAt: new Date() } });
    await rooms.refreshSocial(req.user!.id);
    res.json({ settings: merged });
  });

  // ---- blocking
  r.get('/blocks', auth, async (req, res) => {
    const rows = await db
      .select({ id: users.id, username: users.username, avatar: users.avatarUrl, createdAt: blocks.createdAt })
      .from(blocks)
      .innerJoin(users, eq(users.id, blocks.blockedId))
      .where(eq(blocks.blockerId, req.user!.id))
      .orderBy(desc(blocks.createdAt));
    res.json({ blocked: rows });
  });

  r.post('/blocks', auth, async (req, res) => {
    const me = req.user!.id;
    const target = uuidSchema.parse(req.body?.userId);
    if (target === me) throw new HttpError(400, 'You cannot block yourself');
    const [exists] = await db.select({ id: users.id }).from(users).where(eq(users.id, target));
    if (!exists) throw new HttpError(404, 'Player not found');
    await db.transaction(async (tx) => {
      await tx.insert(blocks).values({ blockerId: me, blockedId: target }).onConflictDoNothing();
      // Blocking ends any friendship or pending request in either direction.
      await tx.delete(friends).where(or(and(eq(friends.requesterId, me), eq(friends.receiverId, target)), and(eq(friends.requesterId, target), eq(friends.receiverId, me))));
    });
    await Promise.all([rooms.refreshSocial(me), rooms.refreshSocial(target)]);
    io.to(`u:${me}`).emit('friends_changed', {});
    io.to(`u:${target}`).emit('friends_changed', {});
    res.status(201).json({ ok: true });
  });

  r.delete('/blocks/:userId', auth, async (req, res) => {
    const target = uuidSchema.parse(req.params.userId);
    await db.delete(blocks).where(and(eq(blocks.blockerId, req.user!.id), eq(blocks.blockedId, target)));
    await Promise.all([rooms.refreshSocial(req.user!.id), rooms.refreshSocial(target)]);
    res.json({ ok: true });
  });

  // ---- reporting
  r.post('/reports', auth, async (req, res) => {
    const me = req.user!.id;
    const body = reportSchema.parse(req.body);
    if (body.userId === me) throw new HttpError(400, 'You cannot report yourself');
    const [exists] = await db.select({ id: users.id }).from(users).where(eq(users.id, body.userId));
    if (!exists) throw new HttpError(404, 'Player not found');
    const [{ n }] = (await db.select({ n: sql<number>`count(*)::int` }).from(reports).where(and(eq(reports.reporterId, me), sql`${reports.createdAt} > now() - interval '1 day'`))) as [{ n: number }];
    if (n >= 10) throw new HttpError(429, 'You have sent a lot of reports today. Please try again tomorrow.', 'RATE_LIMITED');
    // Evidence is taken from the server's own copy of the chat, never from the reporter.
    const evidence = rooms.chatEvidence(me, body.userId);
    await db.insert(reports).values({ reporterId: me, reportedId: body.userId, reason: body.reason, details: body.details, roomCode: evidence?.code ?? null, evidence: evidence?.lines ?? null });
    res.status(201).json({ ok: true });
  });

  // ---- friends activity
  r.get('/friends/activity', auth, async (req, res) => {
    const ids = await friendIds(db, req.user!.id);
    if (ids.length === 0) return res.json({ activity: [] });
    const played = await db
      .select({ userId: users.id, username: users.username, avatar: users.avatarUrl, gameType: matches.gameType, result: matchPlayers.result, at: matches.finishedAt })
      .from(matchPlayers)
      .innerJoin(matches, eq(matches.id, matchPlayers.matchId))
      .innerJoin(users, eq(users.id, matchPlayers.userId))
      .where(and(inArray(matchPlayers.userId, ids), eq(matches.status, 'finished')))
      .orderBy(desc(matches.finishedAt))
      .limit(20);
    const unlocked = await db
      .select({ userId: users.id, username: users.username, avatar: users.avatarUrl, name: achievements.name, at: userAchievements.unlockedAt })
      .from(userAchievements)
      .innerJoin(achievements, eq(achievements.id, userAchievements.achievementId))
      .innerJoin(users, eq(users.id, userAchievements.userId))
      .where(inArray(userAchievements.userId, ids))
      .orderBy(desc(userAchievements.unlockedAt))
      .limit(10);
    const activity = [
      ...played.map((p) => ({ type: 'match' as const, userId: p.userId, username: p.username, avatar: p.avatar, gameType: p.gameType as GameType, result: p.result, at: p.at })),
      ...unlocked.map((u) => ({ type: 'achievement' as const, userId: u.userId, username: u.username, avatar: u.avatar, achievement: u.name, at: u.at })),
    ]
      .sort((a, b) => new Date(b.at ?? 0).getTime() - new Date(a.at ?? 0).getTime())
      .slice(0, 20);
    res.json({ activity });
  });

  return r;
}
