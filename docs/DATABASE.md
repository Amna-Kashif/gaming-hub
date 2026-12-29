# GameHub — database

PostgreSQL (Neon in production). Schema and queries use **Drizzle ORM** (`packages/database`), a type-safe layer that
runs unchanged on Neon (`pg` driver) and on the embedded PGlite Postgres used for local development and tests.

* Schema: `packages/database/src/schema.ts`
* Migrations (generated SQL, committed): `packages/database/drizzle/`
* Reference data (achievements, word bank): seeded idempotently by `seedReferenceData`

```bash
npm run db:generate   # after editing schema.ts → writes a new SQL migration
npm run db:migrate    # applies pending migrations to DATABASE_URL and seeds reference data
npm run db:seed       # re-seeds reference data only
```

## Tables

| Table | Purpose | Keys & constraints |
| --- | --- | --- |
| `users` | Accounts (including guests). `password_hash` is bcrypt; `google_sub` links Google sign-in. | PK `id` (uuid). Unique: `username_lower` (case-insensitive usernames), `email`, `google_sub`. |
| `user_profiles` | Level, XP and lifetime totals. | PK/FK `user_id` → users (cascade). |
| `sessions` | Login sessions. Stores only the SHA-256 of the bearer token, plus expiry and `revoked_at`. | Unique `token_hash`; index `user_id`; FK → users (cascade). |
| `friends` | Friend requests and friendships (`pending` / `accepted`). | Unique `(requester_id, receiver_id)`; index `receiver_id`; FKs → users (cascade). |
| `game_rooms` | Rooms: code, game, host, status (`lobby`/`playing`/`finished`/`closed`), visibility, settings (jsonb). | Unique `room_code`; index `room_status`; FK `host_id` → users (cascade). |
| `room_players` | Seats in a room (humans and AI). | Unique `(room_id, seat)`; index `user_id`; FKs → game_rooms (cascade), users (cascade). |
| `game_snapshots` | **Server-only** authoritative state of a running match (hands, deck, answers) for restart recovery. | PK/FK `room_id` → game_rooms (cascade). Deleted when the match ends. |
| `matches` | One row per started match: game, status (`active`/`finished`/`abandoned`), `ranked`, winner. | Indexes `finished_at`, `game_type`; FKs `room_id` (set null), `winner_id` (set null). |
| `match_players` | Result per seat: type (human/ai), placement, score, result, leaderboard points, XP. | Unique `(match_id, seat)`; index `user_id`; FKs → matches (cascade), users (set null). |
| `achievements` | Achievement catalogue (`requirements` jsonb). | PK `id` (slug). |
| `user_achievements` | Unlocks. | PK `(user_id, achievement_id)`; FKs cascade. |
| `game_statistics` | Per-user per-game totals. | Unique `(user_id, game_type)`; FK → users (cascade). |
| `word_bank` | Word Battle content: word, definition, clues[], category, difficulty, accepted_answers[]. | Unique `word`; index `difficulty`. |
| `room_invites` | Game invitations between friends. | Index `(to_user_id, status)`; FKs → users (cascade). |

### Added in migration `0001_social_progression`

| Table / column | Purpose |
| --- | --- |
| `user_profiles.rating`, `win_streak`, `best_streak` | Elo-style skill rating (ranked results only) and win streaks. |
| `user_settings` | Privacy and preferences: chat on/off, who may send friend requests and invitations, show-online, favourite games. PK/FK `user_id` (cascade). A missing row means defaults. |
| `blocks` | Who blocked whom. PK `(blocker_id, blocked_id)`, index on `blocked_id`, FKs cascade. |
| `reports` | Player reports with reason, optional details, room code and server-captured chat evidence; `status` open/reviewed/dismissed. **Never exposed by any API.** |
| `daily_progress` | Progress per user, UTC day and challenge. PK `(user_id, day, challenge_id)`. |

Daily challenge progress, challenge XP, rating changes and streaks are all written inside the same `finalizeMatch`
transaction as the match result. Chat messages are not stored.

## Integrity and transactions

* **Account creation** inserts `users` + `user_profiles` in one transaction.
* **Finishing a match** (`apps/server/src/results.ts`) is a single transaction: it flips `matches.status` from `active`
  to `finished` with a conditional update (so a match can never be counted twice), inserts `match_players`, increments
  `user_profiles` and `game_statistics` with SQL-side arithmetic, recomputes the level and inserts new `user_achievements`.
* **Room persistence** upserts `game_rooms` and replaces its `room_players` in one transaction; writes for a room are
  serialised in order.
* All queries are parameterised by Drizzle — no string-built SQL from user input.

## What is never exposed

* `users.password_hash`, `sessions.token_hash` — never selected into API responses.
* `game_snapshots.state` — only read by the server on boot. It holds every player's hidden information.
* `word_bank` answers reach clients only inside a round's `reveal`.
* `game_rooms.room_code` of private rooms is only sent to members and to friends they invite.

## Leaderboard integrity

Points, XP, wins and achievements are written **only** by `finalizeMatch`, from a result produced by the server-side
engine. There is no API that accepts a score. Leaderboard points are awarded only for `ranked` matches — public
matchmaking games in which every seat is a human; private rooms, rematches and AI games never award points. A player
who leaves a match gets a loss and no XP.

## Restart recovery

While a match runs, its state is written (debounced, ~250 ms) to `game_snapshots`, and again on graceful shutdown.
On boot the server rebuilds every `playing` room that has a snapshot, re-arms its timers and waits for players to
reconnect; lobbies and unrecoverable rooms from the previous process are closed and their matches marked `abandoned`.
