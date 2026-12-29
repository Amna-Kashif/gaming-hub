import 'package:flutter/foundation.dart';

import '../core/api_client.dart';
import '../core/models/models.dart';

/// Server-side account data that several screens share: privacy settings and favourite games
/// (`GET/PATCH /settings`), the block list (`/blocks`) and the player's rating.
class AccountState extends ChangeNotifier {
  AccountState(this.api);

  final ApiClient api;

  UserSettings settings = const UserSettings();
  List<BlockedPlayer> blocked = const [];
  bool loaded = false;
  bool loading = false;
  String? error;

  /// Matchmaking rating, learned from the dashboard / profile responses.
  int? rating;

  bool isFavorite(String gameType) => settings.favoriteGames.contains(gameType);
  bool isBlocked(String userId) => blocked.any((b) => b.id == userId);

  Future<void> load({bool silent = false}) async {
    if (loading) return;
    loading = true;
    if (!silent) error = null;
    notifyListeners();
    try {
      final results = await Future.wait([api.settings(), api.blocks()]);
      settings = results[0] as UserSettings;
      blocked = results[1] as List<BlockedPlayer>;
      loaded = true;
      error = null;
    } on ApiException catch (e) {
      if (!loaded) error = e.message;
    }
    loading = false;
    notifyListeners();
  }

  /// Game types from the player's latest matches, most recent first (dashboard `recentMatches`).
  List<String> recentGames = const [];

  void noteRating(int value) {
    if (rating == value) return;
    rating = value;
    notifyListeners();
  }

  /// Remembers what the dashboard response says about the player (rating, recently played games).
  void noteDashboard(Dashboard d) {
    final games = <String>[];
    for (final m in d.recentMatches) {
      if (!games.contains(m.gameType)) games.add(m.gameType);
    }
    if (rating == d.rating && listEquals(games, recentGames)) return;
    rating = d.rating;
    recentGames = games;
    notifyListeners();
  }

  /// Applies [next] optimistically, sends the changed fields, and rolls back if the server refuses.
  Future<void> _patch(UserSettings next, Future<UserSettings> Function() send) async {
    final previous = settings;
    settings = next;
    notifyListeners();
    try {
      settings = await send();
      loaded = true;
    } catch (_) {
      settings = previous;
      rethrow;
    } finally {
      notifyListeners();
    }
  }

  Future<void> setChatEnabled(bool v) => _patch(settings.copyWith(chatEnabled: v), () => api.updateSettings(chatEnabled: v));
  Future<void> setFriendRequests(String v) => _patch(settings.copyWith(friendRequests: v), () => api.updateSettings(friendRequests: v));
  Future<void> setGameInvites(String v) => _patch(settings.copyWith(gameInvites: v), () => api.updateSettings(gameInvites: v));
  Future<void> setShowOnline(bool v) => _patch(settings.copyWith(showOnline: v), () => api.updateSettings(showOnline: v));

  Future<void> toggleFavorite(String gameType) {
    final next = isFavorite(gameType) ? settings.favoriteGames.where((g) => g != gameType).toList() : [...settings.favoriteGames, gameType];
    return _patch(settings.copyWith(favoriteGames: next), () => api.updateSettings(favoriteGames: next));
  }

  Future<void> block(String userId) async {
    await api.block(userId);
    blocked = await api.blocks();
    notifyListeners();
  }

  Future<void> unblock(String userId) async {
    await api.unblock(userId);
    blocked = blocked.where((b) => b.id != userId).toList();
    notifyListeners();
  }

  Future<void> report(String userId, String reason, {String? details}) => api.report(userId, reason, details: details);

  void reset() {
    settings = const UserSettings();
    blocked = const [];
    loaded = false;
    error = null;
    rating = null;
    recentGames = const [];
    notifyListeners();
  }
}
