import { type Db, and, blocks, desc, eq, ilike, inArray, ne, notInArray, or, friends, matchPlayers, roomInvites, sql, userProfiles, userSettings, users } from '@playverse/database';
import { S2C, levelForXp } from '@playverse/shared';
import { searchQuerySchema, uuidSchema } from '@playverse/validation';
import { HttpError, requireAuth } from '../auth';
import type { Ctx } from '../context';
import { asyncRouter } from '../http';

const publicCols = { id: users.id, username: users.username, avatar: users.avatarUrl, level: userProfiles.level };

export async function friendIds(db: Db, userId: string): Promise<string[]> {
  const rows = await db
    .select({ a: friends.requesterId, b: friends.receiverId })
    .from(friends)
    .where(and(eq(friends.status, 'accepted'), or(eq(friends.requesterId, userId), eq(friends.receiverId, userId))));
  return rows.map((r) => (r.a === userId ? r.b : r.a));
}

export async function areFriends(db: Db, a: string, b: string): Promise<boolean> {
  const [row] = await db
    .select({ id: friends.id })
    .from(friends)
    .where(and(eq(friends.status, 'accepted'), or(and(eq(friends.requesterId, a), eq(friends.receiverId, b)), and(eq(friends.requesterId, b), eq(friends.receiverId, a)))));
  return !!row;
}

export function socialRoutes(ctx: Ctx) {
  const { db, io, presence } = ctx;
  const r = asyncRouter();
  r.use(requireAuth(db));
  const notify = (...ids: string[]) => ids.forEach((id) => io.to(`u:${id}`).emit(S2C.FRIENDS_CHANGED, {}));
  /** Adds the online flag, honouring each player's "show when I'm online" privacy setting. */
  const withPresence = async <T extends { id: string }>(rows: T[]) => {
    const online = rows.filter((u) => presence.isOnline(u.id)).map((u) => u.id);
    const hidden = online.length ? new Set((await db.select({ id: userSettings.userId }).from(userSettings).where(and(inArray(userSettings.userId, online), eq(userSettings.showOnline, false)))).map((x) => x.id)) : new Set<string>();
    return rows.map((u) => ({ ...u, online: online.includes(u.id) && !hidden.has(u.id) }));
  };
  const blockedOf = async (me: string) => {
    const rows = await db.select().from(blocks).where(or(eq(blocks.blockerId, me), eq(blocks.blockedId, me)));
    return rows.map((x) => (x.blockerId === me ? x.blockedId : x.blockerId));
  };
  const publicUsers = (ids: string[]) =>
    ids.length ? db.select(publicCols).from(users).innerJoin(userProfiles, eq(userProfiles.userId, users.id)).where(inArray(users.id, ids)) : Promise.resolve([]);

  r.get('/users/search', async (req, res) => {
    const { q } = searchQuerySchema.parse(req.query);
    const pattern = `${q.toLowerCase().replace(/[%_\\]/g, '\\$&')}%`;
    const hidden = await blockedOf(req.user!.id);
    const rows = await db
      .select(publicCols)
      .from(users)
      .innerJoin(userProfiles, eq(userProfiles.userId, users.id))
      .where(and(ilike(users.usernameLower, pattern), ne(users.id, req.user!.id), hidden.length ? notInArray(users.id, hidden) : undefined))
      .orderBy(users.usernameLower)
      .limit(15);
    res.json({ users: await withPresence(rows) });
  });

  r.get('/users/:id', async (req, res) => {
    const id = uuidSchema.parse(req.params.id);
    const [row] = await db
      .select({ ...publicCols, xp: userProfiles.experiencePoints, totalGames: userProfiles.totalGames, totalWins: userProfiles.totalWins, totalLosses: userProfiles.totalLosses, createdAt: users.createdAt })
      .from(users)
      .innerJoin(userProfiles, eq(userProfiles.userId, users.id))
      .where(eq(users.id, id));
    if (!row) throw new HttpError(404, 'Player not found');
    res.json({ user: { ...row, level: levelForXp(row.xp), online: presence.isOnline(id) } });
  });

  r.get('/friends', async (req, res) => {
    const me = req.user!.id;
    const rows = await db.select().from(friends).where(or(eq(friends.requesterId, me), eq(friends.receiverId, me)));
    const byId = new Map((await publicUsers([...new Set(rows.map((f) => (f.requesterId === me ? f.receiverId : f.requesterId)))])).map((u) => [u.id, u]));
    const pick = (f: (typeof rows)[number]) => byId.get(f.requesterId === me ? f.receiverId : f.requesterId)!;
    res.json({
      friends: (await withPresence(rows.filter((f) => f.status === 'accepted').map(pick))).sort((a, b) => Number(b.online) - Number(a.online) || a.username.localeCompare(b.username)),
      incoming: rows.filter((f) => f.status === 'pending' && f.receiverId === me).map((f) => ({ requestId: f.id, ...pick(f) })),
      outgoing: rows.filter((f) => f.status === 'pending' && f.requesterId === me).map((f) => ({ requestId: f.id, ...pick(f) })),
    });
  });

  r.post('/friends/request', async (req, res) => {
    const me = req.user!.id;
    const target = uuidSchema.parse(req.body?.userId);
    if (target === me) throw new HttpError(400, 'You cannot add yourself');
    const [exists] = await db.select({ id: users.id }).from(users).where(eq(users.id, target));
    if (!exists) throw new HttpError(404, 'Player not found');
    if ((await blockedOf(me)).includes(target)) throw new HttpError(403, 'You cannot send a request to this player', 'FORBIDDEN');
    const [existing] = await db
      .select()
      .from(friends)
      .where(or(and(eq(friends.requesterId, me), eq(friends.receiverId, target)), and(eq(friends.requesterId, target), eq(friends.receiverId, me))));
    if (existing) {
      if (existing.status === 'accepted') throw new HttpError(409, 'You are already friends');
      if (existing.requesterId === me) throw new HttpError(409, 'Request already sent');
      await db.update(friends).set({ status: 'accepted' }).where(eq(friends.id, existing.id)); // they asked first → accept
      notify(me, target);
      return res.json({ status: 'accepted' });
    }
    const [{ n }] = (await db.select({ n: sql<number>`count(*)::int` }).from(friends).where(and(eq(friends.requesterId, me), eq(friends.status, 'pending')))) as [{ n: number }];
    if (n >= 50) throw new HttpError(429, 'Too many pending requests');
    const [pref] = await db.select({ friendRequests: userSettings.friendRequests }).from(userSettings).where(eq(userSettings.userId, target));
    if (pref?.friendRequests === 'nobody') throw new HttpError(403, 'This player is not accepting friend requests', 'FORBIDDEN');
    await db.insert(friends).values({ requesterId: me, receiverId: target });
    notify(me, target);
    res.status(201).json({ status: 'pending' });
  });

  r.post('/friends/requests/:id/accept', async (req, res) => {
    const id = uuidSchema.parse(req.params.id);
    const [row] = await db
      .update(friends)
      .set({ status: 'accepted' })
      .where(and(eq(friends.id, id), eq(friends.receiverId, req.user!.id), eq(friends.status, 'pending')))
      .returning();
    if (!row) throw new HttpError(404, 'Request not found');
    notify(row.requesterId, row.receiverId);
    res.json({ ok: true });
  });

  /** Reject an incoming request or cancel an outgoing one. */
  r.delete('/friends/requests/:id', async (req, res) => {
    const id = uuidSchema.parse(req.params.id);
    const me = req.user!.id;
    const [row] = await db
      .delete(friends)
      .where(and(eq(friends.id, id), eq(friends.status, 'pending'), or(eq(friends.receiverId, me), eq(friends.requesterId, me))))
      .returning();
    if (!row) throw new HttpError(404, 'Request not found');
    notify(row.requesterId, row.receiverId);
    res.json({ ok: true });
  });

  r.delete('/friends/:userId', async (req, res) => {
    const other = uuidSchema.parse(req.params.userId);
    const me = req.user!.id;
    const rows = await db
      .delete(friends)
      .where(and(eq(friends.status, 'accepted'), or(and(eq(friends.requesterId, me), eq(friends.receiverId, other)), and(eq(friends.requesterId, other), eq(friends.receiverId, me)))))
      .returning();
    if (rows.length === 0) throw new HttpError(404, 'Friend not found');
    notify(me, other);
    res.json({ ok: true });
  });

  r.get('/players/recent', async (req, res) => {
    const me = req.user!.id;
    const mine = db.select({ id: matchPlayers.matchId }).from(matchPlayers).where(eq(matchPlayers.userId, me)).orderBy(desc(matchPlayers.id)).limit(40);
    const rows = await db
      .selectDistinct({ userId: matchPlayers.userId })
      .from(matchPlayers)
      .where(and(inArray(matchPlayers.matchId, mine), ne(matchPlayers.userId, me)))
      .limit(12);
    const hidden = await blockedOf(me);
    res.json({ players: await withPresence(await publicUsers(rows.map((x) => x.userId!).filter((id) => id && !hidden.includes(id)))) });
  });

  r.get('/invites', async (req, res) => {
    const rows = await db
      .select({ id: roomInvites.id, roomCode: roomInvites.roomCode, gameType: roomInvites.gameType, createdAt: roomInvites.createdAt, fromId: users.id, fromName: users.username, fromAvatar: users.avatarUrl })
      .from(roomInvites)
      .innerJoin(users, eq(users.id, roomInvites.fromUserId))
      .where(and(eq(roomInvites.toUserId, req.user!.id), eq(roomInvites.status, 'pending')))
      .orderBy(desc(roomInvites.createdAt))
      .limit(20);
    // Only invitations whose room is still waiting in the lobby are actionable.
    const live = rows.filter((i) => ctx.rooms.isJoinable(i.roomCode));
    const stale = rows.filter((i) => !live.includes(i)).map((i) => i.id);
    if (stale.length) await db.update(roomInvites).set({ status: 'expired' }).where(inArray(roomInvites.id, stale));
    res.json({ invites: live });
  });

  r.post('/invites/:id/decline', async (req, res) => {
    const id = uuidSchema.parse(req.params.id);
    await db.update(roomInvites).set({ status: 'declined' }).where(and(eq(roomInvites.id, id), eq(roomInvites.toUserId, req.user!.id)));
    res.json({ ok: true });
  });

  return r;
}
