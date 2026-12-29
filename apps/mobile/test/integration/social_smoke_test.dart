// v2 features against a running server: settings, challenges, live activity, room chat,
// quick chat, reactions, blocking, reports, skill matchmaking, end_match, return_to_lobby.
// Skipped unless PLAYVERSE_SERVER is set (see server_smoke_test.dart).
@Tags(['integration'])
library;

import 'package:flutter_test/flutter_test.dart';
import 'package:playverse/core/api_client.dart';
import 'package:playverse/core/models/game_views.dart';
import 'package:playverse/core/protocol.dart';

import 'server_smoke_test.dart' show Player, server;

/// A creates a private room, B joins by code. Returns once both see two seats.
Future<void> seatTogether(Player a, Player b, {String gameType = 'ludo'}) async {
  final created = await a.session.createRoom(gameType: gameType, maxPlayers: 2);
  expect(created.ok, isTrue, reason: created.error);
  await a.until(() => a.session.room != null, what: 'room_state for the host');
  expect((await b.session.joinRoom(a.session.room!.code)).ok, isTrue);
  await a.until(() => a.session.room!.seats.length == 2, what: 'guest seated (host view)');
  await b.until(() => b.session.room?.seats.length == 2, what: 'guest seated (guest view)');
}

const _pause = Duration(milliseconds: 400);

void main() {
  final skip = server == null ? 'Set PLAYVERSE_SERVER to run against a live server' : false;

  test('REST v2: settings round-trip, daily challenges, catalog activity, friends activity, blocks', () async {
    final p = await Player.guest();
    final other = await Player.guest();
    addTearDown(p.dispose);
    addTearDown(other.dispose);

    // settings: defaults, partial PATCH, persisted
    final defaults = await p.api.settings();
    expect(defaults.chatEnabled, isTrue);
    expect(defaults.friendRequests, 'everyone');
    expect(defaults.gameInvites, 'friends');
    expect(defaults.showOnline, isTrue);
    expect(defaults.favoriteGames, isEmpty);
    final patched = await p.api.updateSettings(favoriteGames: ['ludo', 'color-clash', 'ludo'], showOnline: false);
    expect(patched.favoriteGames, ['ludo', 'color-clash'], reason: 'the server de-duplicates');
    expect(patched.showOnline, isFalse);
    expect(patched.chatEnabled, isTrue, reason: 'untouched fields keep their value');
    final again = await p.api.settings();
    expect(again.favoriteGames, ['ludo', 'color-clash']);
    expect(again.showOnline, isFalse);
    await expectLater(p.api.updateSettings(friendRequests: 'sometimes'), throwsA(isA<ApiException>().having((e) => e.status, 'status', 400)));

    // friendRequests: 'nobody' is enforced by the server
    await p.api.updateSettings(friendRequests: 'nobody');
    await expectLater(other.api.sendFriendRequest(p.user.id), throwsA(isA<ApiException>().having((e) => e.status, 'status', 403)));
    await p.api.updateSettings(friendRequests: 'everyone');

    // challenges: three a day, same shape in /challenges and the dashboard
    final daily = await p.api.challenges();
    expect(daily.challenges, hasLength(3));
    expect(daily.day, matches(RegExp(r'^\d{4}-\d{2}-\d{2}$')));
    expect(daily.resetsAt, greaterThan(DateTime.now().millisecondsSinceEpoch));
    expect(daily.resetsAt - DateTime.now().millisecondsSinceEpoch, lessThanOrEqualTo(86400000));
    for (final c in daily.challenges) {
      expect(c.title, isNotEmpty);
      expect(c.description, isNotEmpty);
      expect(c.goal, greaterThan(0));
      expect(c.xp, greaterThan(0));
      expect(c.progress, 0);
      expect(c.completed, isFalse);
    }
    final dash = await p.api.dashboard();
    expect(dash.daily.challenges.map((c) => c.id), daily.challenges.map((c) => c.id));
    expect(dash.rating, 1000);
    expect(dash.winStreak, 0);
    final profile = await p.api.profile();
    expect(profile.rating, 1000);
    expect(profile.bestStreak, 0);

    // catalog: live numbers, never negative; this client is connected so online >= 1
    final catalog = await p.api.catalog();
    expect(catalog.online, greaterThanOrEqualTo(2));
    expect(catalog.games, hasLength(3));
    expect(catalog.games.every((g) => g.playing >= 0 && g.searching >= 0), isTrue);

    expect(await p.api.friendsActivity(), isEmpty, reason: 'no friends yet');

    // blocks: list, search hiding, friend requests refused, unblock
    expect(await p.api.blocks(), isEmpty);
    expect((await p.api.searchUsers(other.user.username)).map((u) => u.id), contains(other.user.id));
    await p.api.block(other.user.id);
    final blocked = await p.api.blocks();
    expect(blocked.single.id, other.user.id);
    expect(blocked.single.username, other.user.username);
    expect((await p.api.searchUsers(other.user.username)).map((u) => u.id), isNot(contains(other.user.id)), reason: 'blocked players are hidden from search');
    await expectLater(other.api.sendFriendRequest(p.user.id), throwsA(isA<ApiException>().having((e) => e.status, 'status', 403)));
    await p.api.unblock(other.user.id);
    expect(await p.api.blocks(), isEmpty);
    expect(await other.api.sendFriendRequest(p.user.id), 'pending');

    // reports
    await p.api.report(other.user.id, 'inappropriate-name', details: 'integration test');
    await expectLater(p.api.report(other.user.id, 'not-a-reason'), throwsA(isA<ApiException>().having((e) => e.status, 'status', 400)));
    await expectLater(p.api.report(p.user.id, 'other'), throwsA(isA<ApiException>()));
  }, skip: skip, timeout: const Timeout(Duration(minutes: 2)));

  test('room chat between two clients: text, quick chat, reaction, history on sync, chat off, block', () async {
    final a = await Player.guest();
    final b = await Player.guest();
    addTearDown(a.dispose);
    addTearDown(b.dispose);
    await seatTogether(a, b);
    final seatA = a.session.room!.yourSeat!;
    final seatB = b.session.room!.yourSeat!;

    // text
    expect((await a.session.sendChat('  hello from A  ')).ok, isTrue);
    await b.until(() => b.session.chat.any((m) => m.text == 'hello from A'), what: 'chat_message at B');
    await a.until(() => a.session.chat.any((m) => m.text == 'hello from A'), what: 'own chat_message echoed to A');
    final got = b.session.chat.firstWhere((m) => m.text == 'hello from A');
    expect(got.kind, 'text');
    expect(got.seat, seatA);
    expect(got.userId, a.user.id);
    expect(got.name, a.user.username);
    expect(b.session.unreadChat, greaterThanOrEqualTo(1), reason: 'B has the panel closed');
    expect(a.session.unreadChat, 0, reason: 'your own message is never unread');
    b.session.setChatOpen(true);
    expect(b.session.unreadChat, 0);

    // validation
    expect((await a.session.sendChat('')).ok, isFalse);
    expect((await a.session.sendChat('x' * 201)).ok, isFalse);

    // quick chat, by id
    expect((await b.session.sendQuickChat(2)).ok, isTrue);
    await a.until(() => a.session.chat.any((m) => m.kind == 'quick'), what: 'quick chat at A');
    final quick = a.session.chat.firstWhere((m) => m.kind == 'quick');
    expect(quick.text, quickChat[2]);
    expect(quick.seat, seatB);
    expect((await b.session.sendQuickChat(99)).ok, isFalse);

    // reaction
    expect((await a.session.sendReaction('clap')).ok, isTrue);
    await b.until(() => b.session.reactions[seatA]?.emote == 'clap', what: 'reaction at B');
    expect((await a.session.sendReaction('nonsense')).ok, isFalse);

    // chat_history is re-sent with every sync
    final before = b.session.chat.length;
    b.session.chat = const [];
    expect((await b.session.sync()).ok, isTrue);
    await b.until(() => b.session.chat.length == before, what: 'chat_history after sync_room');

    // chat off: B cannot send and no longer receives text; reactions still arrive
    await b.api.updateSettings(chatEnabled: false);
    final refused = await b.session.sendChat('should not go out');
    expect(refused.ok, isFalse);
    expect(refused.code, 'CHAT_DISABLED');
    final countB = b.session.chat.length;
    expect((await a.session.sendChat('B has chat off')).ok, isTrue);
    await a.until(() => a.session.chat.any((m) => m.text == 'B has chat off'), what: 'echo to A');
    await Future<void>.delayed(_pause);
    expect(b.session.chat.length, countB, reason: 'text is not delivered to a player who turned chat off');
    expect((await a.session.sendReaction('wow')).ok, isTrue);
    await b.until(() => b.session.reactions[seatA]?.emote == 'wow', what: 'reaction with chat off');
    await b.api.updateSettings(chatEnabled: true);

    // block: nothing from A reaches B any more (and nothing from B reaches A)
    await b.api.block(a.user.id);
    final countB2 = b.session.chat.length;
    final countA2 = a.session.chat.length;
    b.session.reactions.clear();
    expect((await a.session.sendChat('you cannot see this')).ok, isTrue);
    expect((await a.session.sendReaction('heart')).ok, isTrue);
    expect((await b.session.sendChat('nor this')).ok, isTrue);
    await Future<void>.delayed(_pause);
    expect(b.session.chat.where((m) => m.userId == a.user.id).length, b.session.chat.take(countB2).where((m) => m.userId == a.user.id).length, reason: 'chat from a blocked player is not delivered');
    expect(b.session.chat.any((m) => m.text == 'you cannot see this'), isFalse);
    expect(b.session.reactions[seatA], isNull, reason: 'reactions from a blocked player are not delivered');
    expect(a.session.chat.any((m) => m.text == 'nor this'), isFalse);
    expect(a.session.chat.length, countA2 + 1, reason: 'A still sees their own line');

    // the report takes its evidence from the server's copy of the chat
    await b.api.report(a.user.id, 'abusive-chat', details: 'integration test');

    await b.session.leaveRoom();
    await a.session.leaveRoom();
    expect(a.session.chat, isEmpty, reason: 'chat is dropped with the room');

    // a blocked player cannot join a room you are in
    final created = await b.session.createRoom(gameType: 'ludo', maxPlayers: 2);
    expect(created.ok, isTrue);
    await b.until(() => b.session.room != null, what: 'room for B');
    final join = await a.session.joinRoom(b.session.room!.code);
    expect(join.ok, isFalse, reason: 'A is blocked by B');
    await b.session.leaveRoom();
  }, skip: skip, timeout: const Timeout(Duration(minutes: 2)));

  test('skill matchmaking: queue_join { skill } is echoed and equal ratings are paired; live activity counts them', () async {
    final a = await Player.guest();
    final b = await Player.guest();
    addTearDown(a.dispose);
    addTearDown(b.dispose);

    expect((await a.session.queueJoin('word-battle', 2, skill: 'similar')).ok, isTrue);
    await a.until(() => a.session.queue.queued && a.session.queue.waiting != null, what: 'queue_status');
    expect(a.session.queue.skill, 'similar');
    final waiting = await a.api.catalog();
    expect(waiting.games.firstWhere((g) => g.id == 'word-battle').searching, greaterThanOrEqualTo(1));
    expect(waiting.games.firstWhere((g) => g.id == 'word-battle').activityLine, contains('searching'));

    expect((await b.session.queueJoin('word-battle', 2, skill: 'similar')).ok, isTrue);
    await a.until(() => a.session.room?.isPlaying == true && a.session.game?.view is WbView, what: 'A matched');
    await b.until(() => b.session.room?.isPlaying == true && b.session.game?.view is WbView, what: 'B matched');
    expect(a.session.room!.code, b.session.room!.code);
    expect(a.session.room!.visibility, 'public');
    final playing = await a.api.catalog();
    expect(playing.games.firstWhere((g) => g.id == 'word-battle').playing, greaterThanOrEqualTo(2));

    // ranked matches cannot be ended early, by anyone
    expect((await a.session.endMatch()).code, 'FORBIDDEN');
    expect((await b.session.endMatch()).code, 'FORBIDDEN');
    expect((await a.session.queueJoin('ludo', 2, skill: 'whatever')).ok, isFalse);
    await a.session.leaveRoom();
    await b.session.leaveRoom();
  }, skip: skip, timeout: const Timeout(Duration(minutes: 2)));

  test('end_match: only the host of a private room; everyone returns to the lobby with a system line', () async {
    final a = await Player.guest();
    final b = await Player.guest();
    addTearDown(a.dispose);
    addTearDown(b.dispose);
    await seatTogether(a, b);
    expect((await a.session.endMatch()).code, 'NOT_PLAYING');
    expect((await b.session.setReady(true)).ok, isTrue);
    await a.until(() => a.session.room!.seats.every((s) => s.ready), what: 'everyone ready');
    expect((await a.session.startGame()).ok, isTrue);
    await a.until(() => a.session.room!.isPlaying && a.session.game?.view is LudoView, what: 'A in match');
    await b.until(() => b.session.room!.isPlaying && b.session.game?.view is LudoView, what: 'B in match');
    expect((await a.session.returnToLobby()).code, 'NOT_FINISHED');

    expect((await b.session.endMatch()).code, 'FORBIDDEN');
    expect(b.session.room!.isPlaying, isTrue);
    expect((await a.session.endMatch()).ok, isTrue);
    await a.until(() => a.session.room!.isLobby, what: 'A back in the lobby');
    await b.until(() => b.session.room!.isLobby, what: 'B back in the lobby');
    expect(a.session.game, isNull);
    expect(a.session.finished, isNull, reason: 'no result is recorded');
    expect(a.session.room!.seats, hasLength(2));
    await b.until(() => b.session.chat.any((m) => m.isSystem), what: 'system chat line');
    final sys = b.session.chat.lastWhere((m) => m.isSystem);
    expect(sys.seat, isNull);
    expect(sys.userId, isNull);
    expect(sys.text, contains('ended the match'));
    expect((await a.api.profile()).matches, isEmpty, reason: 'an ended match is not in the history');

    // the room is usable again
    expect((await b.session.setReady(true)).ok, isTrue);
    await a.until(() => a.session.room!.seats.every((s) => s.ready), what: 'ready again');
    expect((await a.session.startGame()).ok, isTrue);
    await a.until(() => a.session.room!.isPlaying, what: 'second match');
    await b.session.leaveRoom();
    await a.session.leaveRoom();
  }, skip: skip, timeout: const Timeout(Duration(minutes: 2)));

  test('finished match: v2 rewards, daily progress, then return_to_lobby', () async {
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
    expect((await p.session.returnToLobby()).code, 'NOT_FINISHED');
    await p.until(() => p.session.finished != null && p.session.room?.isFinished == true, what: 'game_finished', timeout: const Duration(seconds: 75));

    final reward = p.session.finished!.rewards[p.session.room!.yourSeat!]!;
    expect(reward.xp, greaterThan(0));
    expect(reward.ratingDelta, 0, reason: 'rating only moves on ranked results');
    final daily = await p.api.challenges();
    final done = daily.challenges.where((c) => c.completed).map((c) => c.id).toSet();
    expect(reward.challengesCompleted.toSet(), done, reason: 'the reward lists exactly the challenges this match completed');
    for (final c in daily.challenges.where((c) => c.kind == 'play' && (c.game == null || c.game == 'word-battle'))) {
      expect(c.progress, 1, reason: '"${c.title}" counts a finished match');
    }
    expect((await p.api.profile()).rating, 1000);

    final code = p.session.room!.code;
    expect((await p.session.returnToLobby()).ok, isTrue);
    await p.until(() => p.session.room?.isLobby == true, what: 'lobby after the match');
    expect(p.session.room!.code, code);
    expect(p.session.game, isNull);
    expect(p.session.finished, isNull);
    expect(p.session.room!.amHost, isTrue);
    expect(p.session.room!.me!.ready, isTrue);
    expect((await p.session.returnToLobby()).code, 'NOT_FINISHED');
    await p.session.leaveRoom();
  }, skip: skip, timeout: const Timeout(Duration(minutes: 3)));
}
