# GameHub — Android app (Flutter)

Native Flutter client in `apps/mobile` (Flutter 3.44 / Dart 3.12, Android only) for **GameHub** —
"Good Games. Great Company." It is a thin client: the server is authoritative, the app renders the per-player
`view` from `game_state_update` and sends actions. **No game rules are implemented in Dart** — legal moves come
from the view (`legal`, `playable`, `you.attemptsLeft`, …) and anything else is rejected by the server's ack.

Contract documents: [`API.md`](API.md) (REST) and [`SOCKET_EVENTS.md`](SOCKET_EVENTS.md) (Socket.IO).

## Branding

The product was renamed from PlayVerse to GameHub. Everything a user can see says GameHub: the Android app label,
splash, onboarding, app bar logo, about text, `MaterialApp.title`, invite text, error messages.

Kept on purpose (not user-visible, and changing them would break installs or is out of scope):

* Android `applicationId` / namespace / Kotlin package `com.playverse.playverse`.
* The Dart package name `playverse` (`package:playverse/...` imports).
* SharedPreferences keys (`pv.token`, `pv.theme`, …) — renaming them would sign existing users out.
* The `PLAYVERSE_SERVER` environment variable of the integration tests.

**Logo.** `GhMark` (`lib/widgets/brand.dart`) is drawn with a `CustomPainter`: a forest-green rounded square
holding four rounded pips 2×2, three ivory and the top-right one mustard. `GhLogo` puts the `GAMEHUB`
wordmark next to it in the heading font. The launcher icons (`android/app/src/main/res/mipmap-*/ic_launcher.png`)
are rendered from the same painter by `flutter test tool/generate_launcher_icon.dart`. They are legacy square
PNGs; there is no adaptive-icon (`mipmap-anydpi-v26`) variant yet.

## Design system

`lib/core/theme.dart` holds the tokens (`Gh`, `GhColors`) and `buildGhTheme`. The look is a warm
board-game café: calm surfaces, 1px borders, soft low shadows, no gradients, glows, glass or emoji.

| Token | Light (default) | Dark |
| --- | --- | --- |
| background / surface / raised | `#F4F0E8` / `#FBF8F2` / `#ECE6D9` | `#141C17` / `#1C2620` / `#26332B` |
| border / text / muted | `#D9D0BD` / `#242824` / `#6B6F64` | `#34453A` / `#F1ECE1` / `#A4AD9F` |
| primary / on-primary | `#24372E` / `#F4F0E8` | `#A9C7B0` / `#17201A` |
| accent (dusty blue) | `#3F6C8C`; `#2F5673` for text and for fills carrying white text | `#8FB6D1` |
| success / danger / highlight | `#3F7A56` / `#B5533C` / `#9A6A2F` | `#7DB08C` / `#D9826A` / `#D9A860` |

Game pieces are the same in both themes — Ludo red `#B8543A`, green `#3F7A56`, yellow `#D9A441`, blue
`#3F6C8C`; Color Clash coral `#C2573F`, azure `#3B6E8F`, lime `#5E8C4A`, amber `#D9A036`, wild `#242824`.
Typography: Fraunces 600 for headings, DM Sans for everything else (`google_fonts`). Radii: 12 controls,
16 cards, 24 sheets and dialogs. Buttons are rounded rectangles, at least 48dp tall.

* **Avatars** are no longer emoji. The 12 preset ids are unchanged; each is drawn as an emblem (Pawn, Die, Star,
  Crown, Rook, Arrow, Moon, Flame, Wave, Diamond, Leaf, Sun) in a tinted circle with a matching ring. Pawn, Crown
  and Rook are painted; the rest are Material icons.
* **Reactions** (`clap, laugh, wow, think, sad, heart`) are Material icons, not emoji.
* **Cover art** (`GameCover`) is painted: a Ludo board with a die, ivory letter tiles on forest green, a fan of
  four cards. The same painters are used at thumbnail size.
* **Motion** is short and optional: "Reduce motion" (and the system setting) turns off page transitions, token /
  card animation, skeleton pulsing and the reaction pop.

## Architecture

```
lib/
  main.dart                 bootstrap: SharedPreferences → AppServices → runApp → restore session
  app.dart                  AppServices (object graph), MaterialApp, AppGate, global listeners
  core/
    config.dart             SERVER_URL (--dart-define), api/socket base URLs
    protocol.dart           Brand, C2S / S2C event names, game types, avatar labels, quick chat, reactions,
                            report reasons, level curve (mirror of packages/shared)
    api_client.dart         REST client (package:http) + ApiException
    socket_service.dart     the single Socket.IO connection: connect(token), emit → Future<Ack>, event stream, status
    ludo_board.dart         Ludo coordinate tables (presentation only; mirror of game-engine/ludo.ts)
    theme.dart              tokens (Gh, GhColors) and the Material 3 ThemeData (light / dark)
    models/                 json helpers, REST models (incl. challenges, settings, blocks, friends activity),
                            RoomView / GameUpdate / GameFinished / ChatMessage, LudoView / CcView / WbView
  state/                    ChangeNotifiers — the only layer that talks to core/
    auth_state.dart         token persistence, login / register / guest / logout / upgrade
    settings_state.dart     device-local: theme, sound, reduce motion, notification preferences, onboarding flag
    account_state.dart      server-side: privacy settings + favourite games (/settings), block list, report, rating
    session_state.dart      room, running match, game_finished, room chat + unread count, reactions, turn stream,
                            matchmaking queue, clock offset, seq counter
    social_state.dart       friends, requests, recent players, friends activity, invitations (live via socket)
    catalog_state.dart      GET /games cache incl. live activity and the online count
  features/
    splash/ onboarding/ auth/          session restore (or the offline screen), 4-page intro, login / register / guest
    home/                              bottom-nav shell + dashboard (GET /dashboard, daily challenges)
    games/                             library (search, favourites, recently played) + game detail
    friends/ leaderboard/ profile/     social, rankings, profile
    settings/                          settings + blocked players
    room/                              RoomScreen (lobby → match → results), chat sheet, lobby, results overlay
    game/                              ludo_game.dart, color_clash_game.dart, word_battle_game.dart
  widgets/                  brand.dart (logo, emblems, cover art), common.dart (cards, skeletons, offline / empty
                            states, banners), tiles.dart, player_actions.dart (add friend / report / block sheet)
tool/generate_launcher_icon.dart      renders the launcher icons from the logo painter
```

Rules of the road:

* **Widgets never do networking.** They call state classes; those call `ApiClient` / `SocketService`.
* **Navigation follows server state.** `GameHubApp` listens to `SessionState`: when a `room_state` arrives the
  `RoomScreen` is pushed, when the room goes away (`leave_room` ack, `room_closed`, `NOT_IN_ROOM` after a reconnect)
  it closes. Inside the room, `room_state.status` selects lobby / game / results. Creating a room, joining by code,
  accepting an invite, matchmaking, `end_match`, `return_to_lobby` and reconnecting therefore all take the same path.
* **Reconnection.** `socket_io_client` reconnects automatically (websocket transport, token in `auth`). The server
  pushes `room_state`, `chat_history` and `game_state_update` on every connection, so an app restart or network
  drop restores the match and its chat. The app additionally sends `sync_room` on connect and when it returns to
  the foreground. A "Reconnecting…" banner is shown while the socket is down. `connect_error: UNAUTHENTICATED` or a
  REST 401 signs the user out.
* **`seq`.** `SessionState.act()` sends `make_move { action, seq }` with a counter seeded from
  `DateTime.now().millisecondsSinceEpoch` and incremented per action, so it keeps increasing across restarts.
* **Clocks.** Deadlines are server epoch ms. On each update the app stores `serverTime - localTime` and countdowns
  use `SessionState.serverNow`.
* **No invented numbers.** The only presence figures shown are `online` and per-game `activity` from `GET /games`,
  and each is hidden when it is zero.
* **State management** is `provider` with plain `ChangeNotifier`s.

### What each game screen takes from the view

| Game | Rendered from | Actions sent |
| --- | --- | --- |
| Ludo | `players[].tokens` → board coordinates, `legal` → highlighted/tappable tokens, `dice`, `turnSeat`, `deadline`; `rolled` / `captured` / … events for the dice tumble and status line | `{type:'roll'}`, `{type:'move', token}` (sent automatically when `legal` has exactly one entry) |
| Color Clash | `hand`, `playable` (raised cards), `top`, `color`, `dir`, `deckCount`, `pendingDraw`, `drawnCardId`, `vulnerable`, `players[].cardCount/declared` | `play` (+`color` for wilds, +`declare:true` when "Last card!" is armed), `draw`, `pass`, `declare`, `catch` |
| Word Battle | `challenge` (clues / scrambled / pattern / definition), `roundStart`/`roundEnd`, `you`, `players`, `reveal`; `answer` / `hint` events for feedback | `{type:'answer', text}`, `{type:'hint'}` |

The three screens were restyled only; their behaviour and the actions they send are unchanged.
The lobby settings sheet is generated from the room's `settings` map (seeded from `defaultSettings`); labels and
stepper ranges in `lobby_view.dart` are presentation metadata, and the server still validates every change.

## Features added with the v2 server

| Feature | Where | Backed by |
| --- | --- | --- |
| Daily challenges card (title, description, progress, +XP, tick, time to reset) | Home | `GET /dashboard` → `daily` |
| Rating, win streak | Home, Profile, game detail | `rating`, `winStreak`, `bestStreak` |
| Library search, All / Favorites filter, favourite toggle | Games | `PATCH /settings { favoriteGames }` |
| Recently played row | Games | dashboard `recentMatches` |
| "3 playing now · 1 searching" per game, "N online" | Games, game detail, Home | `GET /games` → `activity`, `online`; hidden at 0 |
| "Similar skill" switch | game detail → Play online | `queue_join { skill }`, `queue_status.skill` |
| Room chat sheet: history, text (200 chars), quick-chat chips, reactions, unread badge | lobby, match and results (app bar button) | `chat_history`, `chat_message`, `chat_send`, `chat_quick`, `reaction_send`, `reaction` |
| Friendly `RATE_LIMITED` / `CHAT_DISABLED` handling, "Turn on" when chat is off | chat sheet | acks, `PATCH /settings { chatEnabled }` |
| Reaction shown for ~2.6 s on the sender's avatar | seat chips, lobby rows, scoreboard, results | `reaction` |
| Turn alert: haptic + "Your turn" banner (Ludo, Color Clash) | match | client-side, from `game_state_update`; "Turn alerts" preference |
| Host "End match" with confirmation (private rooms only) | match app bar menu | `end_match` |
| Results: XP, ranked points, rating change, completed challenges, new achievements; Rematch / Back to lobby / Leave | results overlay | `game_finished` rewards, `return_to_lobby` |
| Friends activity feed | Friends | `GET /friends/activity` |
| Add friend / Report (reason + details) / Block (confirmed) | friends, search, recent players, lobby seats, in-game seat chips, Word Battle scoreboard | `POST /friends/request`, `POST /reports`, `POST /blocks` |
| Blocked players list with unblock | Settings, Friends | `GET /blocks`, `DELETE /blocks/:id` |
| Profile: rating, streaks, friends preview, recent activity (matches + achievements by date), emblem picker | Profile | `GET /profile`, `GET /friends`, `PATCH /auth/profile` |
| Settings: theme (system / light / dark), sound, reduce motion; turn alerts, invitation banners, friend-request banners (device-local); chat, friend requests, game invitations, show online (server) | Settings | SharedPreferences; `GET/PATCH /settings` |
| Skeleton loaders, empty states, full-screen offline state with Retry, confirmation dialogs, snackbars | everywhere | — |

Privacy changes are applied optimistically and rolled back if the server refuses them.

## Running

Start the backend first (from the repo root, see the main README): it listens on `http://localhost:4000` by default.

The server URL is compiled in with `--dart-define=SERVER_URL=...` (default `http://10.0.2.2:4000`).

| Where the app runs | SERVER_URL |
| --- | --- |
| Android emulator, server on the same PC | `http://10.0.2.2:4000` (default — `10.0.2.2` is the emulator's alias for the host) |
| Real phone on the same Wi-Fi | `http://<PC LAN IP>:4000`, e.g. `http://192.168.1.20:4000` (allow the port through the PC firewall) |
| Real phone over USB | `adb reverse tcp:4000 tcp:4000`, then `http://127.0.0.1:4000` |
| Deployed server | `https://your-host` (must be HTTPS for release builds, see below) |

```bash
cd apps/mobile
flutter pub get
flutter run                                                   # emulator → host server
flutter run --dart-define=SERVER_URL=http://192.168.1.20:4000 # real device on the LAN
```

Cleartext HTTP is enabled **only in debug builds** (`android/app/src/debug/AndroidManifest.xml`,
`usesCleartextTraffic`). The main manifest only adds the `INTERNET` permission, so profile/release builds need an
`https://` server URL (Socket.IO then uses `wss://`).

## Tests

```bash
cd apps/mobile
flutter analyze
flutter test            # unit + widget tests; the integration tests are skipped
```

* `test/models_test.dart` — parsing of the three game views, RoomView, `game_finished` (v1 and v2 rewards), chat
  messages, `queue_status.skill`, daily challenges, settings, catalog activity, friends activity, blocks, dashboard,
  invites.
* `test/ludo_board_test.dart` — Ludo coordinate tables and `ludoTokenCoord` against the engine's values.
* `test/app_flow_test.dart` — onboarding (GameHub branding) → login, login form validation, wrong/correct password, session restore,
  games library listing 3 games, game detail modes, Play vs AI → `create_room` payload → `room_state` opens the
  lobby → `room_closed` closes it (mock HTTP client + fake socket).
* `test/game_widgets_test.dart` — the three game widgets send the right actions (roll, move, auto-move with one
  legal token, wild colour picker, catch/draw/pass, answer/hint, strictly increasing `seq`).
* `test/social_features_test.dart` — daily challenges card and rating; library activity line, search, favourites
  (`PATCH /settings`), recently played; `queue_join { skill }`; chat history / system line / send / quick chat /
  reaction / unread badge / rate-limit notice / chat-off state; incoming reaction on a seat; turn banner and its
  preference; End match confirmation; results extras and Back to lobby; report and block from a seat menu;
  settings round-trip and unblock; offline screen and Retry.

### Integration tests against a real server

`test/integration/*` use the app's own `ApiClient`, `SocketService`, `SessionState` and `SocialState` (no widgets)
against a live server. They are tagged `integration` and skipped unless `PLAYVERSE_SERVER` is set. Run them with `--concurrency=1`:
the files share the server's matchmaking queues.

```bash
# terminal 1 — throwaway server with an isolated embedded database (repo root)
PORT=4100 PGLITE_DATA_DIR=./.data/pglite-mobile-test RATE_LIMIT=off npx tsx apps/server/src/index.ts

# terminal 2
cd apps/mobile
PLAYVERSE_SERVER=http://127.0.0.1:4100 flutter test test/integration --concurrency=1
```

PowerShell: `$env:PLAYVERSE_SERVER='http://127.0.0.1:4100'; flutter test test/integration --concurrency=1`.

They cover: guest registration and REST parsing; Ludo vs AI (`create_room` + `autoStart`, `game_state_update`,
six legal actions, `REPLAY` on a stale `seq`, dashboard `activeRoom`, `sync_room`, `leave_room`); Color Clash vs
two AIs; Word Battle hint / wrong answer / reveal; a full 3-round Word Battle to `game_finished` with rewards,
match history and rematch; two clients doing friend request → accept → lobby (add AI, kick, settings, table size)
→ invite → join by code → ready → start; public matchmaking pairing two clients; `UNAUTHENTICATED` handshake.

`social_smoke_test.dart` adds the v2 surface: settings defaults / partial PATCH / validation and
`friendRequests: 'nobody'` enforcement; `/challenges` and the dashboard's `daily`; catalog `online` / `activity`;
block → hidden from search, friend request refused, unblock; reports; chat text / quick chat / reaction between two
clients, `chat_history` on `sync_room`, `CHAT_DISABLED`, no text delivered to a player with chat off, nothing
delivered across a block, a blocked player cannot join your room; `queue_join { skill: 'similar' }` pairing and
live activity counts; `end_match` (host only, private only, system chat line, no result stored); v2 rewards and
daily progress after a finished match, then `return_to_lobby`.

## Building

### Debug APK

```bash
cd apps/mobile
flutter build apk --debug                                        # → build/app/outputs/flutter-apk/app-debug.apk
flutter build apk --debug --dart-define=SERVER_URL=http://192.168.1.20:4000
```

Windows note: when the pub cache (`C:`) and the project (`D:`) are on different drives, Kotlin's incremental
compiler fails with *"this and base files have different roots"*. `android/gradle.properties` therefore sets
`kotlin.incremental=false`.

### Signed release AAB (Play Store)

The template still signs `release` with the debug key. To ship, create your own upload key — **do not commit it**:

1. Generate a keystore (keep it outside the repo, back it up):
   ```bash
   keytool -genkey -v -keystore ~/gamehub-upload.jks -keyalg RSA -keysize 2048 -validity 10000 -alias upload
   ```
2. Create `apps/mobile/android/key.properties` (already ignored by `android/.gitignore`):
   ```properties
   storePassword=<store password>
   keyPassword=<key password>
   keyAlias=upload
   storeFile=C:/Users/<you>/gamehub-upload.jks
   ```
3. In `apps/mobile/android/app/build.gradle.kts` load it and use it for `release`:
   ```kotlin
   import java.util.Properties
   import java.io.FileInputStream

   val keystoreProperties = Properties()
   val keystoreFile = rootProject.file("key.properties")
   if (keystoreFile.exists()) keystoreProperties.load(FileInputStream(keystoreFile))

   android {
       signingConfigs {
           create("release") {
               keyAlias = keystoreProperties["keyAlias"] as String?
               keyPassword = keystoreProperties["keyPassword"] as String?
               storeFile = (keystoreProperties["storeFile"] as String?)?.let { file(it) }
               storePassword = keystoreProperties["storePassword"] as String?
           }
       }
       buildTypes {
           release { signingConfig = signingConfigs.getByName("release") }
       }
   }
   ```
4. Set your own `applicationId` (it is still the scaffold's `com.playverse.playverse`), bump `version:` in `pubspec.yaml`, then:
   ```bash
   flutter build appbundle --release --dart-define=SERVER_URL=https://your-server
   # → build/app/outputs/bundle/release/app-release.aab
   ```

The launcher icon is the GameHub mark (see Branding); add an adaptive icon before publishing. The app needs no CORS entry on the server (it
is not a browser), only a reachable HTTPS/WSS endpoint.


## Known limitations

* **Invitations and alerts are in-app only.** `invite_received`, new friend requests and turn alerts show while the
  app is running; there are no push notifications (no FCM configured), so a closed app is not notified. The three
  notification preferences only control these in-app banners and the turn haptic.
* **Turn alerts cover Ludo and Color Clash.** Word Battle has no turns (everyone answers at once), so it raises none.
* **Chat lives only as long as the room** (the server keeps it in memory) and is not shown outside a room.
* **Report evidence is chosen by the server.** The app sends the reason and optional details; it cannot attach or
  preview chat lines.
* **Blocking takes effect for new deliveries.** Lines from a player you block that are already on screen stay until
  the room's chat is next re-synced.
* **Favourites and recently played are per account**, from `/settings` and the last five matches of `/dashboard`;
  there is no longer history of recently played games than that.
* **Google Sign-In is not wired** (`POST /auth/google` is unused). Email/password and guest accounts only.
* **No password change / password reset screen.** `POST /auth/password` exists on the server but has no UI yet.
* **Other players' public profiles** (`GET /profile/:id`) are not shown; a player's menu offers add friend, report
  and block only.
* **Sound** is the platform click sound plus haptics (`SystemSound` / `HapticFeedback`), toggled by the Sound
  setting. There are no bundled sound effects or music.
* **Sharing** a room is copy-to-clipboard (code or a ready-made invite sentence); the system share sheet is not
  used and there are no deep links, so "invitation links" are not implemented — friends type the code or use an
  in-app invitation.
* **Fonts** (Fraunces, DM Sans) are fetched by `google_fonts` at first use and cached; with no internet access
  to fonts.gstatic.com the app falls back to the system font. Bundle the font files as assets to avoid this.
* **Launcher icon** is a legacy square PNG set generated from the logo painter; there is no adaptive icon, and the
  native launch screen is a plain ivory window (the logo appears once Flutter draws the splash).
* **Internal names still say "playverse"**: `applicationId` `com.playverse.playverse`, the Dart package name,
  preference keys and the `PLAYVERSE_SERVER` test variable (see Branding).
* **The token is stored in SharedPreferences** (app-private storage), not the Android Keystore. Swap in
  `flutter_secure_storage` inside `AuthState` if you need hardware-backed storage.
* **Spectating is not supported** — a user is always seated in the room they see.
* **Token moves animate in a straight line** between the old and new cell rather than stepping cell by cell.
* **Portrait phone layout** is the design target; tablets and landscape work but are not tuned.
* Android only (`--platforms android`); no iOS project was generated.

## Verified (2026-12-21, Windows 10, Flutter 3.44 / Dart 3.12)

| Check | Result |
| --- | --- |
| `flutter analyze` | No issues found |
| `flutter test` | 55 passed, 13 skipped (the integration tests, skipped without `PLAYVERSE_SERVER`) |
| `flutter test test/integration --concurrency=1` against a local server on :4100 (isolated PGlite DB, `RATE_LIMIT=off`) | 13 passed |
| `flutter build apk --debug` | Built `build/app/outputs/flutter-apk/app-debug.apk` |
| `flutter build appbundle` | Built `build/app/outputs/bundle/release/app-release.aab` (51.6 MB) — signed with the **debug** key until the keystore steps above are done, so not uploadable to Play as is |
| `flutter test tool/generate_launcher_icon.dart` | Wrote the five `mipmap-*/ic_launcher.png` files |

**Not verified on Android.** The APK was built but never installed or run: no device was attached and the
machine's AVD cannot boot without a hypervisor driver. Android-specific behaviour (app label and launcher icon on
a home screen, launch window colour, back button, keyboard insets with the chat sheet, haptics for turn alerts,
font download) is therefore untested on a device.

What was looked at instead: the same `lib/` was compiled for Flutter web as a throwaway copy outside the repo
and driven by hand in a 375×812 viewport against the live local server.

* **Light theme:** onboarding (all four pages), sign-in, guest sign-in, the dashboard skeleton, dashboard
  (level card, daily challenges, recommended, friends empty state), games library, Word Battle detail (vs AI,
  online with rating and Similar skill, friends, how to play), a private lobby (add AI sheet, seats), the chat sheet
  (quick chat, typed message, reaction sent to the real server; the system line after End match; unread badge),
  a Word Battle round, the host menu and End match confirmation, the leave dialog, profile, settings.
* **Dark theme:** settings (notifications, privacy, blocked players row), games library, Ludo detail, a Ludo
  match vs AI (board, dice, seat chips; restored after a page reload), the empty chat sheet, the leave dialog,
  Color Clash detail and a Color Clash match vs AI.

That pass found one defect, since fixed: the icon on filled icon buttons (chat send) took the wrong colour. The
fix was not looked at again on screen.

**Not looked at on screen** in either theme: the Friends tab (activity feed, player menu, report sheet, block
dialog, blocked list with entries), the Leaderboards tab, the results overlay, the turn banner while visible, an
incoming reaction bubble, the matchmaking searching state, the avatar picker, the invitation and friend-request
banners, the offline screen, the register screen and the guest-upgrade dialog. Their behaviour is covered by the
widget and integration tests listed above; their layout only by those widget tests (480×960 test surface) and
code review. The light-theme Ludo and Color Clash boards were also not viewed.
