
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:playverse/core/models/game_views.dart';
import 'package:playverse/core/models/json.dart';
import 'package:playverse/core/models/room.dart';
import 'package:playverse/features/game/color_clash_game.dart';
import 'package:playverse/features/game/ludo_game.dart';
import 'package:playverse/features/game/word_battle_game.dart';

import 'support.dart';

RoomView room(String gameType, {int seats = 2}) => RoomView.fromJson({
      'code': 'K7MQ2P',
      'gameType': gameType,
      'status': 'playing',
      'visibility': 'private',
      'hostId': 'u1',
      'maxPlayers': seats,
      'settings': <String, dynamic>{},
      'yourSeat': 0,
      'rematchVotes': <int>[],
      'seats': [
        {'seat': 0, 'userId': 'u1', 'name': 'amna', 'avatar': 'preset:owl', 'isAI': false, 'ready': true, 'connected': true, 'autopilot': false, 'isHost': true},
        for (var i = 1; i < seats; i++)
          {'seat': i, 'userId': null, 'name': 'Robo$i', 'avatar': 'preset:robot', 'isAI': true, 'difficulty': 'easy', 'ready': true, 'connected': true, 'autopilot': false, 'isHost': false},
      ],
    });

LudoView ludo({required String phase, int? dice, List<int> legal = const [], int turnSeat = 0, int version = 5}) => LudoView.fromJson({
      'game': 'ludo',
      'settings': {'turnSeconds': 30},
      'players': [
        {'seat': 0, 'color': 0, 'tokens': [-1, 5, 5, 56], 'colorName': 'red', 'home': 1},
        {'seat': 1, 'color': 2, 'tokens': [-1, -1, 12, 0], 'colorName': 'yellow', 'home': 0},
      ],
      'turnSeat': turnSeat,
      'phase': phase,
      'dice': dice,
      'sixes': 0,
      'legal': legal,
      'deadline': DateTime.now().millisecondsSinceEpoch + 20000,
      'winner': null,
      'startedAt': 0,
      'lastMove': null,
      'version': version,
      'yourSeat': 0,
    });

void main() {
  group('Ludo', () {
    testWidgets('roll phase: the Roll button sends {type: roll} with a seq', (tester) async {
      usePhoneSurface(tester);
      final socket = FakeSocket();
      final services = await makeServices(socket: socket);
      await tester.pumpWidget(host(services, LudoGame(room: room('ludo'), view: ludo(phase: 'roll'))));
      await tester.pump();

      expect(find.text('Roll the dice'), findsOneWidget);
      expect(find.bySemanticsLabel(RegExp('token')), findsNWidgets(8));
      await tester.tap(find.byKey(const Key('ludo-roll')));
      await tester.pump();
      expect(socket.actions, [
        {'type': 'roll'},
      ]);
      expect(socket.emitted.single.payload['seq'], greaterThan(1700000000000));
    });

    testWidgets('move phase with two legal tokens waits for a tap and sends that token', (tester) async {
      usePhoneSurface(tester);
      final socket = FakeSocket();
      final services = await makeServices(socket: socket);
      await tester.pumpWidget(host(services, LudoGame(room: room('ludo'), view: ludo(phase: 'move', dice: 6, legal: [0, 1]))));
      await tester.pump(const Duration(seconds: 2));
      expect(socket.actions, isEmpty, reason: 'two legal tokens: the player chooses');
      expect(find.bySemanticsLabel(RegExp('can move')), findsNWidgets(2));

      await tester.tap(find.bySemanticsLabel('You token 1, can move'));
      await tester.pump();
      expect(socket.actions, [
        {'type': 'move', 'token': 0},
      ]);
    });

    testWidgets('exactly one legal token is sent automatically, once', (tester) async {
      usePhoneSurface(tester);
      final socket = FakeSocket();
      final services = await makeServices(socket: socket);
      await tester.pumpWidget(host(services, LudoGame(room: room('ludo'), view: ludo(phase: 'move', dice: 3, legal: [2]))));
      await tester.pump(const Duration(seconds: 2));
      await tester.pump(const Duration(seconds: 2));
      expect(socket.actions, [
        {'type': 'move', 'token': 2},
      ]);
    });

    testWidgets("nothing is sent on an opponent's turn", (tester) async {
      usePhoneSurface(tester);
      final socket = FakeSocket();
      final services = await makeServices(socket: socket);
      await tester.pumpWidget(host(services, LudoGame(room: room('ludo'), view: ludo(phase: 'roll', turnSeat: 1))));
      await tester.pump(const Duration(seconds: 2));
      expect(tester.widget<FilledButton>(find.byKey(const Key('ludo-roll'))).onPressed, isNull);
      expect(find.text('Waiting for Robo1'), findsOneWidget);
      expect(socket.emitted, isEmpty);
    });
  });

  group('Color Clash', () {
    CcView view({List<int> playable = const [12, 105], int? vulnerable, String phase = 'play', int? drawn, int turnSeat = 0}) => CcView.fromJson({
          'game': 'color-clash',
          'settings': {'turnSeconds': 30, 'lastCardCall': true},
          'players': [
            {'seat': 0, 'cardCount': 3, 'declared': false},
            {'seat': 1, 'cardCount': 1, 'declared': false},
            {'seat': 2, 'cardCount': 6, 'declared': false},
          ],
          'hand': [
            {'id': 12, 'color': 'coral', 'kind': 'num', 'value': 6},
            {'id': 105, 'color': 'wild', 'kind': 'wild4'},
            {'id': 44, 'color': 'azure', 'kind': 'reverse'},
          ],
          'playable': playable,
          'top': {'id': 3, 'color': 'coral', 'kind': 'skip'},
          'color': 'coral',
          'deckCount': 71,
          'turnSeat': turnSeat,
          'dir': 1,
          'phase': phase,
          'pendingDraw': 0,
          'drawnCardId': drawn,
          'vulnerable': vulnerable,
          'deadline': DateTime.now().millisecondsSinceEpoch + 20000,
          'winner': null,
          'startedAt': 0,
          'version': 9,
          'yourSeat': 0,
        });

    testWidgets('playing a wild asks for a colour and sends it', (tester) async {
      usePhoneSurface(tester);
      final socket = FakeSocket();
      final services = await makeServices(socket: socket);
      await tester.pumpWidget(host(services, ColorClashGame(room: room('color-clash', seats: 3), view: view())));
      await tester.pump();

      expect(find.byType(ClashCard), findsNWidgets(4)); // 3 in hand + discard top
      await tester.tap(find.byKey(const Key('cc-card-105')));
      await tester.pumpAndSettle();
      expect(find.text('Choose the next colour'), findsOneWidget);
      await tester.tap(find.byKey(const Key('pick-azure')));
      await tester.pumpAndSettle();
      expect(socket.actions, [
        {'type': 'play', 'cardId': 105, 'color': 'azure'},
      ]);
    });

    testWidgets('a card the server did not list as playable is not sent', (tester) async {
      usePhoneSurface(tester);
      final socket = FakeSocket();
      final services = await makeServices(socket: socket);
      await tester.pumpWidget(host(services, ColorClashGame(room: room('color-clash', seats: 3), view: view())));
      await tester.pump();
      await tester.tap(find.byKey(const Key('cc-card-44')));
      await tester.pump();
      expect(socket.actions, isEmpty);
      expect(find.text("That card can't be played right now."), findsOneWidget);
      await tester.pump(const Duration(seconds: 5));
    });

    testWidgets('Catch!, Draw and Pass send their actions', (tester) async {
      usePhoneSurface(tester);
      final socket = FakeSocket();
      final services = await makeServices(socket: socket);
      await tester.pumpWidget(host(services, ColorClashGame(room: room('color-clash', seats: 3), view: view(vulnerable: 1, playable: const []))));
      await tester.pump();
      expect(find.text('No playable card — draw one'), findsOneWidget);
      await tester.tap(find.byKey(const Key('catch-1')));
      await tester.pump();
      expect(socket.actions.last, {'type': 'catch', 'target': 1});

      // a new version re-enables the controls
      await tester.pumpWidget(host(services, ColorClashGame(room: room('color-clash', seats: 3), view: CcView.fromJson({..._raw(view(playable: const [])), 'version': 10}))));
      await tester.pump();
      await tester.tap(find.byKey(const Key('cc-draw')));
      await tester.pump();
      expect(socket.actions.last, {'type': 'draw'});

      await tester.pumpWidget(host(services, ColorClashGame(room: room('color-clash', seats: 3), view: CcView.fromJson({..._raw(view(phase: 'drawn', drawn: 12, playable: const [12])), 'version': 11}))));
      await tester.pump();
      expect(find.text('Drawn'), findsOneWidget);
      await tester.tap(find.byKey(const Key('cc-pass')));
      await tester.pump();
      expect(socket.actions.last, {'type': 'pass'});
    });
  });

  group('Word Battle', () {
    WbView view({bool answered = false}) => WbView.fromJson({
          'game': 'word-battle',
          'settings': {'rounds': 6, 'roundSeconds': 25, 'difficulty': 'mixed', 'hints': true},
          'round': 2,
          'totalRounds': 6,
          'phase': 'round',
          'challenge': {
            'type': 'scramble',
            'category': 'nature',
            'difficulty': 'easy',
            'length': 6,
            'clues': <String>[],
            'definition': null,
            'scrambled': 'tnalep',
            'pattern': ['p', null, null, null, null, null],
          },
          'roundStart': DateTime.now().millisecondsSinceEpoch - 5000,
          'roundEnd': DateTime.now().millisecondsSinceEpoch + 20000,
          'deadline': DateTime.now().millisecondsSinceEpoch + 20000,
          'players': [
            {'seat': 0, 'score': 140, 'streak': 1, 'answered': answered, 'correct': 1},
            {'seat': 1, 'score': 95, 'streak': 0, 'answered': true, 'correct': 1},
          ],
          'you': {'answered': answered, 'gained': answered ? 120 : 0, 'hintsLeft': 1, 'attemptsLeft': 7},
          'reveal': null,
          'winner': null,
          'startedAt': 0,
          'version': 4,
          'yourSeat': 0,
        });

    testWidgets('submits the typed answer and requests hints', (tester) async {
      usePhoneSurface(tester);
      final socket = FakeSocket();
      final services = await makeServices(socket: socket);
      await tester.pumpWidget(host(services, WordBattleGame(room: room('word-battle'), view: view())));
      await tester.pump();

      expect(find.text('Round 2 of 6'), findsOneWidget);
      expect(find.text('Unscramble the letters'), findsOneWidget);
      expect(find.text('P'), findsNWidgets(2)); // scrambled tile + hinted slot
      expect(find.text('7 attempts left'), findsOneWidget);

      await tester.enterText(find.byKey(const Key('wb-input')), '  Planet ');
      await tester.tap(find.byKey(const Key('wb-submit')));
      await tester.pump();
      expect(socket.actions.last, {'type': 'answer', 'text': 'Planet'});

      await tester.tap(find.byKey(const Key('wb-hint')));
      await tester.pump();
      expect(socket.actions.last, {'type': 'hint'});

      final seqs = [for (final e in socket.emitted) e.payload['seq'] as int];
      expect(seqs[1], greaterThan(seqs[0]), reason: 'seq must strictly increase');
    });

    testWidgets('after a correct answer the input is replaced by the result', (tester) async {
      usePhoneSurface(tester);
      final services = await makeServices();
      await tester.pumpWidget(host(services, WordBattleGame(room: room('word-battle'), view: view(answered: true))));
      await tester.pump();
      expect(find.byKey(const Key('wb-input')), findsNothing);
      expect(find.textContaining('Correct! +120 points'), findsOneWidget);
    });
  });
}

/// Re-serialises a parsed view's essentials so a test can bump the version.
Json _raw(CcView v) => {
      'game': 'color-clash',
      'settings': {'turnSeconds': v.turnSeconds, 'lastCardCall': v.lastCardCall},
      'players': [for (final p in v.players) {'seat': p.seat, 'cardCount': p.cardCount, 'declared': p.declared}],
      'hand': [for (final c in v.hand) {'id': c.id, 'color': c.color, 'kind': c.kind, 'value': c.value}],
      'playable': v.playable,
      'top': {'id': v.top.id, 'color': v.top.color, 'kind': v.top.kind, 'value': v.top.value},
      'color': v.color,
      'deckCount': v.deckCount,
      'turnSeat': v.turnSeat,
      'dir': v.dir,
      'phase': v.phase,
      'pendingDraw': v.pendingDraw,
      'drawnCardId': v.drawnCardId,
      'vulnerable': v.vulnerable,
      'deadline': v.deadline,
      'winner': v.winner,
      'startedAt': 0,
      'version': v.version,
      'yourSeat': v.yourSeat,
    };
