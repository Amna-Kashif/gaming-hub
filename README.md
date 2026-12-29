# GameHub

**Good Games. Great Company.** — a cross-platform casual gaming platform: play **Ludo**, **Word Battle** and
**Color Clash** with friends in private rooms, with strangers through public matchmaking, or against AI opponents with
three difficulty levels. One authoritative real-time server runs every match for the web app and the Android app.

```
playverse/
├─ apps/
│  ├─ web/        Next.js 16 (App Router) · TypeScript · Tailwind CSS 4 · Motion · Lucide
│  ├─ server/     Node.js · Express REST API · Socket.IO realtime server (authoritative)
│  └─ mobile/     Flutter (Dart) Android app — native widgets, same server
├─ packages/
│  ├─ game-engine/  Pure TypeScript rules, AI and per-player views for all three games
│  ├─ database/     Drizzle ORM schema, SQL migrations, seed data (Neon PostgreSQL / embedded PGlite)
│  ├─ validation/   Zod request contracts shared by server and web
│  └─ shared/       Event names, catalog, constants, DTO types
└─ docs/          API · socket events · database · rules · deployment · mobile
```

> **Naming.** The product is **GameHub** (formerly the working name "PlayVerse"). The display name lives in one place —
> `BRAND` in `packages/shared/src/index.ts` — and is used by the web app's titles, metadata, logo and copy. Internal
> identifiers that users never see were deliberately left alone: the repo folder, the `@playverse/*` npm scope,
> localStorage keys and the Android `applicationId`.

## What is in the product

* **Games:** Ludo, Word Battle, Color Clash — online, private rooms, vs AI (easy / medium / hard), reconnection, rematch.
* **Social:** friends (search, requests, presence, activity feed, recent players), invitations, block and report,
  room chat with quick lines and reactions, chat moderation and rate limits, privacy settings.
* **Matchmaking:** queues per game and table size, optional similar-skill matching on an Elo-style rating, blocked
  players never paired. Activity numbers in the library are live server counts, never estimates.
* **Progression:** XP and levels, 13 achievements, win streaks, three daily challenges, global / weekly / monthly and
  per-game leaderboards — all written by the server from results it computed itself. Nothing can be bought.
* **Experience:** light and dark themes, sound and reduced-motion controls, notification preferences and turn alerts,
  skeleton loaders, empty and offline states, confirmation dialogs, toasts, search, favorites, recently played.

## Design system

Warm ivory `#F4F0E8`, deep forest green `#24372E`, dusty blue `#3F6C8C`, mustard `#D2A84C`, soft beige
`#D9D0BD`, charcoal `#242824`; headings in Fraunces, interface text in DM Sans. Tokens are CSS variables in
`apps/web/src/app/globals.css` (light + dark) and mirrored in the Flutter theme. All game artwork, card faces, the logo
and the avatar emblems are original and drawn in code (SVG / CustomPainter).

## Architecture in one minute

* **Server authority.** Clients never decide anything. They send intents (`roll`, `move`, `play`, `answer`); the server
  validates membership, turn, phase and legality with `packages/game-engine`, updates state and pushes each player a
  **view** containing only what that player may see. Hands, deck order and answers never leave the server.
* **One engine, every client.** A game is a `GameModule` (create / apply / view / deadline / timeout / result / ai).
  Web and Flutter render views; neither contains game rules. Adding a game = implement the module, register it in
  `createGameRegistry`, add a catalog entry and one board component per client.
* **AI on the server.** AI seats are driven by the room loop and go through the same `apply()` as humans, with
  per-difficulty strategies and thinking delays. No external AI API is needed.
* **Resilience.** Sessions are bearer tokens; a reconnecting socket is put straight back into its room. Disconnected
  players get a grace period, then autopilot until they return. Running matches are snapshotted to Postgres and restored
  after a server restart.
* **Modular monolith.** One Node process serves REST and Socket.IO; Next.js is deployed separately (Vercel cannot hold
  WebSockets). See `docs/DEPLOYMENT.md`.

## Quick start (no accounts or credentials needed)

Requirements: Node 20+ and npm. (Flutter 3.x + Android SDK only for the mobile app.)

```bash
cd playverse
npm install
npm run dev:server     # http://localhost:4000 — embedded Postgres, migrations + seed applied automatically
npm run dev:web        # http://localhost:3000   (second terminal)
```

Open http://localhost:3000, click **Play Now** (instant guest account) and start a match against the AI. To try real
multiplayer on one machine, open a second browser profile / private window, create a private room in one and join with
the code in the other.

Without `DATABASE_URL` the server uses an embedded Postgres (PGlite) stored in `apps/server/.data/` — the same SQL
schema and migrations as production, convenient for development and used by the automated tests.

### Using Neon

```bash
cp .env.example .env          # set DATABASE_URL to your Neon pooled connection string
npm run db:migrate            # creates the schema and seeds achievements + the word bank
npm run dev:server
```

Environment variables are documented in `.env.example`. External configuration you must supply yourself:

| What | Needed for | Where |
| --- | --- | --- |
| `DATABASE_URL` (Neon) | Production database | `.env` / server host |
| `CORS_ORIGINS` | Allowing your deployed web origin | server host |
| `NEXT_PUBLIC_SERVER_URL` | Pointing the web app at the server | `apps/web/.env.local` / Vercel |
| `GOOGLE_CLIENT_ID` | Google Sign-In (optional; hidden when unset) | server host |
| Android keystore | Signed release APK/AAB | see `docs/MOBILE.md` |

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev:server` / `npm run dev:web` | Development servers |
| `npm test` | Vitest: engine unit tests + server/multiplayer integration tests |
| `npm run e2e -w @playverse/web` | Playwright browser tests (starts both servers if they are not running) |
| `npm run typecheck` | Type-checks engine, database and server (`npm run typecheck -w @playverse/web` for the web app) |
| `npm run build:server` / `npm run build:web` | Production builds |
| `npm run db:generate` / `db:migrate` / `db:seed` | Database migrations and reference data |

## Testing

| Suite | Scope | Count |
| --- | --- | --- |
| `packages/game-engine/test` | Ludo (dice, movement, safe cells, captures, blocks, winning, AI), Color Clash (deck, dealing, legality, every special card, stacking, last-card call, hidden information, AI), Word Battle (validation, accepted answers, scoring, timers, round transitions, hints, answer secrecy, AI accuracy/speed) — including full simulated matches at every difficulty | 61 |
| `apps/server/test` | Auth, sessions and revocation, rooms, host controls, invalid codes, turn validation, replay protection, simultaneous actions, private-room isolation, hidden hands/answers over the wire, disconnect/reconnect, autopilot, walk-outs, **server-restart recovery**, complete matches vs AI, matchmaking, leaderboard, friends and invitations, CORS  Plus chat, moderation, blocking, reports, privacy settings, host end-match, return to lobby, daily challenges, rating maths, skill-aware matchmaking and live activity counts | 37 |
| `apps/web/e2e` | Landing, form validation, auth guard, register → dashboard → sign out, each game started and played in a real browser, **two browsers in one private room exchanging chat**, refresh-restore, mobile viewport | 8 |
| `apps/mobile/test` | See `docs/MOBILE.md` | — |

The integration tests start the real server on a random port with an in-memory Postgres and talk to it with
`socket.io-client`, exactly like a browser.

## Documentation

* [`docs/API.md`](docs/API.md) — REST endpoints
* [`docs/SOCKET_EVENTS.md`](docs/SOCKET_EVENTS.md) — realtime protocol, views, actions
* [`docs/RULES.md`](docs/RULES.md) — exact rules, settings and AI behaviour per game
* [`docs/DATABASE.md`](docs/DATABASE.md) — schema, constraints, integrity, restart recovery
* [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md) — Neon, Railway/Render, Vercel, Google Sign-In
* [`docs/MOBILE.md`](docs/MOBILE.md) — Flutter app, APK / AAB builds
* [`PROGRESS.md`](PROGRESS.md) — what is done, what was verified, what is left

## Security summary

bcrypt password hashes · opaque 256-bit session tokens stored only as SHA-256, with expiry and revocation (logout,
logout-all, password change) · Zod validation on every REST body and socket payload · parameterised SQL (Drizzle) ·
Helmet headers · CORS allow-list for HTTP and sockets · per-IP REST rate limits and per-socket token bucket ·
room-creation and invitation throttles · socket authentication in the handshake · room-membership checks on every
room/game event · server-side move validation · per-player action sequence numbers against replays · constant-time-ish
login (dummy hash compare for unknown users) · leaderboard points only from server-recorded public matches.

## Known limitations and future improvements

* **Single game-server instance.** Rooms live in one process (snapshotted to Postgres). Scaling out needs the Socket.IO
  Redis adapter, sticky sessions and a shared room store.
* **Moderation is basic:** a small word filter, rate limits, block and report. Reports are stored (with server-captured
  chat lines) in the `reports` table; there is no moderator console yet.
* **Chat is not persisted** — it lives in memory for the life of a room.
* **No password reset / email verification** (needs an email provider). Guests can upgrade to a full account.
* **Google Sign-In** is implemented on the server and web but needs your OAuth client id; it is not wired in the mobile app.
* **Push notifications** for invitations are not configured (needs Firebase). Invitations arrive in-app while connected.
* **No spectators**; avatars are 12 original emblems (no uploads).
* **Word bank** has 96 curated English words; it lives in the `word_bank` table and can be extended without a deploy.
* **Sound effects** are synthesised in the browser (no audio assets).
* Ludo ends when the first player finishes (others are ranked by progress); "play to the end" is a possible setting.
* Rate limits are in-memory per instance.
