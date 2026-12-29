import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:playverse/app.dart';
import 'package:playverse/core/api_client.dart';
import 'package:playverse/core/models/json.dart';
import 'package:playverse/core/socket_service.dart';
import 'package:playverse/core/theme.dart';
import 'package:provider/provider.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// Socket double: records emits, acks them, and lets a test push server events.
class FakeSocket extends SocketService {
  FakeSocket() : super(url: 'http://test.invalid');

  final emitted = <({String event, Json payload})>[];
  Ack Function(String event, Json payload) respond = (_, _) => const Ack(ok: true);

  @override
  void connect(String token) => setStatus(SocketStatus.connected);

  @override
  void disconnect() => setStatus(SocketStatus.idle);

  @override
  Future<Ack> emit(String event, [Json payload = const {}]) async {
    emitted.add((event: event, payload: payload));
    return respond(event, payload);
  }

  List<Json> get actions => [for (final e in emitted) if (e.event == 'make_move') asJson(e.payload['action'])];
}

const dailyJson = <String, dynamic>{
  'day': '2026-12-21',
  'resetsAt': 4102444800000, // far in the future so the card always shows a countdown
  'challenges': [
    {'id': 'win-ludo', 'title': 'Home run', 'description': 'Win one Ludo match.', 'goal': 1, 'xp': 60, 'kind': 'win', 'game': 'ludo', 'progress': 1, 'completed': true},
    {'id': 'words-3', 'title': 'Sharp tongue', 'description': 'Solve three word challenges.', 'goal': 3, 'xp': 40, 'kind': 'words', 'progress': 2, 'completed': false},
    {'id': 'play-3', 'title': 'Regular', 'description': 'Finish three matches of any game.', 'goal': 3, 'xp': 50, 'kind': 'play', 'progress': 0, 'completed': false},
  ],
};

const userJson = {
  'id': 'u1',
  'username': 'amna',
  'email': 'amna@example.com',
  'avatar': 'preset:owl',
  'isGuest': false,
  'hasPassword': true,
  'xp': 250,
  'level': 2,
  'totalGames': 4,
  'totalWins': 3,
  'totalLosses': 1,
  'xpIntoLevel': 150,
  'xpForNext': 300,
};

Map<String, dynamic> gameJson(String id, String name, String tagline, String accent) => {
      'id': id,
      'name': name,
      'tagline': tagline,
      'description': '$name description',
      'minPlayers': 2,
      'maxPlayers': 4,
      'duration': '5–10 min',
      'accent': accent,
      'modes': ['ai', 'online', 'friends'],
      'howToPlay': ['First rule of $name', 'Second rule of $name'],
      'defaultSettings': {'turnSeconds': 30},
    };

final gamesJson = {
  'games': [
    {...gameJson('ludo', 'Ludo', 'Race four tokens home', '#B8443E'), 'activity': {'playing': 3, 'searching': 1}},
    {...gameJson('word-battle', 'Word Battle', 'Fastest mind wins the round', '#24372E'), 'activity': {'playing': 0, 'searching': 0}},
    gameJson('color-clash', 'Color Clash', 'Match, stack and shed your hand', '#3B6E8F'),
  ],
  'online': 4,
};

/// Mock API layer: the routes the signed-in shell calls, with canned JSON.
class MockApi {
  final requests = <String>[];
  final bodies = <String, Map<String, dynamic>>{};
  bool acceptLogin = true;

  /// Simulates an unreachable server (connection refused).
  bool down = false;

  /// Server-side account settings, mutated by `PATCH /settings` like the real server does.
  Map<String, dynamic> settings = {'chatEnabled': true, 'friendRequests': 'everyone', 'gameInvites': 'friends', 'showOnline': true, 'favoriteGames': <String>[]};
  List<Map<String, dynamic>> blocked = [];
  List<Map<String, dynamic>> friends = [];
  List<Map<String, dynamic>> activity = [];
  List<Map<String, dynamic>> recentMatches = [];
  Map<String, dynamic> daily = dailyJson;

  http.Client get client => MockClient((req) async {
        final path = req.url.path.replaceFirst('/api', '');
        if (down) throw http.ClientException('Connection refused', req.url);
        requests.add('${req.method} $path');
        if (req.body.isNotEmpty) bodies['${req.method} $path'] = jsonDecode(req.body) as Map<String, dynamic>;
        http.Response json(Object body, [int status = 200]) =>
            http.Response(jsonEncode(body), status, headers: {'content-type': 'application/json; charset=utf-8'});
        switch (path) {
          case '/auth/login':
            final body = jsonDecode(req.body) as Map<String, dynamic>;
            if (!acceptLogin || body['password'] != 'correct-horse-9') {
              return json({'error': 'Wrong email, username or password', 'code': 'BAD_CREDENTIALS'}, 401);
            }
            return json({'token': 'tok-123', 'user': userJson});
          case '/auth/me':
            return json({'user': userJson});
          case '/games':
            return json(gamesJson);
          case '/dashboard':
            return json({
              'user': userJson,
              'stats': [],
              'favoriteGame': null,
              'recentAchievements': [],
              'recentMatches': recentMatches,
              'onlineFriends': [],
              'friendCount': 0,
              'activeRoom': null,
              'recommended': ['ludo', 'word-battle', 'color-clash'],
              'leaderboard': [],
              'onlinePlayers': 1,
              'rating': 1042,
              'winStreak': 2,
              'daily': daily,
            });
          case '/friends':
            return json({'friends': friends, 'incoming': [], 'outgoing': []});
          case '/players/recent':
            return json({'players': []});
          case '/invites':
            return json({'invites': []});
          case '/achievements':
            return json({'achievements': []});
          case '/friends/activity':
            return json({'activity': activity});
          case '/challenges':
            return json(daily);
          case '/settings':
            if (req.method == 'PATCH') settings = {...settings, ...jsonDecode(req.body) as Map<String, dynamic>};
            return json({'settings': settings});
          case '/blocks':
            if (req.method == 'POST') {
              blocked = [...blocked, {'id': (jsonDecode(req.body) as Map)['userId'], 'username': 'zed', 'avatar': 'preset:cat', 'createdAt': '2026-12-21T10:00:00.000Z'}];
              return json({'ok': true}, 201);
            }
            return json({'blocked': blocked});
          case '/reports':
            return json({'ok': true}, 201);
          case '/profile':
            return json({
              'user': userJson,
              'stats': [],
              'achievements': [],
              'allAchievements': [],
              'favoriteGame': null,
              'matches': recentMatches,
              'rating': 1042,
              'winStreak': 2,
              'bestStreak': 5,
            });
        }
        if (req.method == 'DELETE' && path.startsWith('/blocks/')) {
          blocked = blocked.where((b) => b['id'] != path.substring(8)).toList();
          return json({'ok': true});
        }
        return json({'error': 'Not found', 'code': 'NOT_FOUND'}, 404);
      });
}

Future<AppServices> makeServices({MockApi? api, FakeSocket? socket, Map<String, Object> prefs = const {'pv.onboarded': true}}) async {
  SharedPreferences.setMockInitialValues(prefs);
  final p = await SharedPreferences.getInstance();
  return AppServices.create(
    p,
    api: ApiClient(client: (api ?? MockApi()).client, baseUrl: 'http://test.invalid/api'),
    socket: socket ?? FakeSocket(),
  );
}

/// A phone-shaped surface. The test font has square glyphs (much wider than DM Sans),
/// so the logical width is a little more generous than a real 360dp phone.
void usePhoneSurface(WidgetTester tester, {Size size = const Size(480, 960)}) {
  tester.view.devicePixelRatio = 1;
  tester.view.physicalSize = size;
  addTearDown(tester.view.reset);
}

/// Hosts a single widget with the app's providers and theme.
Widget host(AppServices services, Widget child) => MultiProvider(
      providers: services.providers,
      child: MaterialApp(theme: buildGhTheme(Brightness.light, useGoogleFonts: false), darkTheme: buildGhTheme(Brightness.dark, useGoogleFonts: false), home: Scaffold(body: child)),
    );
