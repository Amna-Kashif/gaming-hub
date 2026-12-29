import { LIMITS } from '@playverse/shared';

export interface Config {
  port: number;
  databaseUrl?: string;
  /** PGlite data directory used when DATABASE_URL is not set. `undefined` = in-memory. */
  dataDir?: string;
  corsOrigins: string[];
  googleClientId?: string;
  bcryptRounds: number;
  sessionDays: number;
  rateLimit: boolean;
  autoMigrate: boolean;
  /** Multiplier applied to AI thinking delays (tests use a tiny value). */
  aiDelayScale: number;
  timings: { reconnectGraceMs: number; lobbyDisconnectMs: number; abandonMs: number; finishedTtlMs: number };
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const databaseUrl = env.DATABASE_URL?.trim() || undefined;
  return {
    port: Number(env.PORT ?? 4000),
    databaseUrl,
    dataDir: env.PGLITE_DATA_DIR ?? './.data/pglite',
    corsOrigins: (env.CORS_ORIGINS ?? 'http://localhost:3000').split(',').map((s) => s.trim()).filter(Boolean),
    googleClientId: env.GOOGLE_CLIENT_ID?.trim() || undefined,
    bcryptRounds: Number(env.BCRYPT_ROUNDS ?? 11),
    sessionDays: Number(env.SESSION_DAYS ?? 30),
    rateLimit: env.RATE_LIMIT !== 'off',
    autoMigrate: env.AUTO_MIGRATE ? env.AUTO_MIGRATE === 'true' : !databaseUrl,
    aiDelayScale: Number(env.AI_DELAY_SCALE ?? 1),
    timings: {
      reconnectGraceMs: LIMITS.RECONNECT_GRACE_MS,
      lobbyDisconnectMs: LIMITS.LOBBY_DISCONNECT_MS,
      abandonMs: LIMITS.ABANDON_MS,
      finishedTtlMs: LIMITS.FINISHED_ROOM_TTL_MS,
    },
  };
}
