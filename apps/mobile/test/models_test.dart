import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:playverse/core/models/game_views.dart';
import 'package:playverse/core/models/models.dart';
import 'package:playverse/core/models/room.dart';

Json decode(String s) => asJson(jsonDecode(s));

const ludoUpdate = '''
{"code":"K7MQ2P","gameType":"ludo","version":14,"serverTime":1766340000500,
 "view":{"game":"ludo",
  "settings":{"releaseOn":"six","sixGrantsExtraTurn":true,"captureGrantsExtraTurn":true,"homeGrantsExtraTurn":true,"threeSixesForfeit":true,"blocks":false,"turnSeconds":30},
  "players":[{"seat":0,"color":0,"tokens":[-1,5,51,56],"colorName":"red","home":1},
             {"seat":1,"color":2,"tokens":[-1,-1,12,0],"colorName":"yellow","home":0}],
  "turnSeat":0,"phase":"move","dice":6,"sixes":1,"legal":[0,1],"deadline":1766340030000,"winner":null,"startedAt":1766339900000,
  "lastMove":{"seat":1,"token":2,"from":8,"to":12,"captured":[{"seat":0,"token":0}]},"version":14,"yourSeat":0},
 "events":[{"type":"rolled","seat":0,"dice":6}]}
''';

const clashUpdate = '''
{"code":"ABCD23","gameType":"color-clash","version":9,"serverTime":1766340000000,
 "view":{"game":"color-clash",
  "settings":{"handSize":7,"stacking":false,"drawUntilPlayable":false,"lastCardCall":true,"turnSeconds":30},
  "players":[{"seat":0,"cardCount":3,"declared":false},{"seat":1,"cardCount":1,"declared":false},{"seat":2,"cardCount":6,"declared":false}],
  "hand":[{"id":12,"color":"coral","kind":"num","value":6},{"id":105,"color":"wild","kind":"wild4"},{"id":44,"color":"azure","kind":"reverse"}],
  "playable":[12,105],
  "top":{"id":3,"color":"coral","kind":"skip"},"color":"coral","deckCount":71,"turnSeat":0,"dir":-1,"phase":"play",
  "pendingDraw":0,"drawnCardId":null,"vulnerable":1,"deadline":1766340030000,"winner":null,"startedAt":1766339900000,"version":9,"yourSeat":0},
 "events":[{"type":"played","seat":2,"card":{"id":3,"color":"coral","kind":"skip"},"color":"coral"},{"type":"skipped","seat":1},{"type":"turn","seat":0}]}
''';

const wordRound = '''
{"code":"WXYZ34","gameType":"word-battle","version":4,"serverTime":1766340005000,
 "view":{"game":"word-battle","settings":{"rounds":6,"roundSeconds":25,"difficulty":"mixed","hints":true},
  "round":2,"totalRounds":6,"phase":"round",
  "challenge":{"type":"missing","category":"nature","difficulty":"easy","length":6,"clues":[],"definition":null,"scrambled":null,
               "pattern":["p",null,"a",null,"e","t"]},
  "roundStart":1766340000000,"roundEnd":1766340025000,"deadline":1766340025000,
  "players":[{"seat":0,"score":140,"streak":1,"answered":false,"correct":1},{"seat":1,"score":95,"streak":0,"answered":true,"correct":1}],
  "you":{"answered":false,"gained":0,"hintsLeft":1,"attemptsLeft":7},
  "reveal":null,"winner":null,"startedAt":1766339970000,"version":4,"yourSeat":0},
 "events":[{"type":"answer","seat":0,"correct":false}]}
''';

const wordReveal = '''
{"game":"word-battle","settings":{"rounds":3,"roundSeconds":25,"difficulty":"hard","hints":false},
 "round":3,"totalRounds":3,"phase":"finished",
 "challenge":{"type":"guess","category":"space","difficulty":"hard","length":6,"clues":["It orbits a star","Earth is one","There are eight nearby"],
              "definition":"A large body orbiting a star.","scrambled":null,"pattern":["p","l","a","n","e","t"]},
 "roundStart":1,"roundEnd":2,"deadline":null,
 "players":[{"seat":0,"score":310,"streak":2,"answered":true,"correct":2},{"seat":1,"score":120,"streak":0,"answered":false,"correct":1}],
 "you":{"answered":true,"gained":170,"hintsLeft":0,"attemptsLeft":6},
 "reveal":{"answer":"planet","definition":"A large body orbiting a star.","results":[{"seat":0,"correct":true,"gained":170,"timeMs":4200},{"seat":1,"correct":false,"gained":0,"timeMs":null}]},
 "winner":0,"startedAt":0,"version":22,"yourSeat":0}
''';

void main() {
  group('game_state_update parsing', () {
    test('Ludo view', () {
      final u = GameUpdate.fromJson(decode(ludoUpdate));
      expect(u.code, 'K7MQ2P');
      expect(u.serverTime, 1766340000500);
      expect(u.events.single['type'], 'rolled');
      final v = u.view as LudoView;
      expect(v.players, hasLength(2));
      expect(v.players[0].tokens, [-1, 5, 51, 56]);
      expect(v.players[0].home, 1);
      expect(v.players[1].color, 2);
      expect(v.players[1].colorName, 'yellow');
      expect(v.phase, 'move');
      expect(v.dice, 6);
      expect(v.legal, [0, 1]);
      expect(v.myTurn, isTrue);
      expect(v.isFinished, isFalse);
      expect(v.turnSeconds, 30);
      expect(v.lastMove!.captured, 1);
      expect(v.lastMove!.to, 12);
      expect(v.winner, isNull);
    });

    test('Color Clash view', () {
      final u = GameUpdate.fromJson(decode(clashUpdate));
      final v = u.view as CcView;
      expect(v.hand.map((c) => c.id), [12, 105, 44]);
      expect(v.hand[0].value, 6);
      expect(v.hand[1].isWild, isTrue);
      expect(v.hand[1].kind, 'wild4');
      expect(v.hand[1].value, isNull);
      expect(v.playable, [12, 105]);
      expect(v.top.kind, 'skip');
      expect(v.color, 'coral');
      expect(v.dir, -1);
      expect(v.vulnerable, 1);
      expect(v.drawnCardId, isNull);
      expect(v.myTurn, isTrue);
      expect(v.me!.cardCount, 3);
      expect(v.lastCardCall, isTrue);
      expect(v.players[1].cardCount, 1);
      expect(u.events, hasLength(3));
    });

    test('Word Battle round view hides the answer', () {
      final u = GameUpdate.fromJson(decode(wordRound));
      final v = u.view as WbView;
      expect(v.round, 2);
      expect(v.totalRounds, 6);
      expect(v.phase, 'round');
      expect(v.challenge.type, 'missing');
      expect(v.challenge.pattern, ['p', null, 'a', null, 'e', 't']);
      expect(v.challenge.length, 6);
      expect(v.you!.hintsLeft, 1);
      expect(v.you!.attemptsLeft, 7);
      expect(v.reveal, isNull);
      expect(v.hintsEnabled, isTrue);
      expect(v.roundEnd - v.roundStart, 25000);
      expect(v.players[1].answered, isTrue);
    });

    test('Word Battle finished view carries the reveal', () {
      final v = GameView.parse(decode(wordReveal)) as WbView;
      expect(v.isFinished, isTrue);
      expect(v.winner, 0);
      expect(v.hintsEnabled, isFalse);
      expect(v.challenge.clues, hasLength(3));
      expect(v.reveal!.answer, 'planet');
      expect(v.reveal!.results[0].timeMs, 4200);
      expect(v.reveal!.results[1].timeMs, isNull);
      expect(v.reveal!.results[1].correct, isFalse);
    });

    test('unknown game yields no view instead of throwing', () {
      final u = GameUpdate.fromJson({'code': 'X', 'gameType': 'chess', 'view': {'game': 'chess'}, 'events': []});
      expect(u.view, isNull);
    });
  });

  group('room payloads', () {
    test('RoomView', () {
      final r = RoomView.fromJson(decode('''
        {"code":"K7MQ2P","gameType":"ludo","status":"lobby","visibility":"private","hostId":"u1","maxPlayers":3,
         "settings":{"turnSeconds":30,"blocks":false},"yourSeat":1,"rematchVotes":[0],
         "seats":[{"seat":0,"userId":"u1","name":"amna","avatar":"preset:owl","isAI":false,"ready":true,"connected":true,"autopilot":false,"isHost":true},
                  {"seat":1,"userId":"u2","name":"zed","avatar":"preset:fox","isAI":false,"ready":false,"connected":false,"autopilot":true,"isHost":false},
                  {"seat":2,"userId":null,"name":"Robo","avatar":"preset:robot","isAI":true,"difficulty":"hard","ready":true,"connected":true,"autopilot":false,"isHost":false}]}
      '''));
      expect(r.isLobby, isTrue);
      expect(r.amHost, isFalse);
      expect(r.me!.name, 'zed');
      expect(r.me!.autopilot, isTrue);
      expect(r.seats[2].isAI, isTrue);
      expect(r.seats[2].difficulty, 'hard');
      expect(r.seats[2].userId, isNull);
      expect(r.nameOf(0), 'amna');
      expect(r.rematchVotes, [0]);
      expect(r.settings['turnSeconds'], 30);
    });

    test('game_finished has seat-keyed maps', () {
      final f = GameFinished.fromJson(decode('''
        {"code":"K7MQ2P","gameType":"color-clash","winnerSeat":1,"ranking":[1,0],
         "scores":{"0":-23,"1":23},
         "rewards":{"0":{"xp":20,"points":0,"newAchievements":["first-game"]},"1":{"xp":0,"points":0,"newAchievements":[]}}}
      '''));
      expect(f.winnerSeat, 1);
      expect(f.ranking, [1, 0]);
      expect(f.scores[0], -23);
      expect(f.rewards[0]!.xp, 20);
      expect(f.rewards[0]!.newAchievements, ['first-game']);
      expect(f.rewards[0]!.challengesCompleted, isEmpty, reason: 'v1 payloads have no challenge list');
      expect(f.rewards[0]!.ratingDelta, 0);
    });

    test('game_finished v2 rewards: completed challenges and rating change', () {
      final f = GameFinished.fromJson(decode('''
        {"code":"K7MQ2P","gameType":"ludo","winnerSeat":0,"ranking":[0,1],"scores":{"0":4,"1":1},
         "rewards":{"0":{"xp":110,"points":25,"newAchievements":[],"challengesCompleted":["win-ludo","win-any"],"ratingDelta":16},
                    "1":{"xp":20,"points":-10,"newAchievements":[],"challengesCompleted":[],"ratingDelta":-16}}}
      '''));
      expect(f.rewards[0]!.challengesCompleted, ['win-ludo', 'win-any']);
      expect(f.rewards[0]!.ratingDelta, 16);
      expect(f.rewards[1]!.ratingDelta, -16);
      expect(f.rewards[1]!.points, -10);
    });

    test('chat messages: text, quick and system', () {
      final text = ChatMessage.fromJson(decode('{"id":"m1","seat":1,"userId":"u2","name":"zed","kind":"text","text":"hello there","at":1766340000000}'));
      expect(text.seat, 1);
      expect(text.userId, 'u2');
      expect(text.isSystem, isFalse);
      expect(text.text, 'hello there');
      expect(text.at, 1766340000000);
      final quick = ChatMessage.fromJson(decode('{"id":"m2","seat":0,"userId":"u1","name":"amna","kind":"quick","text":"Good luck!","at":1}'));
      expect(quick.kind, 'quick');
      final system = ChatMessage.fromJson(decode('{"id":"m3","seat":null,"userId":null,"name":"GameHub","kind":"system","text":"The host ended the match.","at":2}'));
      expect(system.isSystem, isTrue);
      expect(system.seat, isNull);
      expect(system.userId, isNull);
      // a malformed line must not throw
      final empty = ChatMessage.fromJson(const {});
      expect(empty.kind, 'text');
      expect(empty.text, '');
    });

    test('queue_status carries the skill preference', () {
      expect(QueueStatus.fromJson(decode('{"queued":true,"gameType":"ludo","players":2,"waiting":1,"skill":"similar"}')).skill, 'similar');
      expect(QueueStatus.fromJson(decode('{"queued":true,"gameType":"ludo","players":2,"waiting":1}')).skill, 'any');
    });
  });

  group('v2 REST models', () {
    test('daily challenges', () {
      final d = DailyChallenges.fromJson(decode('''
        {"day":"2026-12-21","resetsAt":1798070400000,"challenges":[
          {"id":"win-ludo","title":"Home run","description":"Win one Ludo match.","goal":1,"xp":60,"kind":"win","game":"ludo","progress":1,"completed":true},
          {"id":"words-3","title":"Sharp tongue","description":"Solve three word challenges.","goal":3,"xp":40,"kind":"words","progress":2,"completed":false},
          {"id":"play-3","title":"Regular","description":"Finish three matches of any game.","goal":3,"xp":50,"kind":"play","progress":7,"completed":false}]}
      '''));
      expect(d.day, '2026-12-21');
      expect(d.resetsAt, 1798070400000);
      expect(d.challenges, hasLength(3));
      expect(d.completedCount, 1);
      expect(d.challenges[0].game, 'ludo');
      expect(d.challenges[0].completed, isTrue);
      expect(d.challenges[1].game, isNull);
      expect(d.challenges[1].fraction, closeTo(2 / 3, 1e-9));
      expect(d.challenges[2].fraction, 1.0, reason: 'progress past the goal is clamped');
      expect(const DailyChallenges().challenges, isEmpty);
    });

    test('settings and their defaults', () {
      final s = UserSettings.fromJson(decode('{"chatEnabled":false,"friendRequests":"nobody","gameInvites":"nobody","showOnline":false,"favoriteGames":["ludo","color-clash"]}'));
      expect(s.chatEnabled, isFalse);
      expect(s.friendRequests, 'nobody');
      expect(s.gameInvites, 'nobody');
      expect(s.showOnline, isFalse);
      expect(s.favoriteGames, ['ludo', 'color-clash']);
      final d = UserSettings.fromJson(const {});
      expect(d.chatEnabled, isTrue);
      expect(d.friendRequests, 'everyone');
      expect(d.gameInvites, 'friends');
      expect(d.showOnline, isTrue);
      expect(d.favoriteGames, isEmpty);
      expect(s.copyWith(chatEnabled: true).friendRequests, 'nobody');
    });

    test('catalog activity is only reported when the server sends it', () {
      final c = Catalog.fromJson(decode('''
        {"online":7,"games":[
          {"id":"ludo","name":"Ludo","minPlayers":2,"maxPlayers":4,"activity":{"playing":3,"searching":1}},
          {"id":"word-battle","name":"Word Battle","activity":{"playing":0,"searching":2}},
          {"id":"color-clash","name":"Color Clash","activity":{"playing":0,"searching":0}},
          {"id":"old","name":"Old server"}]}
      '''));
      expect(c.online, 7);
      expect(c.games[0].activityLine, '3 playing now · 1 searching');
      expect(c.games[1].activityLine, '2 searching');
      expect(c.games[2].activityLine, isNull);
      expect(c.games[3].activityLine, isNull);
    });

    test('friends activity, blocked players, profile extras', () {
      final a = FriendActivity.fromJson(decode('{"type":"match","userId":"u2","username":"zed","avatar":"preset:cat","gameType":"ludo","result":"win","at":"2026-12-21T10:00:00.000Z"}'));
      expect(a.isMatch, isTrue);
      expect(a.result, 'win');
      expect(a.at, isNotNull);
      final b = FriendActivity.fromJson(decode('{"type":"achievement","userId":"u2","username":"zed","avatar":"preset:cat","achievement":"First Victory","at":"2026-12-21T10:05:00.000Z"}'));
      expect(b.isMatch, isFalse);
      expect(b.achievement, 'First Victory');
      final blocked = BlockedPlayer.fromJson(decode('{"id":"u9","username":"grump","avatar":"preset:ghost","createdAt":"2026-12-20T08:00:00.000Z"}'));
      expect(blocked.username, 'grump');
      expect(blocked.createdAt!.toUtc().day, 20);
      final p = Profile.fromJson(decode('{"user":{"id":"u1","username":"amna"},"rating":1042,"winStreak":3,"bestStreak":5}'));
      expect(p.rating, 1042);
      expect(p.winStreak, 3);
      expect(p.bestStreak, 5);
      expect(Profile.fromJson(decode('{"user":{"id":"u1","username":"amna"}}')).rating, 1000);
    });
  });

  group('REST models', () {
    test('dashboard', () {
      final d = Dashboard.fromJson(decode('''
        {"user":{"id":"u1","username":"amna","email":null,"avatar":"preset:cat","isGuest":true,"hasPassword":false,"createdAt":"2026-12-01T10:00:00.000Z",
                 "xp":250,"level":2,"totalGames":4,"totalWins":3,"totalLosses":1,"xpIntoLevel":150,"xpForNext":300},
         "stats":[{"gameType":"ludo","gamesPlayed":4,"wins":3,"losses":1}],"favoriteGame":"ludo",
         "recentAchievements":[{"id":"first-win","name":"Winner","description":"Win a match.","icon":"trophy","unlockedAt":"2026-12-20T10:00:00.000Z"}],
         "recentMatches":[{"matchId":"m1","gameType":"ludo","ranked":false,"finishedAt":"2026-12-20T10:00:00.000Z","startedAt":"2026-12-20T09:50:00.000Z",
                           "result":"win","placement":1,"score":228,"points":0,"xp":40,
                           "players":[{"name":"amna","isAI":false,"placement":1,"you":true},{"name":"Robo","isAI":true,"placement":2,"you":false}]}],
         "onlineFriends":[{"id":"u2","username":"zed","avatar":"preset:fox","level":3}],"friendCount":2,
         "activeRoom":{"code":"K7MQ2P","gameType":"ludo","status":"playing"},
         "recommended":["word-battle","color-clash","ludo"],
         "leaderboard":[{"rank":1,"id":"u1","username":"amna","avatar":"preset:cat","level":2,"points":0,"wins":3,"games":4,"winRate":75}],
         "onlinePlayers":5}
      '''));
      expect(d.user.isGuest, isTrue);
      expect(d.user.xpForNext, 300);
      expect(d.recentMatches.single.won, isTrue);
      expect(d.recentMatches.single.players[1].isAI, isTrue);
      expect(d.onlineFriends.single.online, isTrue);
      expect(d.activeRoom!.code, 'K7MQ2P');
      expect(d.recommended.first, 'word-battle');
      expect(d.leaderboard.single.winRate, 75);
      expect(d.recentAchievements.single.unlockedAt, isNotNull);
    });

    test('invite from socket and from REST agree', () {
      final a = GameInvite.fromSocket({'id': 'i1', 'roomCode': 'ABCDEF', 'gameType': 'ludo', 'from': {'id': 'u2', 'username': 'zed', 'avatar': 'preset:fox'}});
      final b = GameInvite.fromJson({'id': 'i1', 'roomCode': 'ABCDEF', 'gameType': 'ludo', 'fromId': 'u2', 'fromName': 'zed', 'fromAvatar': 'preset:fox'});
      expect(a.fromName, b.fromName);
      expect(a.roomCode, b.roomCode);
      expect(a.fromId, 'u2');
    });
  });
}
