import { cpSync } from 'node:fs';
import { defineConfig } from 'tsup';

export default defineConfig({
  entry: ['src/index.ts'],
  format: ['esm'],
  target: 'node20',
  clean: true,
  // Workspace packages ship as TypeScript source, so bundle them into the server build.
  noExternal: [/^@playverse\//],
  // Their third-party dependencies stay external and are loaded from node_modules at runtime
  // (PGlite ships WASM/data files that must not be bundled).
  external: [/^@electric-sql\//, /^drizzle-orm/, /^pg$/, /^zod$/, /^dotenv/],
  onSuccess: async () => {
    cpSync('../../packages/database/drizzle', 'dist/drizzle', { recursive: true });
  },
});
