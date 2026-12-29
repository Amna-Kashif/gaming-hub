import 'dotenv/config';
import path from 'node:path';
import dotenv from 'dotenv';
import { createDb, seedReferenceData } from './index';

dotenv.config({ path: path.resolve(process.cwd(), '../../.env') });

const cmd = process.argv[2];
const url = process.env.DATABASE_URL;
if (!url) {
  console.error('DATABASE_URL is not set. Add your Neon connection string to .env (see .env.example).');
  process.exit(1);
}
const handle = await createDb({ url });
try {
  if (cmd === 'migrate') {
    await handle.migrate();
    await seedReferenceData(handle.db);
    console.log('Migrations applied and reference data seeded.');
  } else if (cmd === 'seed') {
    await seedReferenceData(handle.db);
    console.log('Reference data seeded.');
  } else {
    console.error('Usage: cli.ts migrate|seed');
    process.exitCode = 1;
  }
} finally {
  await handle.close();
}
