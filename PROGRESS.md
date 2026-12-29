# GameHub — progress log

Status key: ✅ done and verified · 🟡 done, verification limited (see note) · ⛔ not done

_Last updated: 2026-12-21_

## Phase 1 — Foundation ✅

* npm-workspace monorepo: `apps/{web,server,mobile}`, `packages/{shared,validation,game-engine,database}`.
* TypeScript everywhere on the JS side; shared base tsconfig; Vitest at the root.
* Database layer: Drizzle ORM schema (14 tables), generated SQL migration `packages/database/drizzle/0000_init.sql`,
  idempotent seed for achievements and the word bank. Runs on Neon (`pg`) or embedded PGlite with the same SQL.
* Authentication: email/username + password (bcrypt), guest accounts, guest → full account upgrade, Google ID-token
  sign-in (active only when `GOOGLE_CLIENT_ID` is set), opaque session tokens (hashed at rest), logout, logout-all,
  password change revoking other sessions.
* Design system: tokens (colour, type, radius, shadow), light/dark themes, buttons, cards, modal, toasts, form fields,
  segmented control, toggle, avatar, badges, loading/empty/error states, responsive app shell.

Verified: typecheck clean; auth covered by integration tests; production builds of server and web succeed.

## Phase 2 — Core platform ✅

* Landing page (nav, hero, featured games, how to play, multiplayer, AI, CTA, footer).
* Dashboard (welcome, level/XP, totals, win rate, favourite game, players online, active-room banner, recommended
  games, recent matches, friends online, recent achievements, leaderboard preview).
* Games library and game detail pages with the three play modes.
* Friends: search, request / accept / reject / cancel, remove, live presence, recent players, game invitations.
* Rooms: create private room, join by code or link, invite friends, seats, ready state, host controls (seats, AI, kick,
  settings, start), leave, rematch.
* Profile: edit username/avatar, level, totals, per-game stats, achievements, match history. Settings: theme, sound,
  reduce motion, password, guest upgrade, sessions.
* Leaderboards: global / weekly / monthly, per game, ranked vs all matches.

Verified: integration tests (rooms, friends, invitations, leaderboard, dashboard) + Playwright + manual browser pass.

## Phase 3 — Ludo ✅

Rules engine with configurable variants, three AI levels, animated SVG board (step-by-step token movement, stacked
tokens, dice animation, turn clock, capture/turn notices, sound), online multiplayer.
Verified: 23 unit tests incl. 12 full simulated matches and a hard-vs-easy win-rate check; integration test plays a
complete match vs Hard AI through sockets and checks the stored result; played in the browser on desktop and mobile widths.

## Phase 4 — Word Battle ✅

96-word curated bank (definition, 3 clues, category, difficulty, accepted alternatives) seeded into `word_bank`; four
challenge types; timers; progressive clues; hints; streaks; reveal phase; final ranking; AI with controlled
accuracy/speed that submits real answers.
Verified: 16 unit tests incl. 25 simulated matches and an answer-leak scan of every view; integration test over
sockets; a full 6-round match played in the browser to the results screen.

## Phase 5 — Color Clash ✅

108-card original deck and card art, all special cards, optional stacking / draw-until-playable / last-card call,
catch window, reshuffle, scoring, three AI levels, animated table.
Verified: 22 unit tests incl. 15 simulated matches with card-conservation checks; integration tests for hidden hands and
a complete 4-seat match; played in the browser; two-browser private-room match in Playwright.

## Realtime multiplayer ✅

Socket.IO server with authenticated handshake, acked events, per-player views, server turn clocks, replay protection,
AI seats, matchmaking queues per game + table size, disconnect grace → autopilot → return, walk-out = loss,
abandoned-room cleanup, DB snapshots and restart recovery.
Verified: 24 integration tests using real sockets (see README "Testing"); restart recovery additionally observed in
the browser (server restarted mid-match, board restored).

## Phase 6 — Flutter Android

See the "Mobile" section at the end of this file.

## Phase 7 — Finalisation

* ✅ Security review items implemented (see README "Security summary").
* ✅ Tests: 85 Vitest tests passing, 8 Playwright tests passing (run 2026-12-21).
* ✅ Deployment configuration and docs (Neon, Railway/Render, Vercel); production server bundle smoke-tested locally
  (`node apps/server/dist/index.js` → `/health` OK); `next build` succeeds.
* ✅ Documentation: README, API, socket events, rules, database, deployment, mobile.

## Bugs found and fixed during verification

* Server crashed on first boot when the embedded DB folder did not exist → directory is now created.
* Production bundle inlined PGlite and could not find its data files → third-party packages are now external.
* Ludo "sixes in a row" counter was not reset by a non-six roll during an extra turn → fixed (+ covered by tests).
* Signing out bounced to the login form instead of the landing page → fixed (found by Playwright).
* Lobby overflowed on narrow screens; long Word Battle words wrapped onto two rows → fixed.
* Socket rate limiter is now skipped when `RATE_LIMIT=off` (test environments driving games at machine speed).

## Not verified / needs you

* 🟡 **Neon**: the schema and migrations were exercised on PGlite (real Postgres engine compiled to WASM) and through
  the `pg` driver code path only by type-check — no Neon project was available. Run `npm run db:migrate` with your
  `DATABASE_URL` once; report any error.
* 🟡 **Google Sign-In**: implemented, but not exercised end-to-end (needs your OAuth client id).
* 🟡 **Hosted deployment**: Vercel / Railway were not deployed from here (needs your accounts).
* 🟡 **Cross-network play** follows from the architecture (one public server) but was tested on localhost only.
* ⛔ Password reset emails, push notifications, chat, spectators, skill-based matchmaking, multi-instance scaling
  (see README "Known limitations").

## External configuration still required

`DATABASE_URL` (Neon) · `CORS_ORIGINS` · `NEXT_PUBLIC_SERVER_URL` · optional `GOOGLE_CLIENT_ID` · Android release keystore.

## Mobile (Phase 6 — Flutter Android) 🟡

Native Flutter app in `apps/mobile` (36 Dart files; no WebView, no game rules in Dart): splash/session restore,
onboarding, login/register/guest, dashboard, games library and detail, play vs AI / matchmaking / private rooms, lobby
with host controls and invitations, live Ludo / Color Clash / Word Battle screens, results + rematch, friends,
leaderboards, profile, settings, reconnect banner. Details: `docs/MOBILE.md`.

Verified (2026-12-21):

* `flutter analyze` — no issues. `flutter test` — 35 passed (8 integration tests skipped without a server).
* 8 Dart integration tests against a live PlayVerse server (REST, all three games, two-client lobby/invite flow,
  matchmaking, bad-token handshake) — passed.
* `flutter build apk --debug` → `apps/mobile/build/app/outputs/flutter-apk/app-debug.apk` (~175 MB).
* `flutter build appbundle` → `apps/mobile/build/app/outputs/bundle/release/app-release.aab` (~51 MB, **debug-signed** —
  not uploadable to Play until you add a release keystore, see `docs/MOBILE.md`).
* The same `lib/` was compiled for Flutter web and driven at phone size against the live server: onboarding, guest
  sign-in, dashboard, a Ludo match, a Color Clash turn, a full Word Battle match, private lobby, profile.

**Not verified:** the APK has never been installed or run on Android — no device was attached and the only emulator
cannot boot (hardware-acceleration driver missing). Back button, keyboard insets, cleartext config, emoji and font
rendering on a real device are therefore untested. Friends, Leaderboards, matchmaking UI, invite banner, rematch
button, guest-upgrade dialog and the light theme were never looked at on screen (their network paths are tested).

Not implemented on mobile: push notifications, Google Sign-In, password change UI, other players' profile screens,
system share sheet / deep links (copy-to-clipboard instead), bundled sound effects (haptics + system click only),
cell-by-cell Ludo token animation (straight-line tween), Keystore token storage (SharedPreferences is used).


---

## Round 2 — GameHub rebrand and feature upgrade (2026-12-21)

### Brand ✅
* Product renamed to **GameHub**, tagline "Good Games. Great Company." The brief used three spellings (GAMEhub, GAMEHUB,
  GAMEORA); the explicit instruction "replace PlayVerse with GAMEHUB" was followed. The name is a single constant
  (`BRAND` in `packages/shared`), so switching to another spelling is a one-line change plus the Android app label.
* Audit found 13 user-facing "PlayVerse" strings on the web (titles, metadata, logo, footer, auth copy, error text) —
  all replaced; a Playwright test asserts the old name no longer appears on the landing page.
* Not renamed on purpose (never shown to users): repo folder, `@playverse/*` package scope, localStorage keys,
  Android `applicationId`.

### Visual system ✅ (web)
New tokens (ivory / forest / dusty blue / mustard / beige / charcoal; the original terracotta and wood were replaced on request), Fraunces + DM Sans, redesigned buttons, cards,
inputs, modals, toasts, skeletons; new logo mark; all three covers, the hero table illustration, card faces, card back,
Ludo palette and 12 avatar emblems redrawn as original SVG. No gradients-as-decoration, glows, glass or emoji icons.
Desktop uses a top navigation bar; phones use a compact header and bottom tab bar.
Verified in the browser: landing (desktop + phone width), sign-in, dashboard, games library, game detail, lobby,
Color Clash table with chat open, Ludo board, settings — light and dark.

### New features ✅ (server + web)
* Room chat, quick chat, reactions; word filter, per-user rate limits, chat on/off preference.
* Block (hides search, stops requests/invites/chat/room joins, removes friendship) and report (stored with evidence).
* Privacy settings, favourites, notification preferences, turn alerts (sound, tab title, optional system notification).
* Skill rating and optional similar-skill matchmaking; live activity counts per game.
* Daily challenges (3 per UTC day), win streaks, achievements renamed/added to match the brief (13 total).
* Friends activity feed; profile shows rating, streaks, friends and a recent-activity timeline.
* Host "End match" for private rooms; "Back to lobby" after a match alongside Rematch.
* Search + favourites filter + "Jump back in" in the library; skeleton loaders; offline state with retry.

Verified: 98 Vitest tests (61 engine + 37 server) and 8 Playwright tests pass; `next build` and server typecheck clean.
Chat, quick chat, a reaction, host end-match and the turn-alert tab title were also exercised by hand in the browser.

### Not done / not verified in this round
* ⛔ Testimonials section — omitted because no genuine testimonials exist.
* ⛔ Moderator console for reports; persistent chat history; spectators.
* 🟡 System (browser) notifications: implemented behind a permission prompt, not exercised end-to-end.
* 🟡 Friends activity, block/report dialogs and the profile timeline were covered by API tests but only the pages'
  empty states were seen on screen (the test account had no friends).
* 🟡 Neon, Google Sign-In and hosted deployment remain unverified exactly as in round 1.

### Mobile (Flutter) — round 2 🟡
Rebranded to GameHub (app label, splash, onboarding, logo, launcher icons, copy) with the new light/dark theme, emblem
avatars and repainted cover art. Added: chat sheet with quick lines and reactions, turn alerts, similar-skill
matchmaking, daily challenges, favourites/search/recently played, live activity, friends activity, block/report,
blocked list, privacy and notification settings, host End match, Back to lobby, v2 rewards, skeleton/empty/offline states.

Verified: `flutter analyze` clean; `flutter test` 55 passed (13 integration tests skipped without a server); the 13
integration tests passed against a live local server; debug APK and (debug-signed) AAB built. A web build of the same
code was viewed at phone size in light and dark for onboarding, sign-in, dashboard, library, lobby, chat and all three games.

Not verified: **the app has still never run on an Android device or emulator.** Friends tab, Leaderboards tab, results
overlay, turn banner, matchmaking searching state, avatar picker and offline screen were not viewed on screen.
Not implemented: adaptive launcher icon, system share sheet / deep links, push notifications, other players' profile
screens, password change, Google Sign-In. Details in `docs/MOBILE.md`.

## Realistic table-top look (round 3) ✅
Cartoon covers were replaced by rendered artwork: felt tables, paper and maple grain from SVG noise filters, thickness edges,
bevels and contact shadows (`apps/web/src/components/brand.tsx`). The same pieces are used in the games: a printed Ludo board in a
frame with glossy pawns and a shaded die; Color Clash cards with paper grain on felt; Word Battle maple letter tiles on felt.
No stock images are used. Verified: web typecheck, 8 Playwright tests (`E2E_WEB_PORT=3100 npx playwright test` when port 3000
is taken by another project), and the three games played by hand at desktop and phone width.
The Flutter app got the same look (`apps/mobile/lib/widgets/table_art.dart`): analyze clean, 55 tests pass, and Ludo, Color Clash and Word Battle were played by hand in a Flutter web build of the same code against the live server. Not verified: a real Android device or emulator (none available), and real-font text in the earlier widget-test render.
