import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { asyncRouter } from '../http';
import { OAuth2Client } from 'google-auth-library';
import { type Db, eq, or, userProfiles, users } from '@playverse/database';
import { AVATARS } from '@playverse/shared';
import {
  googleSchema, guestSchema, loginSchema, passwordChangeSchema, profileUpdateSchema, registerSchema, upgradeGuestSchema,
} from '@playverse/validation';
import { HttpError, bearer, createSession, requireAuth, revokeAllSessions, revokeSession, selfView } from '../auth';
import type { Ctx } from '../context';

const DUMMY_HASH = bcrypt.hashSync('playverse-timing-pad', 4);

function isUnique(e: unknown) {
  const err = e as { code?: string; cause?: { code?: string }; message?: string };
  return err?.code === '23505' || err?.cause?.code === '23505' || /unique|duplicate key/i.test(err?.message ?? '');
}

async function insertUser(db: Db, values: typeof users.$inferInsert) {
  return db.transaction(async (tx) => {
    const [u] = await tx.insert(users).values(values).returning({ id: users.id });
    await tx.insert(userProfiles).values({ userId: u!.id });
    return u!.id;
  });
}

async function uniqueUsername(db: Db, base: string): Promise<string> {
  const clean = base.replace(/[^A-Za-z0-9_]/g, '').slice(0, 14) || 'Player';
  for (let i = 0; i < 8; i++) {
    const name = `${clean}${i === 0 && clean.length >= 3 ? '' : crypto.randomInt(1000, 9999)}`;
    const [hit] = await db.select({ id: users.id }).from(users).where(eq(users.usernameLower, name.toLowerCase()));
    if (!hit) return name;
  }
  return `Player${crypto.randomInt(100000, 999999)}`;
}

export function authRoutes(ctx: Ctx) {
  const { db, config } = ctx;
  const r = asyncRouter();
  const auth = requireAuth(db);
  const google = config.googleClientId ? new OAuth2Client(config.googleClientId) : null;
  const respond = async (userId: string, ua: string | undefined) => ({ token: await createSession(db, config, userId, ua), user: await selfView(db, userId) });

  r.post('/register', async (req, res) => {
    const body = registerSchema.parse(req.body);
    try {
      const id = await insertUser(db, {
        username: body.username,
        usernameLower: body.username.toLowerCase(),
        email: body.email,
        passwordHash: await bcrypt.hash(body.password, config.bcryptRounds),
        avatarUrl: `preset:${AVATARS[crypto.randomInt(AVATARS.length)]}`,
      });
      res.status(201).json(await respond(id, req.headers['user-agent']));
    } catch (e) {
      if (isUnique(e)) throw new HttpError(409, 'That username or email is already taken', 'TAKEN');
      throw e;
    }
  });

  r.post('/login', async (req, res) => {
    const body = loginSchema.parse(req.body);
    const ident = body.identifier.toLowerCase();
    const [u] = await db.select({ id: users.id, hash: users.passwordHash }).from(users).where(or(eq(users.email, ident), eq(users.usernameLower, ident)));
    // Always run a comparison so response time does not reveal whether the account exists.
    const valid = await bcrypt.compare(body.password, u?.hash ?? DUMMY_HASH);
    if (!u || !u.hash || !valid) throw new HttpError(401, 'Incorrect email/username or password', 'BAD_CREDENTIALS');
    res.json(await respond(u.id, req.headers['user-agent']));
  });

  r.post('/guest', async (req, res) => {
    const body = guestSchema.parse(req.body ?? {});
    const username = await uniqueUsername(db, body.username ?? 'Guest');
    const id = await insertUser(db, {
      username, usernameLower: username.toLowerCase(), isGuest: true, avatarUrl: `preset:${AVATARS[crypto.randomInt(AVATARS.length)]}`,
    });
    res.status(201).json(await respond(id, req.headers['user-agent']));
  });

  r.post('/google', async (req, res) => {
    if (!google) throw new HttpError(501, 'Google Sign-In is not configured on this server', 'GOOGLE_DISABLED');
    const { idToken } = googleSchema.parse(req.body);
    const ticket = await google.verifyIdToken({ idToken, audience: config.googleClientId }).catch(() => null);
    const p = ticket?.getPayload();
    if (!p?.sub || !p.email || !p.email_verified) throw new HttpError(401, 'Google sign-in could not be verified', 'BAD_CREDENTIALS');
    const email = p.email.toLowerCase();
    const [existing] = await db.select({ id: users.id, googleSub: users.googleSub }).from(users).where(or(eq(users.googleSub, p.sub), eq(users.email, email)));
    let id = existing?.id;
    if (existing && !existing.googleSub) await db.update(users).set({ googleSub: p.sub }).where(eq(users.id, existing.id));
    if (!id) {
      const username = await uniqueUsername(db, p.given_name ?? email.split('@')[0]!);
      id = await insertUser(db, { username, usernameLower: username.toLowerCase(), email, googleSub: p.sub });
    }
    res.json(await respond(id, req.headers['user-agent']));
  });

  r.get('/config', (_req, res) => res.json({ googleClientId: config.googleClientId ?? null }));

  r.get('/me', auth, async (req, res) => res.json({ user: await selfView(db, req.user!.id) }));

  r.post('/logout', auth, async (req, res) => {
    await revokeSession(db, req.user!.sessionId);
    ctx.io.in(`sess:${req.user!.sessionId}`).disconnectSockets(true);
    res.json({ ok: true });
  });

  r.post('/logout-all', auth, async (req, res) => {
    const ids = await revokeAllSessions(db, req.user!.id);
    for (const id of ids) ctx.io.in(`sess:${id}`).disconnectSockets(true);
    res.json({ ok: true, revoked: ids.length });
  });

  r.patch('/profile', auth, async (req, res) => {
    const body = profileUpdateSchema.parse(req.body);
    try {
      await db
        .update(users)
        .set({
          ...(body.username ? { username: body.username, usernameLower: body.username.toLowerCase() } : {}),
          ...(body.avatar ? { avatarUrl: body.avatar } : {}),
          updatedAt: new Date(),
        })
        .where(eq(users.id, req.user!.id));
    } catch (e) {
      if (isUnique(e)) throw new HttpError(409, 'That username is already taken', 'TAKEN');
      throw e;
    }
    res.json({ user: await selfView(db, req.user!.id) });
  });

  r.post('/password', auth, async (req, res) => {
    const body = passwordChangeSchema.parse(req.body);
    const [u] = await db.select({ hash: users.passwordHash }).from(users).where(eq(users.id, req.user!.id));
    if (!u?.hash || !(await bcrypt.compare(body.currentPassword, u.hash))) throw new HttpError(401, 'Current password is incorrect', 'BAD_CREDENTIALS');
    await db.update(users).set({ passwordHash: await bcrypt.hash(body.newPassword, config.bcryptRounds), updatedAt: new Date() }).where(eq(users.id, req.user!.id));
    // Changing the password signs out every other device.
    const ids = (await revokeAllSessions(db, req.user!.id)).filter((id) => id !== req.user!.sessionId);
    for (const id of ids) ctx.io.in(`sess:${id}`).disconnectSockets(true);
    res.json({ token: await createSession(db, config, req.user!.id, req.headers['user-agent']) });
  });

  /** Turns a guest account into a full account, keeping its stats. */
  r.post('/upgrade', auth, async (req, res) => {
    if (!req.user!.isGuest) throw new HttpError(400, 'This account is already registered');
    const body = upgradeGuestSchema.parse(req.body);
    try {
      await db
        .update(users)
        .set({ email: body.email, passwordHash: await bcrypt.hash(body.password, config.bcryptRounds), isGuest: false, updatedAt: new Date() })
        .where(eq(users.id, req.user!.id));
    } catch (e) {
      if (isUnique(e)) throw new HttpError(409, 'That email is already registered', 'TAKEN');
      throw e;
    }
    res.json({ user: await selfView(db, req.user!.id) });
  });

  void bearer;
  return r;
}
