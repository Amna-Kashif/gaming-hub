// Real end-to-end smoke test against a running GameHub server.
//
//   PLAYVERSE_SERVER=http://127.0.0.1:4100 flutter test test/integration/server_smoke_test.dart
//
// Skipped unless PLAYVERSE_SERVER is set. It uses the app's own ApiClient, SocketService and
// SessionState (no widgets), so it exercises the same code paths as the app.
@Tags(['integration'])
library;

import 'dart:async';
import 'dart:io';

import 'package:flutter/foundation.dart' show Listenable;
import 'package:flutter_test/flutter_test.dart';
import 'package:playverse/core/api_client.dart';
import 'package:playverse/core/models/game_views.dart';
import 'package:playverse/core/models/json.dart';
import 'package:playverse/core/socket_service.dart';
import 'package:playverse/core/models/models.dart' show User;
import 'package:playverse/state/session_state.dart';
import 'package:playverse/state/social_state.dart';

final String? server = Platform.environment['PLAYVERSE_SERVER'];

class Player {
  final ApiClient api;
  final SocketService socket;
  final SessionState session;
  final SocialState social;
  final User user;
  Player(this.api, this.socket, this.session, this.social, this.user);

  static Future<Player> guest() async {
    final api = ApiClient(baseUrl: '$server/api');
    final auth = await api.guest();
    expect(auth.token, isNotEmpty);
    expect(auth.user.isGuest, isTrue);
    api.token = auth.token;
    final socket = SocketService(url: server);
    final session = SessionState(socket);
    final social = SocialState(api, socket);
    final connected = socket.statusChanges.firstWhere((s) => s == SocketStatus.connected).timeout(const Duration(seconds: 10));
    socket.connect(auth.token);
    await connected;
    return Player(api, socket, session, social, auth.user);
  }

  /// Waits until [test] holds for the session state.
  Future<void> until(bool Function() test, {Listenable? on, String what = 'condition', Duration timeout = const Duration(seconds: 20)}) async {
    if (test()) return;
    final done = Completer<void>();
    void check() {
      if (!done.isCompleted && test()) done.complete();
    }

    (on ?? session).addListener(check);
    try {
      await done.future.timeout(timeout, onTimeout: () => fail('Timed out waiting for $what'));
    } finally {
      (on ?? session).removeListener(check);
    }
  }

  /// Reacts to state updates the way the app does: when it is our turn, send the action
  /// chosen by [choose] from the server view. Stops after [target] accepted actions.
  Future<List<Ack>> play<V extends GameView>(Json? Function(V view) choose, {required int target, Duration timeout = const Duration(seconds: 90)}) async {
    final acks = <Ack>[];
    final done = Completer<void>();
    var busy = false;
    var actedVersion = -1;

    Future<void> step() async {
      if (busy || done.isCompleted) return;
      final v = session.game?.view;
      if (v is! V || v.isFinished) {
        if (v != null && v.isFinished && !done.isCompleted) done.complete();
        return;
      }
      if (v.version == actedVersion) return;
      final action = choose(v);
      if (action == null) return;
      busy = true;
      actedVersion = v.version;
      final ack = await session.act(action);
      busy = false;
      acks.add(ack);
      if (!ack.ok) {
        if (!done.isCompleted) done.completeError(StateError('Server rejected $action: ${ack.code} ${ack.error}'));
        return;
      }
      if (acks.length >= target) {
        if (!done.isCompleted) done.complete();
      } else {
        unawaited(step());
      }
    }

    final sub = session.updates.listen((_) => step());
    unawaited(step());
    try {
      await done.future.timeout(timeout, onTimeout: () => fail('Only ${acks.length}/$target actions were accepted in time'));
    } finally {
      await sub.cancel();
    }
    return acks;
  }

  void dispose() {
    session.dispose();
    social.dispose();
    socket.dispose();
  }
}

void main() {
  final skip = server == null ? 'Set PLAYVERSE_SERVER (e.g. http://127.0.0.1:4100) to run against a live server' : false;

  test('REST: guest account, catalog, dashboard, profile, leaderboard, friends', () async {
    final p = await Player.guest();
    addTearDown(p.dispose);

    final me = await p.api.me();
    expect(me.isGuest, isTrue);
    expect(me.level, 1);

    final games = await p.api.games();
    expect(games.map((g) => g.id), containsAll(['ludo', 'word-battle', 'color-clash']));
    expect(games.every((g) => g.howToPlay.isNotEmpty && g.defaultSettings.isNotEmpty), isTrue);

    final dash = await p.api.dashboard();
    expect(dash.user.id, me.id);
    expect(dash.recommended, hasLength(3));
    expect(dash.activeRoom, isNull);
    expect(dash.user.xpForNext, greaterThan(0));

    final profile = await p.api.profile();
    expect(profile.allAchievements, isNotEmpty);
    expect(profile.achievements, isEmpty);

    expect(await p.api.leaderboard(period: 'weekly', game: 'ludo', mode: 'casual'), isA<List>());
    final friends = await p.api.friends();
    expect(friends.friends, isEmpty);
    expect(await p.api.invites(), isEmpty);
    expect(await p.api.recentPlayers(), isEmpty);

    final renamed = await p.api.updateProfile(avatar: 'dragon');
    expect(renamed.avatar, 'preset:dragon');

    // an invalid token is rejected with UNAUTHENTICATED
    final stranger = ApiClient(baseUrl: '$server/api')..token = 'not-a-real-token';
    await expectLater(stranger.me(), throwsA(isA<ApiException>().having((e) => e.isUnauthenticated, 'isUnauthenticated', isTrue)));
  }, skip: skip);

  test('Ludo vs AI: create room with autoStart, receive game_state_update, play legal actions', () async {
    final p = await Player.guest();
    addTearDown(p.dispose);

    final ack = await p.session.createRoom(gameType: 'ludo', maxPlayers: 2, ai: ['easy'], autoStart: true);
    expect(ack.ok, isTrue, reason: ack.error);
    final code = asString(asJson(ack.data)['code']);
    expect(code, hasLength(6));

    await p.until(() => p.session.room?.status == 'playing' && p.session.game?.view is LudoView, what: 'room_state=playing + game_state_update');
    final room = p.session.room!;
    expect(room.code, code);
    expect(room.seats, hasLength(2));
    expect(room.seats.where((s) => s.isAI), hasLength(1));
    expect(room.yourSeat, isNotNull);

    final first = p.session.game!.view as LudoView;
    expect(first.yourSeat, room.yourSeat);
    expect(first.players, hasLength(2));
    expect(first.players.every((pl) => pl.tokens.length == 4), isTrue);
    expect(p.session.clockOffset.abs(), lessThan(5000));
    expect(first.deadline! - p.session.serverNow, inInclusiveRange(0, first.turnSeconds * 1000 + 500));

    // Play the way the app does: roll on our turn, move a token the server listed as legal.
    final acks = await p.play<LudoView>(
      (v) => !v.myTurn ? null : (v.phase == 'roll' ? {'type': 'roll'} : {'type': 'move', 'token': v.legal.first}),
      target: 6,
    );
    expect(acks.where((a) => a.ok), hasLength(6));
    expect(p.session.game!.view!.version, greaterThan(first.version));

    // A replayed (lower) seq must be rejected.
    final replay = await p.socket.emit('make_move', {
      'action': {'type': 'roll'},
      'seq': 1,
    });
    expect(replay.ok, isFalse);
    expect(replay.code, 'REPLAY');

    // Dashboard reports the running room for the Rejoin banner; sync re-pushes the state.
    final dash = await p.api.dashboard();
    expect(dash.activeRoom?.code, code);
    expect((await p.session.sync()).ok, isTrue);

    final left = await p.session.leaveRoom();
    expect(left.ok, isTrue, reason: left.error);
    expect(p.session.room, isNull);
  }, skip: skip, timeout: const Timeout(Duration(minutes: 3)));

  test('Color Clash vs AI: only cards from view.playable are played', () async {
    final p = await Player.guest();
    addTearDown(p.dispose);

    final ack = await p.session.createRoom(gameType: 'color-clash', maxPlayers: 3, ai: ['easy', 'medium'], autoStart: true);
    expect(ack.ok, isTrue, reason: ack.error);
    await p.until(() => p.session.game?.view is CcView, what: 'Color Clash view');
    final first = p.session.game!.view as CcView;
    expect(first.hand, hasLength(7));
    expect(first.players, hasLength(3));
    expect(first.top.kind, 'num');

    final acks = await p.play<CcView>((v) {
      if (!v.myTurn) return null;
      if (v.playable.isNotEmpty) {
        final card = v.hand.firstWhere((c) => c.id == v.playable.first);
        return {'type': 'play', 'cardId': card.id, if (card.isWild) 'color': 'azure', 'declare': true};
      }
      return {'type': v.phase == 'drawn' ? 'pass' : 'draw'};
    }, target: 4);
    expect(acks.where((a) => a.ok), hasLength(4));
    await p.session.leaveRoom();
  }, skip: skip, timeout: const Timeout(Duration(minutes: 3)));

  test('Word Battle vs AI: hint and answer are accepted, the answer stays hidden during the round', () async {
    final p = await Player.guest();
    addTearDown(p.dispose);

    final ack = await p.session.createRoom(gameType: 'word-battle', maxPlayers: 2, ai: ['easy'], autoStart: true);
    expect(ack.ok, isTrue, reason: ack.error);
    await p.until(() => p.session.game?.view is WbView, what: 'Word Battle view');
    final v = p.session.game!.view as WbView;
    expect(v.phase, 'round');
    expect(v.round, 1);
    expect(v.reveal, isNull);
    expect(v.challenge.pattern, hasLength(v.challenge.length));
    expect(v.you!.attemptsLeft, 8);

    final answers = <Json>[];
    final sub = p.session.updates.listen((u) => answers.addAll(u.events.where((e) => e['type'] == 'answer' && e['seat'] == v.yourSeat)));
    addTearDown(sub.cancel);

    final hint = await p.session.act({'type': 'hint'});
    expect(hint.ok, isTrue, reason: hint.error);
    await p.until(() => (p.session.game!.view as WbView).you!.hintsLeft == v.you!.hintsLeft - 1, what: 'hint to be applied');
    expect((p.session.game!.view as WbView).challenge.pattern.whereType<String>(), isNotEmpty);

    final wrong = await p.session.act({'type': 'answer', 'text': 'zzzzzz'});
    expect(wrong.ok, isTrue, reason: wrong.error);
    await p.until(() => answers.isNotEmpty, what: 'answer event');
    expect(answers.first['correct'], isFalse);
    expect((p.session.game!.view as WbView).you!.attemptsLeft, 7);

    // The round ends by clock or when everyone has answered; the reveal then carries the word.
    await p.until(() => (p.session.game!.view as WbView).reveal != null, what: 'reveal', timeout: const Duration(seconds: 40));
    final reveal = (p.session.game!.view as WbView).reveal!;
    expect(reveal.answer, hasLength(v.challenge.length));
    expect(reveal.results, hasLength(2));
    await p.session.leaveRoom();
  }, skip: skip, timeout: const Timeout(Duration(minutes: 3)));

  test('socket handshake with a bad token is rejected as UNAUTHENTICATED', () async {
    final socket = SocketService(url: server);
    addTearDown(socket.dispose);
    final rejected = Completer<void>();
    socket.onUnauthenticated = () {
      if (!rejected.isCompleted) rejected.complete();
    };
    socket.connect('not-a-real-token');
    await rejected.future.timeout(const Duration(seconds: 10));
    expect(socket.isConnected, isFalse);
  }, skip: skip);
}
