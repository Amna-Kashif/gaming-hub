import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { WORD_BANK } from '@playverse/game-engine';
import * as schema from './schema';
import { ACHIEVEMENTS } from './achievements';

export * from './schema';
export * from './achievements';
export { schema };
export * from 'drizzle-orm';

export type Db = NodePgDatabase<typeof schema>;
export type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

export interface DbHandle {
  db: Db;
  driver: 'postgres' | 'pglite';
  migrate(): Promise<void>;
  close(): Promise<void>;
}

const here = path.dirname(fileURLToPath(import.meta.url));
// Source layout: packages/database/drizzle. Bundled server build: dist/drizzle next to index.js.
export const MIGRATIONS_DIR =
  process.env.PLAYVERSE_MIGRATIONS_DIR ?? [path.resolve(here, '../drizzle'), path.resolve(here, 'drizzle')].find((p) => fs.existsSync(path.join(p, 'meta'))) ?? path.resolve(here, '../drizzle');

/**
 * Connects to Postgres (Neon) when `url` is given. Without a URL it runs an embedded
 * Postgres (PGlite) — on disk at `dataDir`, or in memory for tests.
 */
export async function createDb(opts: { url?: string; dataDir?: string } = {}): Promise<DbHandle> {
  if (opts.url) {
    const { default: pg } = await import('pg');
    const { drizzle } = await import('drizzle-orm/node-postgres');
    const { migrate } = await import('drizzle-orm/node-postgres/migrator');
    const local = /localhost|127\.0\.0\.1/.test(opts.url);
    const pool = new pg.Pool({ connectionString: opts.url, max: 10, ssl: local ? undefined : { rejectUnauthorized: true } });
    const db = drizzle(pool, { schema });
    return { db, driver: 'postgres', migrate: () => migrate(db, { migrationsFolder: MIGRATIONS_DIR }), close: () => pool.end() };
  }
  const { PGlite } = await import('@electric-sql/pglite');
  const { drizzle } = await import('drizzle-orm/pglite');
  const { migrate } = await import('drizzle-orm/pglite/migrator');
  if (opts.dataDir) fs.mkdirSync(opts.dataDir, { recursive: true });
  const client = new PGlite(opts.dataDir);
  const db = drizzle(client, { schema });
  return {
    db: db as unknown as Db,
    driver: 'pglite',
    migrate: () => migrate(db, { migrationsFolder: MIGRATIONS_DIR }),
    close: () => client.close(),
  };
}

/** Idempotent reference data: achievements and the curated word bank. */
export async function seedReferenceData(db: Db): Promise<void> {
  for (const a of ACHIEVEMENTS) {
    await db
      .insert(schema.achievements)
      .values(a)
      .onConflictDoUpdate({ target: schema.achievements.id, set: { name: a.name, description: a.description, icon: a.icon, requirements: a.requirements } });
  }
  const [{ n }] = (await db.select({ n: sql<number>`count(*)::int` }).from(schema.wordBank)) as [{ n: number }];
  if (n < WORD_BANK.length) {
    await db
      .insert(schema.wordBank)
      .values(WORD_BANK.map((w) => ({ word: w.word, definition: w.definition, clues: w.clues, category: w.category, difficulty: w.difficulty, acceptedAnswers: w.accepted })))
      .onConflictDoNothing({ target: schema.wordBank.word });
  }
}
