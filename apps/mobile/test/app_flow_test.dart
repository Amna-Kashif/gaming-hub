import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:playverse/app.dart';
import 'package:playverse/features/auth/login_screen.dart';
import 'package:playverse/features/games/game_detail_screen.dart';
import 'package:playverse/features/games/games_tab.dart';
import 'package:playverse/features/home/home_shell.dart';
import 'package:playverse/features/onboarding/onboarding_screen.dart';
import 'package:playverse/features/room/room_screen.dart';
import 'package:playverse/state/auth_state.dart';

import 'support.dart';

void main() {
  testWidgets('first run shows onboarding, then the login screen', (tester) async {
    usePhoneSurface(tester);
    final services = await makeServices(prefs: const {});
    await tester.pumpWidget(GameHubApp(services: services, useGoogleFonts: false));
    await services.auth.restore();
    await tester.pumpAndSettle();

    expect(find.byType(OnboardingScreen), findsOneWidget);
    expect(find.text('Good Games. Great Company.'), findsOneWidget);
    expect(find.text('GAMEHUB'), findsOneWidget);
    await tester.tap(find.text('Skip'));
    await tester.pumpAndSettle();
    expect(find.byType(LoginScreen), findsOneWidget);
    expect(services.settings.onboardingDone, isTrue);
  });

  testWidgets('login validates input before calling the API', (tester) async {
    usePhoneSurface(tester);
    final api = MockApi();
    final services = await makeServices(api: api);
    await tester.pumpWidget(GameHubApp(services: services, useGoogleFonts: false));
    await services.auth.restore();
    await tester.pumpAndSettle();
    expect(find.byType(LoginScreen), findsOneWidget);

    await tester.tap(find.byKey(const Key('login-submit')));
    await tester.pumpAndSettle();
    expect(find.text('Enter your email or username'), findsOneWidget);
    expect(find.text('Enter your password'), findsOneWidget);
    expect(api.requests, isEmpty, reason: 'invalid form must not hit the network');

    await tester.enterText(find.byKey(const Key('login-identifier')), 'amna');
    await tester.tap(find.byKey(const Key('login-submit')));
    await tester.pumpAndSettle();
    expect(find.text('Enter your email or username'), findsNothing);
    expect(find.text('Enter your password'), findsOneWidget);
    expect(api.requests, isEmpty);
  });

  testWidgets('wrong password shows the server error; correct password opens the home shell', (tester) async {
    usePhoneSurface(tester);
    final api = MockApi();
    final socket = FakeSocket();
    final services = await makeServices(api: api, socket: socket);
    await tester.pumpWidget(GameHubApp(services: services, useGoogleFonts: false));
    await services.auth.restore();
    await tester.pumpAndSettle();

    await tester.enterText(find.byKey(const Key('login-identifier')), 'amna');
    await tester.enterText(find.byKey(const Key('login-password')), 'nope-nope-1');
    await tester.tap(find.byKey(const Key('login-submit')));
    await tester.pumpAndSettle();
    expect(find.text('Wrong email, username or password'), findsOneWidget);
    expect(services.auth.status, AuthStatus.signedOut);

    await tester.enterText(find.byKey(const Key('login-password')), 'correct-horse-9');
    await tester.tap(find.byKey(const Key('login-submit')));
    await tester.pumpAndSettle();
    expect(services.auth.status, AuthStatus.signedIn);
    expect(services.api.token, 'tok-123');
    expect(find.byType(HomeShell), findsOneWidget);
    expect(find.text('Welcome back'), findsOneWidget);
    expect(find.text('amna'), findsOneWidget);
    expect(api.requests, contains('GET /dashboard'));
  });

  testWidgets('a stored token restores the session and the games library lists 3 games', (tester) async {
    usePhoneSurface(tester);
    final api = MockApi();
    final services = await makeServices(api: api, prefs: const {'pv.onboarded': true, 'pv.token': 'tok-123'});
    await tester.pumpWidget(GameHubApp(services: services, useGoogleFonts: false));
    await services.auth.restore();
    await tester.pumpAndSettle();
    expect(api.requests, contains('GET /auth/me'));
    expect(find.byType(HomeShell), findsOneWidget);

    await tester.tap(find.text('Games').last);
    await tester.pumpAndSettle();
    expect(find.byType(GameCard), findsNWidgets(3));
    for (final name in ['Ludo', 'Word Battle', 'Color Clash']) {
      expect(find.descendant(of: find.byType(GamesTab), matching: find.text(name)), findsOneWidget);
    }

    // Game detail offers the three modes.
    await tester.tap(find.byKey(const Key('game-card-ludo')));
    await tester.pumpAndSettle();
    expect(find.text('Play vs AI'), findsOneWidget);
    await tester.scrollUntilVisible(find.text('How to play'), 300, scrollable: find.descendant(of: find.byType(GameDetailScreen), matching: find.byType(Scrollable)).first);
    expect(find.text('Play online', skipOffstage: false), findsOneWidget);
    expect(find.text('Play with friends', skipOffstage: false), findsOneWidget);
    expect(find.text('First rule of Ludo'), findsOneWidget);
  });

  testWidgets('Play vs AI creates an auto-start room and room_state opens the lobby', (tester) async {
    usePhoneSurface(tester);
    final socket = FakeSocket();
    final services = await makeServices(socket: socket, prefs: const {'pv.onboarded': true, 'pv.token': 'tok-123'});
    await tester.pumpWidget(GameHubApp(services: services, useGoogleFonts: false));
    await services.auth.restore();
    await tester.pumpAndSettle();

    await tester.tap(find.text('Games').last);
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('game-card-word-battle')));
    await tester.pumpAndSettle();
    await tester.ensureVisible(find.byKey(const Key('play-ai')));
    await tester.tap(find.byKey(const Key('play-ai')));
    await tester.pumpAndSettle();

    final create = socket.emitted.firstWhere((e) => e.event == 'create_room');
    expect(create.payload, {'gameType': 'word-battle', 'maxPlayers': 2, 'ai': ['medium'], 'autoStart': true});

    // The server answers with room_state; the app must open the room screen on its own.
    socket.addEvent('room_state', {
      'code': 'K7MQ2P',
      'gameType': 'word-battle',
      'status': 'lobby',
      'visibility': 'private',
      'hostId': 'u1',
      'maxPlayers': 2,
      'settings': {'rounds': 6, 'roundSeconds': 25, 'difficulty': 'mixed', 'hints': true},
      'yourSeat': 0,
      'rematchVotes': [],
      'seats': [
        {'seat': 0, 'userId': 'u1', 'name': 'amna', 'avatar': 'preset:owl', 'isAI': false, 'ready': true, 'connected': true, 'autopilot': false, 'isHost': true},
        {'seat': 1, 'userId': null, 'name': 'Robo', 'avatar': 'preset:robot', 'isAI': true, 'difficulty': 'medium', 'ready': true, 'connected': true, 'autopilot': false, 'isHost': false},
      ],
    });
    await tester.pumpAndSettle();
    expect(find.byType(RoomScreen), findsOneWidget);
    expect(find.text('K7MQ2P'), findsOneWidget);
    expect(find.text('amna (you)'), findsOneWidget);
    expect(find.text('Start game'), findsOneWidget);

    // room_closed closes the screen again and tells the user why.
    socket.addEvent('room_closed', {'code': 'K7MQ2P', 'reason': 'expired'});
    await tester.pumpAndSettle();
    expect(find.byType(RoomScreen), findsNothing);
    expect(find.text('The room expired.'), findsOneWidget);
  });
}
