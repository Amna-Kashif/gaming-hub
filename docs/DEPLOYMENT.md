# GameHub — deployment

Three pieces, deployed separately:

| Piece | Where | Why |
| --- | --- | --- |
| PostgreSQL | **Neon** | Managed Postgres. |
| Game server (`apps/server`) — REST + Socket.IO | **Railway / Render / Fly** (any always-on Node host) | Socket.IO needs a long-lived process; Vercel serverless functions cannot hold WebSocket connections. |
| Web app (`apps/web`) — Next.js | **Vercel** | Static/SSR front end that talks to the game server from the browser. |

The Android app talks to the same game server (see `docs/MOBILE.md`).

## 1. Neon

1. Create a project at neon.tech and copy the **pooled** connection string (`…-pooler…?sslmode=require`).
2. Locally, put it in `.env` as `DATABASE_URL` and run:
   ```bash
   npm install
   npm run db:migrate     # applies packages/database/drizzle/*.sql and seeds achievements + word bank
   ```
   Re-run `npm run db:migrate` whenever a deploy contains new migrations (or set `AUTO_MIGRATE=true` on the server).

## 2. Game server (Railway shown; Render is equivalent)

* **Root directory:** repository root (it is an npm workspace).
* **Build command:** `npm ci && npm run build:server`
* **Start command:** `node apps/server/dist/index.js`
* **Health check path:** `/health`
* **Instances:** run **one** instance. Rooms live in process memory (with DB snapshots for restarts); horizontal scaling
  would need sticky sessions plus a shared room store — see "Known limitations" in the README.

Environment variables:

| Variable | Value |
| --- | --- |
| `DATABASE_URL` | Neon pooled connection string |
| `CORS_ORIGINS` | Your web origin(s), comma separated, e.g. `https://gamehub.vercel.app` |
| `PORT` | Provided by the host (Railway/Render set it automatically) |
| `GOOGLE_CLIENT_ID` | Optional — enables Google Sign-In |
| `AUTO_MIGRATE` | Optional `true` to migrate on boot |

The build bundles the workspace packages into `apps/server/dist/index.js` and copies the SQL migrations to
`apps/server/dist/drizzle`.

Render: create a *Web Service*, same build/start commands, set the health check to `/health`, plan with no idle sleep
(a sleeping instance drops live matches — they are restored from snapshots when it wakes, but players must reconnect).

## 3. Web app (Vercel)

* **Root directory:** `apps/web`
* **Framework preset:** Next.js (build `next build`; install runs at the repo root because of workspaces — enable
  "Include files outside the root directory").
* **Environment variable:** `NEXT_PUBLIC_SERVER_URL=https://<your-game-server-host>` (no trailing slash).

After the first deploy add the Vercel URL to the server's `CORS_ORIGINS` and redeploy the server.

## 4. Google Sign-In (optional)

1. Google Cloud Console → APIs & Services → Credentials → *OAuth client ID* → **Web application**.
2. Authorized JavaScript origins: your web URL(s) (and `http://localhost:3000` for development).
3. Set `GOOGLE_CLIENT_ID` on the game server. The web app reads it from `GET /api/auth/config` and only then shows the
   Google button; the server verifies the ID token's signature and audience.

Without it, `POST /api/auth/google` answers `501` and the button stays hidden.

## 5. Production checklist

* `DATABASE_URL` set (the embedded PGlite fallback is for development only — the server logs a warning when it is used).
* `CORS_ORIGINS` lists only your real origins (no `*`).
* HTTPS on both hosts (tokens travel in the `Authorization` header and the socket handshake).
* The server sits behind one proxy hop (`trust proxy` is set to 1 for correct rate-limit IPs).
* `npm test` passes before deploying.
