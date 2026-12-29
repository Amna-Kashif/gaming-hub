// Two real clients against a running server: friends, invitations, lobby controls, matchmaking.
// Skipped unless PLAYVERSE_SERVER is set (see server_smoke_test.dart).
@Tags(['integration'])
library;

import 'package:flutter_test/flutter_test.dart';
import 'package:playverse/core/models/game_views.dart';
import 'package:playverse/core/models/models.dart';

import 'server_smoke_test.dart' show Player, server;

void main() {
  final skip = server == null ? 'Set PLAYVERSE_SERVER to run against a live server' : false;

  test('friends → invite → private lobby (AI, kick, settings, ready) → start', () async {
    final a = await Player.guest();
    final b = await Player.guest();
    addTearDown(a.dispose);
    addTearDown(b.dispose);
    await a.social.load();
    await b.social.load();

    // search + friend request, delivered live via friends_changed
    final found = await a.social.search(b.user.username);
    expect(found.map((p) => p.id), contains(b.user.id));
    expect(await a.social.sendRequest(b.user.id), 'pending');
    expect(a.social.bundle.outgoing.single.id, b.user.id);
    await b.until(() => b.social.bundle.incoming.isNotEmpty, on: b.social, what: 'incoming friend request (friends_changed)');
    await b.social.accept(b.social.bundle.incoming.single.requestId!);
    await a.until(() => a.social.isFriend(b.user.id), on: a.social, what: 'accepted friendship (friends_changed)');
    expect(a.social.bundle.friends.single.online, isTrue);

    // private room with host controls
    final created = await a.session.createRoom(gameType: 'ludo', maxPlayers: 2);
    expect(created.ok, isTrue, reason: created.error);
    await a.until(() => a.session.room != null, what: 'room_state');
    expect(a.session.room!.isLobby, isTrue);
    expect(a.session.room!.amHost, isTrue);

    expect((await a.session.addAi('hard')).ok, isTrue);
    await a.until(() => a.session.room!.seats.length == 2, what: 'AI seat');
    final ai = a.session.room!.seats.firstWhere((s) => s.isAI);
    expect(ai.difficulty, 'hard');
    expect((await a.session.addAi('easy')).code, 'FULL');
    expect((await a.session.kick(ai.seat)).ok, isTrue);
    await a.until(() => a.session.room!.seats.length == 1, what: 'AI kicked');

    final settings = await a.session.updateSettings(settings: {...a.session.room!.settings, 'turnSeconds': 45, 'blocks': true});
    expect(settings.ok, isTrue, reason: settings.error);
    await a.until(() => a.session.room!.settings['turnSeconds'] == 45, what: 'settings update');
    expect(a.session.room!.settings['blocks'], isTrue);
    expect((await a.session.updateSettings(maxPlayers: 3)).ok, isTrue);
    await a.until(() => a.session.room!.maxPlayers == 3, what: 'table size');

    // invitation arrives over the socket and is listed by the REST API
    final invites = <GameInvite>[];
    final sub = b.social.inviteArrived.listen(invites.add);
    addTearDown(sub.cancel);
    expect((await a.session.inviteFriend(b.user.id)).ok, isTrue);
    await b.until(() => b.social.invites.isNotEmpty, on: b.social, what: 'invite_received');
    await Future<void>.delayed(const Duration(milliseconds: 50)); // let the banner stream deliver
    expect(invites.single.roomCode, a.session.room!.code);
    expect(invites.single.fromName, a.user.username);
    expect((await b.api.invites()).single.roomCode, a.session.room!.code);

    // joining by code, readiness, start
    expect((await b.session.joinRoom(invites.single.roomCode.toLowerCase())).ok, isTrue);
    await a.until(() => a.session.room!.seats.length == 2, what: 'B seated');
    expect((await a.session.startGame()).code, 'NOT_READY');
    expect((await b.session.setReady(true)).ok, isTrue);
    await a.until(() => a.session.room!.seats.every((s) => s.ready), what: 'everyone ready');
    expect((await b.session.startGame()).code, 'FORBIDDEN');
    expect((await a.session.startGame()).ok, isTrue);
    await a.until(() => a.session.room!.isPlaying && a.session.game?.view is LudoView, what: 'A in match');
    await b.until(() => b.session.room!.isPlaying && b.session.game?.view is LudoView, what: 'B in match');
    final va = a.session.game!.view as LudoView;
    final vb = b.session.game!.view as LudoView;
    expect(va.turnSeconds, 45);
    expect(va.yourSeat, isNot(vb.yourSeat));
    expect(va.turnSeat, vb.turnSeat);

    // B leaves mid-match: the room is gone for B, A keeps playing against the server-driven seat
    expect((await b.session.leaveRoom()).ok, isTrue);
    expect(b.session.room, isNull);
    await a.session.leaveRoom();
  }, skip: skip, timeout: const Timeout(Duration(minutes: 2)));

  test('public matchmaking pairs two players waiting for the same game and table size', () async {
    final a = await Player.guest();
    final b = await Player.guest();
    addTearDown(a.dispose);
    addTearDown(b.dispose);

    expect((await a.session.queueJoin('color-clash', 2)).ok, isTrue);
    await a.until(() => a.session.queue.queued && a.session.queue.waiting == 1, what: 'queue_status');
    expect((await a.session.queueLeave()).ok, isTrue);
    expect(a.session.queue.queued, isFalse);

    expect((await a.session.queueJoin('color-clash', 2)).ok, isTrue);
    expect((await b.session.queueJoin('color-clash', 2)).ok, isTrue);
    await a.until(() => a.session.room?.isPlaying == true && a.session.game?.view is CcView, what: 'A matched');
    await b.until(() => b.session.room?.isPlaying == true && b.session.game?.view is CcView, what: 'B matched');
    expect(a.session.room!.code, b.session.room!.code);
    expect(a.session.room!.visibility, 'public');
    expect(a.session.queue.queued, isFalse);
    final ha = (a.session.game!.view as CcView).hand.map((c) => c.id).toSet();
    final hb = (b.session.game!.view as CcView).hand.map((c) => c.id).toSet();
    expect(ha.intersection(hb), isEmpty, reason: 'each client only ever sees its own hand');
    await a.session.leaveRoom();
    await b.session.leaveRoom();
  }, skip: skip, timeout: const Timeout(Duration(minutes: 2)));
}
