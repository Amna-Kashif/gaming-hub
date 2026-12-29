# GameHub — REST API

Base URL: `{SERVER_URL}/api` (default `http://localhost:4000/api`). JSON in, JSON out.
Authenticated routes need `Authorization: Bearer <token>`.

Errors always look like `{ "error": "Human readable message", "code": "MACHINE_CODE" }` with a 4xx/5xx status.
Codes: `BAD_REQUEST` (400, validation — may include `field`), `UNAUTHENTICATED` (401), `BAD_CREDENTIALS` (401),
`NOT_FOUND` (404), `TAKEN` (409), `RATE_LIMITED` (429), `GOOGLE_DISABLED` (501), `SERVER_ERROR` (500).

Avatars are preset ids stored as `preset:<id>` where id ∈ fox, owl, cat, panda, robot, rocket, ghost, dragon, octopus,
unicorn, alien, tiger. Game types: `ludo`, `word-battle`, `color-clash`.

## Auth

| Method & path | Body | Response |
| --- | --- | --- |
| `POST /auth/register` | `{ username, email, password }` — username 3–20 `[A-Za-z0-9_]`, password ≥ 8 | `201 { token, user }` |
| `POST /auth/login` | `{ identifier /* email or username */, password }` | `{ token, user }` |
| `POST /auth/guest` | `{ username? }` | `201 { token, user }` (a real account with `isGuest: true`) |
| `POST /auth/google` | `{ idToken }` (Google Identity Services credential) | `{ token, user }` · `501` when `GOOGLE_CLIENT_ID` is not set |
| `GET /auth/config` | — | `{ googleClientId: string \| null }` |
| `GET /auth/me` 🔒 | — | `{ user }` |
| `POST /auth/logout` 🔒 | — | `{ ok }` — revokes this session and disconnects its sockets |
| `POST /auth/logout-all` 🔒 | — | `{ ok, revoked }` — revokes every session of the user |
| `PATCH /auth/profile` 🔒 | `{ username?, avatar? /* preset id, e.g. "owl" */ }` | `{ user }` |
| `POST /auth/password` 🔒 | `{ currentPassword, newPassword }` | `{ token }` — all other sessions are revoked; use the new token |
| `POST /auth/upgrade` 🔒 | `{ email, password }` | `{ user }` — turns a guest into a full account, keeping stats |

`user` (self view): `{ id, username, email, avatar, isGuest, hasPassword, createdAt, xp, level, totalGames, totalWins, totalLosses }`.
Tokens are opaque 256-bit random strings valid for 30 days; only their SHA-256 hash is stored.

## Catalog and public data

| Method & path | Response |
| --- | --- |
| `GET /games` | `{ games: [{ id, name, tagline, description, minPlayers, maxPlayers, duration, accent, modes, howToPlay[], defaultSettings }] }` |
| `GET /leaderboard?period=all\|weekly\|monthly&game=<type>&mode=ranked\|casual` | `{ period, game?, mode, entries: [{ rank, id, username, avatar, level, points, wins, games, winRate }] }` |
| `GET /achievements` | `{ achievements: [{ id, name, description, icon, requirements }] }` |
| `GET /health` (no `/api` prefix) | `{ ok, database, rooms, online }` |

`mode=ranked` (default) counts only public-matchmaking matches between humans and orders by points.
`mode=casual` counts every finished match (including vs AI) and orders by wins.

## Player data 🔒

| Method & path | Response |
| --- | --- |
| `GET /dashboard` | `{ user (+ xpIntoLevel, xpForNext), stats[], favoriteGame, recentAchievements[], recentMatches[], onlineFriends[], friendCount, activeRoom: { code, gameType, status } \| null, recommended: gameType[], leaderboard[], onlinePlayers }` |
| `GET /profile` | `{ user (+ xpIntoLevel, xpForNext), stats[], achievements[] (unlocked), allAchievements[], favoriteGame, matches[] }` |
| `GET /profile/:userId` | `{ user: { id, username, avatar, level, xp, totalGames, totalWins, totalLosses, online, createdAt }, stats[], achievements[], favoriteGame }` |
| `GET /matches` | `{ matches: [{ matchId, gameType, ranked, startedAt, finishedAt, result: 'win'\|'loss', placement, score, points, xp, players: [{ name, isAI, placement, you }] }] }` |

`stats[]` item: `{ gameType, gamesPlayed, wins, losses }`. Unlocked achievement: `{ id, name, description, icon, unlockedAt }`.

## Friends 🔒

| Method & path | Body | Response |
| --- | --- | --- |
| `GET /users/search?q=<2–20 chars>` | — | `{ users: [{ id, username, avatar, level, online }] }` (prefix match, excludes you) |
| `GET /users/:id` | — | `{ user }` public card |
| `GET /friends` | — | `{ friends: [{ id, username, avatar, level, online }], incoming: [{ requestId, id, username, avatar, level }], outgoing: [...] }` |
| `POST /friends/request` | `{ userId }` | `201 { status: 'pending' }` or `{ status: 'accepted' }` if they had already asked you |
| `POST /friends/requests/:requestId/accept` | — | `{ ok }` (receiver only) |
| `DELETE /friends/requests/:requestId` | — | `{ ok }` — reject (receiver) or cancel (sender) |
| `DELETE /friends/:userId` | — | `{ ok }` — remove a friend |
| `GET /players/recent` | — | `{ players: [{ id, username, avatar, level, online }] }` — humans from your recent matches |
| `GET /invites` | — | `{ invites: [{ id, roomCode, gameType, createdAt, fromId, fromName, fromAvatar }] }` — only rooms still open |
| `POST /invites/:id/decline` | — | `{ ok }` |

Accepting an invitation = `join_room` with its `roomCode` over the socket. Game invitations are sent over the socket
(`invite_friend`) and arrive as `invite_received`.

## Rate limits

Per IP: login 15 / 10 min, register 10 / h, guest 20 / h, everything else 240 / min. Sockets: 40-event burst, refilling
10 events/s; room creation 8 / min and invitations 12 / min per user.

## Additions (v2)

| Method & path | Body | Response |
| --- | --- | --- |
| `GET /games` | — | each game now has `activity: { playing, searching }` (live: connected players in running matches / players in the matchmaking queue) and the response has `online` (connected players). Never estimated. |
| `GET /challenges/today` | — | `{ day, resetsAt, challenges: [{ id, title, description, goal, xp, kind, game?, progress: 0, completed: false }] }` (public) |
| `GET /challenges` 🔒 | — | same shape with your `progress` / `completed`. Three per UTC day, same for everyone. |
| `GET /settings` 🔒 | — | `{ settings: { chatEnabled, friendRequests: 'everyone'\|'nobody', gameInvites: 'friends'\|'nobody', showOnline, favoriteGames: gameType[] } }` |
| `PATCH /settings` 🔒 | any subset of the above | `{ settings }` |
| `GET /blocks` 🔒 | — | `{ blocked: [{ id, username, avatar, createdAt }] }` |
| `POST /blocks` 🔒 | `{ userId }` | `201 { ok }` — also removes any friendship / pending request |
| `DELETE /blocks/:userId` 🔒 | — | `{ ok }` |
| `POST /reports` 🔒 | `{ userId, reason: 'abusive-chat'\|'cheating'\|'harassment'\|'inappropriate-name'\|'other', details? }` | `201 { ok }` — the server attaches the reported player's recent chat lines from your shared room. 10 reports / day. |
| `GET /friends/activity` 🔒 | — | `{ activity: [{ type: 'match', userId, username, avatar, gameType, result, at } \| { type: 'achievement', userId, username, avatar, achievement, at }] }` |

`GET /dashboard` now also returns `rating`, `winStreak` and `daily` (same shape as `/challenges`). `GET /profile` and
`GET /profile/:id` also return `rating`, `winStreak`, `bestStreak`. Blocked players are hidden from search and recent
players; `online` respects each player's `showOnline` setting; friend requests to a player with
`friendRequests: 'nobody'` or across a block answer `403`.

Daily challenge XP, rating changes, streaks and achievements are written only by the server when it records a match.
Rating moves only on ranked (public matchmaking) results.
