# GameHub — Socket.IO event reference

Realtime play uses one Socket.IO namespace (`/`) on the game server (`NEXT_PUBLIC_SERVER_URL`, default `http://localhost:4000`).
Event names live in `packages/shared/src/index.ts` (`C2S`, `S2C`); the Dart client mirrors them in `apps/mobile/lib/core/protocol.dart`.

## Connecting

```js
io(SERVER_URL, { auth: { token: '<bearer token from /api/auth/*>' }, transports: ['websocket'] })
```

* A missing, expired or revoked token fails the handshake with `connect_error` message `UNAUTHENTICATED`.
* On every (re)connection the server immediately pushes `room_state` and — if a match is running — `game_state_update`
  for the room the user is seated in. Reconnecting (new socket, page refresh, app restart) therefore restores the match
  with no extra call. `sync_room` re-requests the same push.
* A user sits in **one room at a time**. Several sockets for the same user (tabs, devices) all receive the same events.
* Logging out (`POST /api/auth/logout`) disconnects that session's sockets.

## Acknowledgements

Every client → server event takes one JSON payload and an ack callback. The ack is always:

```ts
{ ok: true, data?: any } | { ok: false, error: string /* human readable */, code: string, data?: any }
```

Error codes: `BAD_REQUEST`, `BAD_SETTINGS`, `NOT_FOUND`, `FULL`, `STARTED`, `FORBIDDEN`, `NOT_IN_ROOM`, `NOT_READY`,
`NOT_ENOUGH_PLAYERS`, `NOT_PLAYING`, `NOT_FINISHED`, `IN_GAME` (`data.code` = the room you are in), `ILLEGAL_ACTION`,
`REPLAY`, `RATE_LIMITED`, `SERVER_ERROR`.

## Client → server

| Event | Payload | Notes |
| --- | --- | --- |
| `create_room` | `{ gameType, maxPlayers: 2-4, settings?, ai?: Difficulty[], autoStart?: boolean }` | Creates a private room; caller is host. `ai` seats AI opponents (max `maxPlayers-1`). `autoStart` starts at once when enough seats are filled (Play vs AI). Ack `data: { code }`. |
| `join_room` | `{ code }` | 6 chars `A-HJ-NP-Z2-9`, case-insensitive. Lobby only. Ack `data: { code }`. |
| `leave_room` | `{}` | Lobby: frees the seat (host role moves on; empty room closes). During a match: the server plays the seat out and the leaver takes a loss. |
| `player_ready` | `{ ready: boolean }` | Host is always ready. |
| `add_ai` | `{ difficulty: 'easy'\|'medium'\|'hard' }` | Host, lobby. |
| `kick_seat` | `{ seat }` | Host, lobby. Removes an AI or a player. |
| `update_settings` | `{ settings?, maxPlayers? }` | Host, lobby. Validated by the game module; un-readies the other players. |
| `start_game` | `{}` | Host. Needs the game's minimum players and everyone ready. |
| `invite_friend` | `{ userId }` | Lobby members may invite accepted friends only. |
| `make_move` | `{ action: { type, ... }, seq }` | Generic game action (see per-game actions below). |
| `roll_dice` | `{ seq }` | Ludo shortcut for `{ type: 'roll' }`. |
| `play_card` | `{ cardId, color?, declare?, seq }` | Color Clash shortcut for `{ type: 'play', ... }`. |
| `submit_answer` | `{ text, seq }` | Word Battle shortcut for `{ type: 'answer', text }`. |
| `rematch_request` | `{}` | After a match. When every remaining human has voted a new match starts in the same room (never ranked). |
| `queue_join` | `{ gameType, players: 2-4 }` | Public matchmaking. Matches only players waiting for the same game **and** table size. |
| `queue_leave` | `{}` | |
| `sync_room` | `{}` | Re-sends `room_state` / `game_state_update` to this socket. |

`seq` is replay protection: it must be a positive integer that **strictly increases** for each action a user sends in a match
(clients use a millisecond timestamp counter so it survives a refresh). A repeated or lower `seq` is rejected with `REPLAY`.

## Server → client

| Event | Payload |
| --- | --- |
| `room_state` | `RoomView` (below). Sent on every lobby/seat/connection change. |
| `game_state_update` | `{ code, gameType, version, serverTime, view, events }` — `view` is the per-player projection (below); `events` describes what just happened (for animation/sound). |
| `game_finished` | `{ code, gameType, winnerSeat, ranking: seat[], scores: {seat: number}, rewards: {seat: { xp, points, newAchievements: string[] }} }` — sent after the result is stored. |
| `player_disconnected` | `{ code, seat, graceMs }` |
| `player_reconnected` | `{ code, seat }` |
| `room_closed` | `{ code, reason: 'left'\|'kicked'\|'empty'\|'abandoned'\|'expired' }` |
| `match_found` | `{ code, gameType }` — matchmaking succeeded; the match has already started. |
| `queue_status` | `{ queued: boolean, gameType?, players?, waiting? }` |
| `invite_received` | `{ id, roomCode, gameType, from: { id, username, avatar } }` |
| `presence_update` | `{ userId, online }` — for accepted friends. |
| `friends_changed` | `{}` — refetch `/api/friends`. |

### RoomView

```ts
{ code, gameType, status: 'lobby'|'playing'|'finished', visibility: 'private'|'public', hostId, maxPlayers,
  settings, yourSeat, rematchVotes: seat[],
  seats: [{ seat, userId|null, name, avatar: 'preset:<id>', isAI, difficulty?, ready, connected, autopilot, isHost }] }
```

`autopilot` is true while the server is temporarily playing for a disconnected human. All deadlines are absolute epoch
milliseconds on the server clock; compare with `serverTime` to correct for clock skew.

## Game views, actions and events

### Ludo (`gameType: 'ludo'`)

View:
```ts
{ game: 'ludo', settings, players: [{ seat, color: 0-3, colorName, tokens: [p,p,p,p], home }], turnSeat,
  phase: 'roll'|'move'|'finished', dice: 1-6|null, sixes, legal: tokenIndex[], deadline, winner, startedAt,
  lastMove: { seat, token, from, to, captured: [{seat, token}] } | null, version, yourSeat }
```
Token position `p`: `-1` yard · `0..50` shared track relative to the colour's start (absolute cell = `(color*13 + p) % 52`) ·
`51..55` home column · `56` home. Board coordinates are in `packages/game-engine/src/ludo.ts` (`LUDO_TRACK_COORDS` …).

Actions: `{ type: 'roll' }`, `{ type: 'move', token }` (token must be in `legal`).
Events: `game_start`, `turn{seat}`, `rolled{seat,dice}`, `moved{seat,token,from,to}`, `captured{seat,token,by}`,
`home{seat,token}`, `extra_turn{seat}`, `no_move{seat,dice}`, `three_sixes{seat}`, `timeout{seat}`, `finished{winner}`.

### Color Clash (`gameType: 'color-clash'`)

View (only **your** hand is ever included):
```ts
{ game: 'color-clash', settings, players: [{ seat, cardCount, declared }], hand: Card[], playable: cardId[],
  top: Card, color: 'coral'|'azure'|'lime'|'amber', deckCount, turnSeat, dir: 1|-1,
  phase: 'play'|'drawn'|'finished', pendingDraw, drawnCardId, vulnerable: seat|null, deadline, winner, startedAt, version, yourSeat }
Card = { id, color: 'coral'|'azure'|'lime'|'amber'|'wild', kind: 'num'|'skip'|'reverse'|'draw2'|'wild'|'wild4', value?: 0-9 }
```
Actions: `{ type: 'play', cardId, color? /* required for wilds */, declare? /* call "Last card!" */ }`, `{ type: 'draw' }`,
`{ type: 'pass' }` (after drawing a playable card), `{ type: 'declare' }` (late call), `{ type: 'catch', target: seat }`.
Events: `game_start`, `turn{seat}`, `played{seat,card,color}`, `drew{seat,count}`, `penalty_draw{seat,count}`, `skipped{seat}`,
`reversed{dir}`, `passed{seat}`, `last_card{seat}`, `caught{seat,by,count}`, `timeout{seat}`, `finished{winner}`.

### Word Battle (`gameType: 'word-battle'`)

View (the answer appears only in `reveal`, after the round):
```ts
{ game: 'word-battle', settings, round, totalRounds, phase: 'round'|'reveal'|'finished',
  challenge: { type: 'guess'|'scramble'|'missing'|'clue', category, difficulty, length, clues: string[],
               definition: string|null, scrambled: string|null, pattern: (letter|null)[] },
  roundStart, roundEnd, deadline, players: [{ seat, score, streak, answered, correct }],
  you: { answered, gained, hintsLeft, attemptsLeft } | null,
  reveal: { answer, definition, results: [{ seat, correct, gained, timeMs }] } | null,
  winner, startedAt, version, yourSeat }
```
Actions: `{ type: 'answer', text }`, `{ type: 'hint' }`.
Events: `game_start`, `round_start{round}`, `clue{index}`, `answer{seat,correct,points?}`, `hint{seat}`,
`round_end{round,answer}`, `finished{winner}`.

## Server authority

* Every action is validated by the shared engine (`packages/game-engine`): membership, turn, phase, legality.
* State lives on the server; clients only render views. Hidden information (hands, deck order, answers) never leaves the server.
* Node processes one event at a time, and each accepted action is a full state transition, so simultaneous requests are
  applied in arrival order — the loser of a race simply gets `ILLEGAL_ACTION`.
* AI seats and autopilot seats call the same `apply()` path as humans.
* Turn clocks run on the server; when one expires the engine auto-plays (roll / random legal move / draw / end round).
* Disconnect → `player_disconnected`; within the grace period (45 s) the seat just waits on its turn clock, after it the
  server plays the seat until the player returns. A match with no connected humans for 5 minutes is abandoned (no stats).
* Running matches are snapshotted to `game_snapshots` and restored when the server restarts.

## Social and room extensions (v2)

### Client → server

| Event | Payload | Notes |
| --- | --- | --- |
| `chat_send` | `{ text }` (1–200 chars) | Room members only. Text is cleaned and masked server-side. 6 messages / 10 s. Fails with `CHAT_DISABLED` if the sender turned chat off. |
| `chat_quick` | `{ id }` | Index into `QUICK_CHAT` (`packages/shared`): "Good luck!", "Nice move!", "Well played", "Oops…", "Thanks!", "So close!", "One more?", "Good game". |
| `reaction_send` | `{ emote }` | One of `clap`, `laugh`, `wow`, `think`, `sad`, `heart`. 8 / 10 s. Clients draw their own icon. |
| `end_match` | `{}` | Host of a **private** room: stops the running match, no result recorded, room returns to the lobby. |
| `return_to_lobby` | `{}` | After a match (`status: finished`): everyone still present goes back to the lobby. |
| `queue_join` | `{ gameType, players, skill?: 'any' \| 'similar' }` | `similar` only seats you with ratings within 150 (+100 per 10 s waited). Blocked players are never matched together. |

### Server → client

| Event | Payload |
| --- | --- |
| `chat_message` | `{ code, message: { id, seat, userId, name, kind: 'text'\|'quick'\|'system', text, at } }` |
| `chat_history` | `{ code, messages: ChatMessage[] }` — sent with every sync (connect / reconnect). Chat lives in memory for the life of the room only. |
| `reaction` | `{ code, seat, emote }` |
| `queue_status` | now also carries `skill` |
| `game_finished` | each reward now also has `challengesCompleted: string[]` and `ratingDelta: number` |

Messages and reactions from a player are not delivered to anyone who blocked them (or whom they blocked); text and
quick chat are not delivered to players who turned chat off. A blocked player cannot join a room you are in.
