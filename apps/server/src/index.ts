import path from 'node:path';
import dotenv from 'dotenv';
import { createDb, seedReferenceData, wordBank } from '@playverse/database';
import { createGameRegistry } from '@playverse/game-engine';
import { createApp } from './app';
import { loadConfig } from './config';

dotenv.config();
dotenv.config({ path: path.resolve(process.cwd(), '../../.env') });

const config = loadConfig();
const handle = await createDb({ url: config.databaseUrl, dataDir: config.dataDir });
if (handle.driver === 'pglite') {
  console.warn('DATABASE_URL is not set — using embedded PGlite at', config.dataDir, '(development only; set DATABASE_URL to your Neon database for production).');
}
if (config.autoMigrate) {
  await handle.migrate();
  await seedReferenceData(handle.db);
}

// Word Battle plays from the word_bank table so the bank can be curated without a deploy.
const words = await handle.db.select().from(wordBank);
const games = createGameRegistry(
  words.length >= 24
    ? { wordBank: words.map((w) => ({ word: w.word, definition: w.definition, clues: w.clues, category: w.category, difficulty: w.difficulty, accepted: w.acceptedAnswers })) }
    : {},
);

const server = createApp(config, handle, games);
const restored = await server.ctx.rooms.restore();
const port = await server.listen();
console.log(`GameHub server listening on :${port} (${handle.driver}; ${words.length} words; ${restored} match(es) restored)`);

let closing = false;
async function shutdown() {
  if (closing) return;
  closing = true;
  console.log('Shutting down — saving running matches…');
  await server.close().catch(console.error);
  await handle.close().catch(console.error);
  process.exit(0);
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
