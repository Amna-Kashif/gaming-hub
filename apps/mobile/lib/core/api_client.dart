import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:http/http.dart' as http;

import 'config.dart';
import 'models/models.dart';

/// Error returned by the REST API (`{ error, code }`) or raised for transport failures.
class ApiException implements Exception {
  final String message;
  final String code;
  final int status;
  final String? field;
  const ApiException(this.message, {this.code = 'NETWORK', this.status = 0, this.field});

  bool get isNetwork => code == 'NETWORK';
  bool get isUnauthenticated => code == 'UNAUTHENTICATED' || status == 401 && code != 'BAD_CREDENTIALS';

  @override
  String toString() => message;
}

/// Thin REST client. All networking for HTTP lives here; widgets go through state classes.
class ApiClient {
  ApiClient({http.Client? client, String? baseUrl})
      : _http = client ?? http.Client(),
        baseUrl = baseUrl ?? AppConfig.apiBase;

  final http.Client _http;
  final String baseUrl;
  String? token;

  /// Called when an authenticated request is rejected with 401 (expired / revoked session).
  void Function()? onUnauthenticated;

  static const _timeout = Duration(seconds: 15);

  Future<Json> _send(String method, String path, {Object? body, Map<String, String>? query}) async {
    var uri = Uri.parse('$baseUrl$path');
    if (query != null) uri = uri.replace(queryParameters: query);
    final headers = <String, String>{
      'Content-Type': 'application/json',
      'Accept': 'application/json',
      if (token != null) 'Authorization': 'Bearer $token',
    };
    final hadToken = token != null;
    http.Response res;
    try {
      final req = http.Request(method, uri)..headers.addAll(headers);
      if (body != null) req.body = jsonEncode(body);
      res = await http.Response.fromStream(await _http.send(req).timeout(_timeout));
    } on TimeoutException {
      throw const ApiException('The server took too long to respond. Check your connection and try again.');
    } on SocketException {
      throw const ApiException('Cannot reach the GameHub server. Check your connection and try again.');
    } on http.ClientException {
      throw const ApiException('Cannot reach the GameHub server. Check your connection and try again.');
    }
    Json data;
    try {
      data = res.body.isEmpty ? <String, dynamic>{} : asJson(jsonDecode(utf8.decode(res.bodyBytes)));
    } on FormatException {
      data = <String, dynamic>{};
    }
    if (res.statusCode >= 200 && res.statusCode < 300) return data;
    final err = ApiException(
      asString(data['error'], 'Something went wrong (${res.statusCode}).'),
      code: asString(data['code'], 'SERVER_ERROR'),
      status: res.statusCode,
      field: asStringOrNull(data['field']),
    );
    if (hadToken && err.isUnauthenticated) onUnauthenticated?.call();
    throw err;
  }

  AuthResult _auth(Json j) => AuthResult(asString(j['token']), User.fromJson(asJson(j['user'])));

  // ---------------------------------------------------------------- auth
  Future<AuthResult> register(String username, String email, String password) async =>
      _auth(await _send('POST', '/auth/register', body: {'username': username, 'email': email, 'password': password}));

  Future<AuthResult> login(String identifier, String password) async =>
      _auth(await _send('POST', '/auth/login', body: {'identifier': identifier, 'password': password}));

  Future<AuthResult> guest([String? username]) async =>
      _auth(await _send('POST', '/auth/guest', body: {if (username != null && username.isNotEmpty) 'username': username}));

  Future<User> me() async => User.fromJson(asJson((await _send('GET', '/auth/me'))['user']));
  Future<void> logout() => _send('POST', '/auth/logout');
  Future<void> logoutAll() => _send('POST', '/auth/logout-all');

  Future<User> updateProfile({String? username, String? avatar}) async => User.fromJson(asJson(
      (await _send('PATCH', '/auth/profile', body: {'username': ?username, 'avatar': ?avatar}))['user']));

  Future<User> upgrade(String email, String password) async =>
      User.fromJson(asJson((await _send('POST', '/auth/upgrade', body: {'email': email, 'password': password}))['user']));

  // ---------------------------------------------------------------- catalog / public
  Future<Catalog> catalog() async => Catalog.fromJson(await _send('GET', '/games'));
  Future<List<GameInfo>> games() async => (await catalog()).games;

  Future<List<LeaderboardEntry>> leaderboard({String period = 'all', String? game, String mode = 'ranked'}) async => asJsonList(
          (await _send('GET', '/leaderboard', query: {'period': period, 'mode': mode, 'game': ?game}))['entries'])
      .map(LeaderboardEntry.fromJson)
      .toList();

  Future<List<Achievement>> achievements() async =>
      asJsonList((await _send('GET', '/achievements'))['achievements']).map(Achievement.fromJson).toList();

  // ---------------------------------------------------------------- player data
  Future<Dashboard> dashboard() async => Dashboard.fromJson(await _send('GET', '/dashboard'));
  Future<Profile> profile() async => Profile.fromJson(await _send('GET', '/profile'));

  // ---------------------------------------------------------------- social
  Future<List<PlayerCard>> searchUsers(String q) async =>
      asJsonList((await _send('GET', '/users/search', query: {'q': q}))['users']).map(PlayerCard.fromJson).toList();

  Future<FriendsBundle> friends() async => FriendsBundle.fromJson(await _send('GET', '/friends'));

  /// Returns `pending` or `accepted`.
  Future<String> sendFriendRequest(String userId) async => asString((await _send('POST', '/friends/request', body: {'userId': userId}))['status']);

  Future<void> acceptRequest(String requestId) => _send('POST', '/friends/requests/$requestId/accept');
  Future<void> deleteRequest(String requestId) => _send('DELETE', '/friends/requests/$requestId');
  Future<void> removeFriend(String userId) => _send('DELETE', '/friends/$userId');

  Future<List<PlayerCard>> recentPlayers() async =>
      asJsonList((await _send('GET', '/players/recent'))['players']).map(PlayerCard.fromJson).toList();

  Future<List<GameInvite>> invites() async => asJsonList((await _send('GET', '/invites'))['invites']).map(GameInvite.fromJson).toList();
  Future<void> declineInvite(String id) => _send('POST', '/invites/$id/decline');

  Future<List<FriendActivity>> friendsActivity() async =>
      asJsonList((await _send('GET', '/friends/activity'))['activity']).map(FriendActivity.fromJson).toList();

  // ---------------------------------------------------------------- moderation
  Future<List<BlockedPlayer>> blocks() async => asJsonList((await _send('GET', '/blocks'))['blocked']).map(BlockedPlayer.fromJson).toList();
  Future<void> block(String userId) => _send('POST', '/blocks', body: {'userId': userId});
  Future<void> unblock(String userId) => _send('DELETE', '/blocks/$userId');

  /// [reason] is one of `reportReasons`. The server attaches its own copy of the chat as evidence.
  Future<void> report(String userId, String reason, {String? details}) =>
      _send('POST', '/reports', body: {'userId': userId, 'reason': reason, if (details != null && details.isNotEmpty) 'details': details});

  // ---------------------------------------------------------------- challenges / settings
  Future<DailyChallenges> challenges() async => DailyChallenges.fromJson(await _send('GET', '/challenges'));

  Future<UserSettings> settings() async => UserSettings.fromJson(asJson((await _send('GET', '/settings'))['settings']));

  /// Sends only the given fields; returns the merged settings.
  Future<UserSettings> updateSettings({bool? chatEnabled, String? friendRequests, String? gameInvites, bool? showOnline, List<String>? favoriteGames}) async =>
      UserSettings.fromJson(asJson((await _send('PATCH', '/settings', body: {
        'chatEnabled': ?chatEnabled,
        'friendRequests': ?friendRequests,
        'gameInvites': ?gameInvites,
        'showOnline': ?showOnline,
        'favoriteGames': ?favoriteGames,
      }))['settings']));
}
