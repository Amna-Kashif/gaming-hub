import http from 'node:http';
import cors from 'cors';
import express, { type NextFunction, type Request, type Response } from 'express';
import rateLimit from 'express-rate-limit';
import helmet from 'helmet';
import { Server } from 'socket.io';
import type { DbHandle } from '@playverse/database';
import type { GameModule } from '@playverse/game-engine';
import type { GameType } from '@playverse/shared';
import { z } from '@playverse/validation';
import { HttpError } from './auth';
import type { Config } from './config';
import type { Ctx } from './context';
import { Presence } from './realtime/presence';
import { RoomManager } from './realtime/roomManager';
import { attachSockets } from './realtime/socket';
import { authRoutes } from './routes/auth';
import { dataRoutes } from './routes/data';
import { extraRoutes, getSettings, loadSocial } from './routes/extras';
import { areFriends, socialRoutes } from './routes/social';

export function createApp(config: Config, handle: DbHandle, games: Record<GameType, GameModule>) {
  const app = express();
  const server = http.createServer(app);
  // Browsers must come from an allowed origin; native apps send no Origin header.
  const origin: cors.CorsOptions['origin'] = (o, cb) => cb(null, !o || config.corsOrigins.includes(o) || config.corsOrigins.includes('*'));
  const io = new Server(server, { cors: { origin, credentials: false }, maxHttpBufferSize: 16 * 1024, pingInterval: 20_000, pingTimeout: 20_000 });
  const presence = new Presence();
  const rooms = new RoomManager({ db: handle.db, io, games, config, isOnline: (id) => presence.isOnline(id), areFriends: (a, b) => areFriends(handle.db, a, b),
    loadSocial: (id) => loadSocial(handle.db, id),
    invitesAllowed: async (id) => (await getSettings(handle.db, id)).gameInvites === 'friends',
  });
  const ctx: Ctx = { db: handle.db, config, io, games, rooms, presence };

  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(helmet());
  app.use(cors({ origin, allowedHeaders: ['Content-Type', 'Authorization'], methods: ['GET', 'POST', 'PATCH', 'DELETE'] }));
  app.use(express.json({ limit: '16kb' }));

  const limiter = (max: number, windowMs: number) =>
    config.rateLimit
      ? rateLimit({ windowMs, limit: max, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many requests — please slow down', code: 'RATE_LIMITED' } })
      : (_req: Request, _res: Response, next: NextFunction) => next();

  app.get('/health', (_req, res) => res.json({ ok: true, database: handle.driver, rooms: rooms.roomCount, online: presence.onlineCount }));
  app.use('/api/auth/login', limiter(15, 10 * 60_000));
  app.use('/api/auth/register', limiter(10, 60 * 60_000));
  app.use('/api/auth/guest', limiter(20, 60 * 60_000));
  app.use('/api', limiter(240, 60_000));
  app.use('/api/auth', authRoutes(ctx));
  app.use('/api', dataRoutes(ctx));
  app.use('/api', extraRoutes(ctx));
  app.use('/api', socialRoutes(ctx));
  app.use('/api', (_req, res) => res.status(404).json({ error: 'Not found', code: 'NOT_FOUND' }));

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof z.ZodError) return res.status(400).json({ error: err.issues[0]?.message ?? 'Invalid request', code: 'BAD_REQUEST', field: err.issues[0]?.path.join('.') });
    if (err instanceof HttpError) return res.status(err.status).json({ error: err.message, code: err.code });
    if ((err as { type?: string })?.type === 'entity.parse.failed') return res.status(400).json({ error: 'Malformed JSON', code: 'BAD_REQUEST' });
    if ((err as { type?: string })?.type === 'entity.too.large') return res.status(413).json({ error: 'Request too large', code: 'BAD_REQUEST' });
    console.error(err);
    res.status(500).json({ error: 'Something went wrong on our side', code: 'SERVER_ERROR' });
  });

  attachSockets(ctx);

  return {
    app, server, io, ctx,
    listen: (port = config.port) => new Promise<number>((resolve) => server.listen(port, () => resolve((server.address() as { port: number }).port))),
    async close() {
      rooms.dispose();
      rooms.snapshotAll();
      await rooms.flush();
      await new Promise<void>((resolve) => io.close(() => resolve()));
    },
  };
}
