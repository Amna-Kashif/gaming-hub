// Plays a short match to the end against a running server: game_finished, rewards, rematch.
// Skipped unless PLAYVERSE_SERVER is set (see server_smoke_test.dart).
@Tags(['integration'])
library;

import 'package:flutter_test/flutter_test.dart';
import 'package:playverse/core/models/game_views.dart';

import 'server_smoke_test.dart' show Player, server;

void main() {
  final skip = server == null ? 'Set PLAYVERSE_SERVER to run against a live server' : false;

  test('a 3-round Word Battle finishes: game_finished, rewards, history, then rematch', () async {
    final p = await Player.guest();
    addTearDown(p.dispose);

    final ack = await p.session.createRoom(
      gameType: 'word-battle',
      maxPlayers: 2,
      settings: {'rounds': 3, 'roundSeconds': 10, 'difficulty': 'easy', 'hints': true},
      ai: ['easy'],
      autoStart: true,
    );
    expect(ack.ok, isTrue, reason: ack.error);
    await p.until(() => p.session.game?.view is WbView, what: 'first round');
    expect((p.session.game!.view as WbView).totalRounds, 3);

    await p.until(() => p.session.finished != null && p.session.room?.isFinished == true, what: 'game_finished', timeout: const Duration(seconds: 75));
    final fin = p.session.finished!;
    final seat = p.session.room!.yourSeat!;
    expect(fin.gameType, 'word-battle');
    expect(fin.ranking, hasLength(2));
    expect(fin.scores.keys, containsAll(fin.ranking));
    expect(fin.winnerSeat, fin.ranking.first);
    expect(fin.rewards[seat], isNotNull);
    expect(fin.rewards[seat]!.xp, greaterThan(0));
    expect(fin.rewards[seat]!.newAchievements, contains('first-game'));
    final last = p.session.game!.view as WbView;
    expect(last.isFinished, isTrue);
    expect(last.reveal, isNotNull);

    // the stored result shows up in the REST data the dashboard and profile screens use
    final profile = await p.api.profile();
    expect(profile.matches, hasLength(1));
    expect(profile.matches.single.gameType, 'word-battle');
    expect(profile.matches.single.players, hasLength(2));
    expect(profile.user.totalGames, 1);
    expect(profile.achievements.map((a) => a.id), contains('first-game'));
    expect((await p.api.leaderboard(mode: 'casual')), isA<List>());

    // rematch: the only human votes, so a new match starts in the same room
    final code = p.session.room!.code;
    expect((await p.session.rematch()).ok, isTrue);
    await p.until(() => p.session.room?.isPlaying == true && p.session.game?.view?.isFinished == false, what: 'rematch to start');
    expect(p.session.room!.code, code);
    expect(p.session.finished, isNull);
    expect((p.session.game!.view as WbView).round, 1);
    await p.session.leaveRoom();
  }, skip: skip, timeout: const Timeout(Duration(minutes: 3)));
}
