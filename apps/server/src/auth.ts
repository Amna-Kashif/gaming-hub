import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { type Db, and, eq, gt, isNull, sessions, userProfiles, users } from '@playverse/database';
import { levelForXp } from '@playverse/shared';
import type { Config } from './config';

export interface AuthUser {
  id: string;
  username: string;
  email: string | null;
  avatar: string;
  isGuest: boolean;
  sessionId: string;
}

export class HttpError extends Error {
  constructor(public status: number, message: string, public code?: string) {
    super(message);
  }
}

const sha256 = (s: string) => crypto.createHash('sha256').update(s).digest('hex');

/** Creates a session and returns the bearer token. Only its hash is stored. */
export async function createSession(db: Db, config: Config, userId: string, userAgent?: string): Promise<string> {
  const token = crypto.randomBytes(32).toString('base64url');
  await db.insert(sessions).values({
    userId,
    tokenHash: sha256(token),
    userAgent: userAgent?.slice(0, 200),
    expiresAt: new Date(Date.now() + config.sessionDays * 86_400_000),
  });
  return token;
}

export async function authenticate(db: Db, token: string | undefined | null): Promise<AuthUser | null> {
  if (!token || typeof token !== 'string' || token.length > 128) return null;
  const rows = await db
    .select({ id: users.id, username: users.username, email: users.email, avatar: users.avatarUrl, isGuest: users.isGuest, sessionId: sessions.id })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(and(eq(sessions.tokenHash, sha256(token)), isNull(sessions.revokedAt), gt(sessions.expiresAt, new Date())))
    .limit(1);
  return rows[0] ?? null;
}

export async function revokeSession(db: Db, sessionId: string) {
  await db.update(sessions).set({ revokedAt: new Date() }).where(eq(sessions.id, sessionId));
}
export async function revokeAllSessions(db: Db, userId: string): Promise<string[]> {
  const rows = await db
    .update(sessions)
    .set({ revokedAt: new Date() })
    .where(and(eq(sessions.userId, userId), isNull(sessions.revokedAt)))
    .returning({ id: sessions.id });
  return rows.map((r) => r.id);
}

export function bearer(req: Request): string | undefined {
  const h = req.headers.authorization;
  return h?.startsWith('Bearer ') ? h.slice(7) : undefined;
}

declare module 'express-serve-static-core' {
  interface Request {
    user?: AuthUser;
  }
}

export function requireAuth(db: Db) {
  return async (req: Request, _res: Response, next: NextFunction) => {
    try {
      const user = await authenticate(db, bearer(req));
      if (!user) throw new HttpError(401, 'Sign in to continue', 'UNAUTHENTICATED');
      req.user = user;
      next();
    } catch (e) {
      next(e);
    }
  };
}

/** Private view of the signed-in user. Never includes the password hash. */
export async function selfView(db: Db, userId: string) {
  const [row] = await db
    .select({
      id: users.id, username: users.username, email: users.email, avatar: users.avatarUrl, isGuest: users.isGuest, createdAt: users.createdAt,
      hasPassword: users.passwordHash, xp: userProfiles.experiencePoints, totalGames: userProfiles.totalGames,
      totalWins: userProfiles.totalWins, totalLosses: userProfiles.totalLosses,
    })
    .from(users)
    .innerJoin(userProfiles, eq(userProfiles.userId, users.id))
    .where(eq(users.id, userId));
  if (!row) throw new HttpError(404, 'User not found');
  const { hasPassword, ...rest } = row;
  return { ...rest, hasPassword: hasPassword !== null, level: levelForXp(row.xp) };
}
