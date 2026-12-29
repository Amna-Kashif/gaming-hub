// Widget tests for the v2 features: daily challenges, games library (search / favorites / live
// activity), skill matchmaking, room chat + reactions, turn alerts, end match, results extras,
// block / report and the settings screen. Mock HTTP client + fake socket, like app_flow_test.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:playverse/app.dart';
import 'package:playverse/core/socket_service.dart';
import 'package:playverse/features/games/games_tab.dart';
import 'package:playverse/features/room/chat_sheet.dart';
import 'package:playverse/features/room/room_screen.dart';
import 'package:playverse/features/settings/settings_screen.dart';

import 'support.dart';

const _signedIn = {'pv.onboarded': true, 'pv.token': 'tok-123'};

Map<String, dynamic> roomJson(String status, {String gameType = 'ludo', String visibility = 'private'}) => {
      'code': 'K7MQ2P',
      'gameType': gameType,
      'status': status,
      'visibility': visibility,
      'hostId': 'u1',
      'maxPlayers': 2,
      'settings': <String, dynamic>{'turnSeconds': 30},
      'yourSeat': 0,
      'rematchVotes': <int>[],
      'seats': [
        {'seat': 0, 'userId': 'u1', 'name': 'amna', 'avatar': 'preset:owl', 'isAI': false, 'ready': true, 'connected': true, 'autopilot': false, 'isHost': true},
        {'seat': 1, 'userId': 'u2', 'name': 'zed', 'avatar': 'preset:cat', 'isAI': false, 'ready': true, 'connected': true, 'autopilot': false, 'isHost': false},
      ],
    };

Map<String, dynamic> ludoUpdate({required int turnSeat, int version = 3}) => {
      'code': 'K7MQ2P',
      'gameType': 'ludo',
      'version': version,
      'serverTime': DateTime.now().millisecondsSinceEpoch,
      'view': {
        'game': 'ludo',
        'settings': {'turnSeconds': 30},
        'players': [
          {'seat': 0, 'color': 0, 'tokens': [-1, -1, -1, -1], 'colorName': 'red', 'home': 0},
          {'seat': 1, 'color': 2, 'tokens': [-1, -1, -1, -1], 'colorName': 'yellow', 'home': 0},
        ],
        'turnSeat': turnSeat,
        'phase': 'roll',
        'dice': null,
        'sixes': 0,
        'legal': <int>[],
        'deadline': DateTime.now().millisecondsSinceEpoch + 30000,
        'winner': null,
        'startedAt': 0,
        'lastMove': null,
        'version': version,
        'yourSeat': 0,
      },
      'events': <Map<String, dynamic>>[],
    };

const _wordFinished = {
  'game': 'word-battle',
  'settings': {'rounds': 3, 'roundSeconds': 25, 'difficulty': 'hard', 'hints': false},
  'round': 3,
  'totalRounds': 3,
  'phase': 'finished',
  'challenge': {'type': 'guess', 'category': 'space', 'difficulty': 'hard', 'length': 6, 'clues': ['It orbits a star'], 'definition': 'A large body orbiting a star.', 'scrambled': null, 'pattern': ['p', 'l', 'a', 'n', 'e', 't']},
  'roundStart': 1,
  'roundEnd': 2,
  'deadline': null,
  'players': [
    {'seat': 0, 'score': 310, 'streak': 2, 'answered': true, 'correct': 2},
    {'seat': 1, 'score': 120, 'streak': 0, 'answered': false, 'correct': 1},
  ],
  'you': {'answered': true, 'gained': 170, 'hintsLeft': 0, 'attemptsLeft': 6},
  'reveal': {'answer': 'planet', 'definition': 'A large body orbiting a star.', 'results': [{'seat': 0, 'correct': true, 'gained': 170, 'timeMs': 4200}, {'seat': 1, 'correct': false, 'gained': 0, 'timeMs': null}]},
  'winner': 0,
  'startedAt': 0,
  'version': 22,
  'yourSeat': 0,
};

/// Boots the signed-in app. Returns the services so tests can reach state.
Future<AppServices> boot(WidgetTester tester, {MockApi? api, FakeSocket? socket, Map<String, Object> prefs = _signedIn}) async {
  usePhoneSurface(tester);
  final services = await makeServices(api: api, socket: socket, prefs: prefs);
  await tester.pumpWidget(GameHubApp(services: services, useGoogleFonts: false));
  await services.auth.restore();
  await tester.pumpAndSettle();
  return services;
}

/// For screens with a running countdown (which never "settles"): advance a few frames.
Future<void> frames(WidgetTester tester, [int n = 8]) async {
  for (var i = 0; i < n; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

void main() {
  testWidgets('dashboard shows the daily challenges with progress, XP and the rating', (tester) async {
    await boot(tester);
    expect(find.text('GAMEHUB'), findsOneWidget);
    expect(find.text('1042'), findsOneWidget, reason: 'rating from GET /dashboard');
    expect(find.text('4 online'), findsOneWidget, reason: 'the live `online` count of GET /games');
    await tester.scrollUntilVisible(find.text('Regular'), 200, scrollable: find.byType(Scrollable).first);
    expect(find.text('Daily challenges'), findsOneWidget);
    expect(find.text('1 / 3'), findsOneWidget);
    expect(find.text('Home run'), findsOneWidget);
    expect(find.text('+60 XP'), findsOneWidget);
    expect(find.text('Done'), findsOneWidget);
    expect(find.text('2 / 3'), findsOneWidget);
    expect(find.textContaining('New set in'), findsOneWidget);
  });

  testWidgets('games library: live activity only when the server reports some, search, favorites', (tester) async {
    final api = MockApi();
    final services = await boot(tester, api: api);
    await tester.tap(find.text('Games').last);
    await tester.pumpAndSettle();

    expect(find.byType(GameCard), findsNWidgets(3));
    expect(find.text('3 playing now · 1 searching'), findsOneWidget);
    expect(find.textContaining('playing now'), findsOneWidget, reason: 'games with no activity show no number at all');

    await tester.enterText(find.byKey(const Key('games-search')), 'word');
    await tester.pumpAndSettle();
    expect(find.byType(GameCard), findsOneWidget);
    expect(find.byKey(const Key('game-card-word-battle')), findsOneWidget);
    await tester.enterText(find.byKey(const Key('games-search')), 'chess');
    await tester.pumpAndSettle();
    expect(find.byType(GameCard), findsNothing);
    expect(find.text('No games match "chess"'), findsOneWidget);
    await tester.tap(find.text('Show all games'));
    await tester.pumpAndSettle();
    expect(find.byType(GameCard), findsNWidgets(3));

    // favorite → PATCH /settings { favoriteGames }
    await tester.tap(find.byKey(const Key('favorite-ludo')));
    await tester.pumpAndSettle();
    expect(api.bodies['PATCH /settings'], {'favoriteGames': ['ludo']});
    expect(services.account.isFavorite('ludo'), isTrue);
    await tester.tap(find.byKey(const Key('filter-favorites')));
    await tester.pumpAndSettle();
    expect(find.byType(GameCard), findsOneWidget);
    expect(find.byKey(const Key('game-card-ludo')), findsOneWidget);
    await tester.tap(find.byKey(const Key('favorite-ludo')));
    await tester.pumpAndSettle();
    expect(api.bodies['PATCH /settings'], {'favoriteGames': <String>[]});
    expect(find.text('No favorites yet'), findsOneWidget);
  });

  testWidgets('recently played row comes from the dashboard matches', (tester) async {
    final api = MockApi()
      ..recentMatches = [
        {'matchId': 'm1', 'gameType': 'color-clash', 'ranked': false, 'finishedAt': '2026-12-21T09:00:00.000Z', 'result': 'win', 'placement': 1, 'score': 10, 'points': 0, 'xp': 40, 'players': []},
      ];
    await boot(tester, api: api);
    await tester.tap(find.text('Games').last);
    await tester.pumpAndSettle();
    expect(find.text('Recently played'), findsOneWidget);
    expect(find.byKey(const Key('recent-color-clash')), findsOneWidget);
    expect(find.byKey(const Key('recent-ludo')), findsNothing);
  });

  testWidgets('matchmaking sends the skill preference and shows the rating', (tester) async {
    final socket = FakeSocket();
    await boot(tester, socket: socket);
    await tester.tap(find.text('Games').last);
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('game-card-ludo')));
    await tester.pumpAndSettle();

    await tester.ensureVisible(find.byKey(const Key('find-match')));
    await tester.pump();
    expect(find.byKey(const Key('my-rating')), findsOneWidget);
    expect(find.text('1042'), findsOneWidget);
    await tester.tap(find.byKey(const Key('find-match')));
    await tester.pump();
    expect(socket.emitted.last.payload, {'gameType': 'ludo', 'players': 2, 'skill': 'any'});

    socket.addEvent('queue_status', {'queued': false});
    await tester.pump();
    await tester.ensureVisible(find.byKey(const Key('similar-skill')));
    await tester.pump();
    await tester.tap(find.byKey(const Key('similar-skill')));
    await tester.pump();
    await tester.ensureVisible(find.byKey(const Key('find-match')));
    await tester.pump();
    await tester.tap(find.byKey(const Key('find-match')));
    await tester.pump();
    expect(socket.emitted.last.event, 'queue_join');
    expect(socket.emitted.last.payload, {'gameType': 'ludo', 'players': 2, 'skill': 'similar'});
    await tester.pump();
    expect(find.textContaining('similar skill'), findsOneWidget);
  });

  testWidgets('room chat: history, system lines, send, quick chat, reactions, unread badge, rate limit', (tester) async {
    final socket = FakeSocket();
    final services = await boot(tester, socket: socket);
    socket.addEvent('room_state', roomJson('lobby'));
    socket.addEvent('chat_history', {
      'code': 'K7MQ2P',
      'messages': [
        {'id': 'm1', 'seat': 1, 'userId': 'u2', 'name': 'zed', 'kind': 'text', 'text': 'hello amna', 'at': 1},
        {'id': 'm2', 'seat': null, 'userId': null, 'name': 'GameHub', 'kind': 'system', 'text': 'The host ended the match.', 'at': 2},
      ],
    });
    await tester.pumpAndSettle();
    expect(find.byType(RoomScreen), findsOneWidget);

    // a message that arrives while the panel is closed is counted on the chat button
    socket.addEvent('chat_message', {'code': 'K7MQ2P', 'message': {'id': 'm3', 'seat': 1, 'userId': 'u2', 'name': 'zed', 'kind': 'quick', 'text': 'Good luck!', 'at': 3}});
    await tester.pumpAndSettle();
    expect(services.session.unreadChat, 1);
    expect(find.descendant(of: find.byKey(const Key('room-chat')), matching: find.text('1')), findsOneWidget);

    await tester.tap(find.byKey(const Key('room-chat')));
    await tester.pumpAndSettle();
    expect(find.byType(ChatPanel), findsOneWidget);
    expect(services.session.unreadChat, 0);
    expect(find.text('hello amna'), findsOneWidget);
    expect(find.byKey(const Key('chat-system-m2')), findsOneWidget);
    expect(find.descendant(of: find.byKey(const Key('chat-list')), matching: find.text('Good luck!')), findsOneWidget);

    await tester.enterText(find.byKey(const Key('chat-input')), '  nice one  ');
    await tester.tap(find.byKey(const Key('chat-send')));
    await tester.pumpAndSettle();
    expect(socket.emitted.last.event, 'chat_send');
    expect(socket.emitted.last.payload, {'text': 'nice one'});
    expect(tester.widget<TextField>(find.byKey(const Key('chat-input'))).controller!.text, isEmpty);

    // the server echoes our own line; it is shown but never counted as unread
    socket.addEvent('chat_message', {'code': 'K7MQ2P', 'message': {'id': 'm4', 'seat': 0, 'userId': 'u1', 'name': 'amna', 'kind': 'text', 'text': 'nice one', 'at': 4}});
    socket.addEvent('chat_message', {'code': 'K7MQ2P', 'message': {'id': 'm4', 'seat': 0, 'userId': 'u1', 'name': 'amna', 'kind': 'text', 'text': 'nice one', 'at': 4}});
    await tester.pumpAndSettle();
    expect(find.text('nice one'), findsOneWidget, reason: 'duplicate ids are ignored');

    await tester.tap(find.byKey(const Key('quick-2')));
    await tester.pumpAndSettle();
    expect(socket.emitted.last.event, 'chat_quick');
    expect(socket.emitted.last.payload, {'id': 2});

    await tester.tap(find.byKey(const Key('react-heart')));
    await tester.pumpAndSettle();
    expect(socket.emitted.last.event, 'reaction_send');
    expect(socket.emitted.last.payload, {'emote': 'heart'});

    // friendly handling of a rate-limited ack
    socket.respond = (event, _) => event == 'chat_quick' ? const Ack(ok: false, error: 'You are sending messages too quickly', code: 'RATE_LIMITED') : const Ack(ok: true);
    await tester.tap(find.byKey(const Key('quick-0')));
    await tester.pumpAndSettle();
    expect(find.byKey(const Key('chat-notice')), findsOneWidget);
    expect(find.textContaining('very quickly'), findsOneWidget);
  });

  testWidgets('chat turned off in privacy settings disables the input and can be turned back on', (tester) async {
    final api = MockApi()..settings = {'chatEnabled': false, 'friendRequests': 'everyone', 'gameInvites': 'friends', 'showOnline': true, 'favoriteGames': <String>[]};
    final socket = FakeSocket();
    await boot(tester, api: api, socket: socket);
    socket.addEvent('room_state', roomJson('lobby'));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('room-chat')));
    await tester.pumpAndSettle();
    expect(find.byKey(const Key('chat-input')), findsNothing);
    expect(find.textContaining('Chat is off'), findsOneWidget);
    expect(find.byKey(const Key('react-clap')), findsOneWidget, reason: 'reactions stay available');
    await tester.tap(find.byKey(const Key('chat-enable')));
    await tester.pumpAndSettle();
    expect(api.bodies['PATCH /settings'], {'chatEnabled': true});
    expect(find.byKey(const Key('chat-input')), findsOneWidget);
  });

  testWidgets('an incoming reaction shows briefly on that player in the lobby', (tester) async {
    final socket = FakeSocket();
    await boot(tester, socket: socket);
    socket.addEvent('room_state', roomJson('lobby'));
    await tester.pumpAndSettle();
    expect(find.byKey(const Key('reaction-1')), findsNothing);
    socket.addEvent('reaction', {'code': 'K7MQ2P', 'seat': 1, 'emote': 'clap'});
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 300));
    expect(find.byKey(const Key('reaction-1')), findsOneWidget);
    await tester.pump(const Duration(seconds: 3));
    expect(find.byKey(const Key('reaction-1')), findsNothing);
  });

  testWidgets('turn alert banner appears when the turn passes to you, unless the preference is off', (tester) async {
    final socket = FakeSocket();
    final services = await boot(tester, socket: socket);
    socket.addEvent('room_state', roomJson('playing'));
    socket.addEvent('game_state_update', ludoUpdate(turnSeat: 1, version: 3));
    await frames(tester);
    double opacity() => tester.widget<AnimatedOpacity>(find.ancestor(of: find.byKey(const Key('turn-banner')), matching: find.byType(AnimatedOpacity))).opacity;
    expect(opacity(), 0);

    socket.addEvent('game_state_update', ludoUpdate(turnSeat: 0, version: 4));
    await frames(tester, 3);
    expect(opacity(), 1);
    await frames(tester, 20);
    expect(opacity(), 0, reason: 'the banner hides itself');

    services.settings.setTurnAlerts(false);
    socket.addEvent('game_state_update', ludoUpdate(turnSeat: 1, version: 5));
    socket.addEvent('game_state_update', ludoUpdate(turnSeat: 0, version: 6));
    await frames(tester, 3);
    expect(opacity(), 0);
  });

  testWidgets('host can end a private match after confirming; ranked matches have no such control', (tester) async {
    final socket = FakeSocket();
    await boot(tester, socket: socket);
    socket.addEvent('room_state', roomJson('playing'));
    socket.addEvent('game_state_update', ludoUpdate(turnSeat: 1));
    await frames(tester);

    await tester.tap(find.byKey(const Key('room-menu')));
    await frames(tester, 5);
    await tester.tap(find.text('End match'));
    await frames(tester, 5);
    expect(find.text('End this match?'), findsOneWidget);
    expect(socket.emitted.where((e) => e.event == 'end_match'), isEmpty, reason: 'nothing is sent before the confirmation');
    await tester.tap(find.widgetWithText(FilledButton, 'End match'));
    await frames(tester, 5);
    expect(socket.emitted.last.event, 'end_match');

    socket.addEvent('room_state', roomJson('playing', visibility: 'public'));
    await frames(tester, 3);
    expect(find.byKey(const Key('room-menu')), findsNothing);
  });

  testWidgets('results: XP, points, rating change, completed challenge, back to lobby', (tester) async {
    final socket = FakeSocket();
    await boot(tester, socket: socket);
    socket.addEvent('room_state', roomJson('finished', gameType: 'word-battle', visibility: 'public'));
    socket.addEvent('game_state_update', {'code': 'K7MQ2P', 'gameType': 'word-battle', 'version': 22, 'serverTime': 0, 'view': _wordFinished, 'events': <Map<String, dynamic>>[]});
    socket.addEvent('game_finished', {
      'code': 'K7MQ2P',
      'gameType': 'word-battle',
      'winnerSeat': 0,
      'ranking': [0, 1],
      'scores': {'0': 310, '1': 120},
      'rewards': {
        '0': {'xp': 110, 'points': 25, 'newAchievements': <String>[], 'challengesCompleted': ['win-ludo'], 'ratingDelta': 16},
        '1': {'xp': 20, 'points': -10, 'newAchievements': <String>[], 'challengesCompleted': <String>[], 'ratingDelta': -16},
      },
    });
    await tester.pumpAndSettle();
    expect(find.text('You won!'), findsOneWidget);
    expect(find.text('+110 XP'), findsOneWidget);
    expect(find.text('+25 points'), findsOneWidget);
    expect(find.text('+16 rating'), findsOneWidget);
    expect(find.text('Home run'), findsOneWidget, reason: 'challenge id resolved through GET /challenges');
    expect(find.text('Challenge complete'), findsOneWidget);

    await tester.ensureVisible(find.byKey(const Key('results-lobby')));
    await tester.tap(find.byKey(const Key('results-lobby')));
    await tester.pumpAndSettle();
    expect(socket.emitted.last.event, 'return_to_lobby');
    await tester.ensureVisible(find.byKey(const Key('results-rematch')));
    await tester.tap(find.byKey(const Key('results-rematch')));
    await tester.pumpAndSettle();
    expect(socket.emitted.last.event, 'rematch_request');
  });

  testWidgets('seat menu: report with a reason, block after confirmation', (tester) async {
    final api = MockApi();
    final socket = FakeSocket();
    final services = await boot(tester, api: api, socket: socket);
    socket.addEvent('room_state', roomJson('lobby'));
    await tester.pumpAndSettle();

    // report
    await tester.tap(find.byKey(const Key('seat-menu-1')));
    await tester.pumpAndSettle();
    expect(find.byKey(const Key('player-add')), findsOneWidget);
    await tester.tap(find.byKey(const Key('player-report')));
    await tester.pumpAndSettle();
    expect(find.text('Report zed'), findsOneWidget);
    expect(tester.widget<FilledButton>(find.descendant(of: find.byKey(const Key('report-send')), matching: find.byType(FilledButton))).onPressed, isNull, reason: 'a reason is required');
    await tester.tap(find.byKey(const Key('report-harassment')));
    await tester.pumpAndSettle();
    await tester.enterText(find.widgetWithText(TextField, 'Details (optional)'), 'kept insulting me');
    await tester.tap(find.byKey(const Key('report-send')));
    await tester.pumpAndSettle();
    expect(api.bodies['POST /reports'], {'userId': 'u2', 'reason': 'harassment', 'details': 'kept insulting me'});
    expect(find.textContaining('your report about zed was sent'), findsOneWidget);

    // block
    await tester.tap(find.byKey(const Key('seat-menu-1')));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('player-block')));
    await tester.pumpAndSettle();
    expect(find.text('Block zed?'), findsOneWidget);
    expect(api.requests, isNot(contains('POST /blocks')));
    await tester.tap(find.widgetWithText(FilledButton, 'Block'));
    await tester.pumpAndSettle();
    expect(api.bodies['POST /blocks'], {'userId': 'u2'});
    expect(services.account.isBlocked('u2'), isTrue);
    expect(find.text('zed is blocked.'), findsOneWidget);
  });

  testWidgets('settings: theme, notification preferences, privacy round-trip, blocked list with unblock', (tester) async {
    final api = MockApi()
      ..blocked = [
        {'id': 'u9', 'username': 'grump', 'avatar': 'preset:ghost', 'createdAt': '2026-12-20T08:00:00.000Z'},
      ];
    final services = await boot(tester, api: api);
    await tester.tap(find.text('Profile').last);
    await tester.pumpAndSettle();
    expect(find.text('Best streak'), findsOneWidget);
    expect(find.text('5'), findsOneWidget);
    await tester.tap(find.byKey(const Key('open-settings')));
    await tester.pumpAndSettle();
    expect(find.byType(SettingsScreen), findsOneWidget);
    final list = find.descendant(of: find.byType(SettingsScreen), matching: find.byType(Scrollable)).first;

    expect(services.settings.themeMode, ThemeMode.light);
    await tester.tap(find.text('Dark'));
    await tester.pumpAndSettle();
    expect(services.settings.themeMode, ThemeMode.dark);
    expect(Theme.of(tester.element(find.byType(SettingsScreen))).brightness, Brightness.dark);

    await tester.scrollUntilVisible(find.byKey(const Key('pref-turn-alerts')), 200, scrollable: list);
    await tester.tap(find.byKey(const Key('pref-turn-alerts')));
    await tester.pumpAndSettle();
    expect(services.settings.turnAlerts, isFalse);

    await tester.scrollUntilVisible(find.byKey(const Key('privacy-chat')), 200, scrollable: list);
    await tester.tap(find.byKey(const Key('privacy-chat')));
    await tester.pumpAndSettle();
    expect(api.bodies['PATCH /settings'], {'chatEnabled': false});
    expect(services.account.settings.chatEnabled, isFalse);

    await tester.scrollUntilVisible(find.byKey(const Key('privacy-requests')), 200, scrollable: list);
    await tester.tap(find.descendant(of: find.byKey(const Key('privacy-requests')), matching: find.text('Nobody')));
    await tester.pumpAndSettle();
    expect(api.bodies['PATCH /settings'], {'friendRequests': 'nobody'});
    expect(api.settings['friendRequests'], 'nobody');
    expect(api.settings['chatEnabled'], false, reason: 'PATCH sends only the changed field');

    await tester.scrollUntilVisible(find.byKey(const Key('open-blocked')), 200, scrollable: list);
    expect(find.text('1 blocked'), findsOneWidget);
    await tester.tap(find.byKey(const Key('open-blocked')));
    await tester.pumpAndSettle();
    expect(find.text('grump'), findsOneWidget);
    await tester.tap(find.byKey(const Key('unblock-u9')));
    await tester.pumpAndSettle();
    await tester.tap(find.widgetWithText(FilledButton, 'Unblock'));
    await tester.pumpAndSettle();
    expect(api.requests, contains('DELETE /blocks/u9'));
    expect(find.text('Nobody is blocked'), findsOneWidget);
  });

  testWidgets('server unreachable on start shows the full-screen offline state; Retry recovers', (tester) async {
    final api = MockApi()..down = true;
    final services = await boot(tester, api: api);
    expect(find.text("Can't reach GameHub"), findsOneWidget);
    expect(find.text('Sign out'), findsOneWidget);
    expect(services.auth.signedIn, isFalse);

    api.down = false;
    await tester.tap(find.byKey(const Key('offline-retry')));
    await tester.pumpAndSettle();
    expect(services.auth.signedIn, isTrue);
    expect(find.text('Welcome back'), findsOneWidget);
  });
}
