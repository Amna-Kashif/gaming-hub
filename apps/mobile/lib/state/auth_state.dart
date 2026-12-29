import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../core/api_client.dart';
import '../core/models/models.dart';

enum AuthStatus { loading, signedOut, signedIn }

/// Holds the session token (persisted) and the signed-in user.
class AuthState extends ChangeNotifier {
  AuthState(this.api, this._prefs) {
    api.onUnauthenticated = sessionExpired;
  }

  static const _tokenKey = 'pv.token';

  final ApiClient api;
  final SharedPreferences _prefs;

  AuthStatus status = AuthStatus.loading;
  User? user;
  String? token;

  /// Set when the stored session could not be verified because the server is unreachable.
  String? restoreError;

  bool get signedIn => status == AuthStatus.signedIn;

  /// Restores the persisted session via `GET /auth/me`.
  Future<void> restore() async {
    restoreError = null;
    status = AuthStatus.loading;
    notifyListeners();
    final stored = _prefs.getString(_tokenKey);
    if (stored == null || stored.isEmpty) {
      status = AuthStatus.signedOut;
      notifyListeners();
      return;
    }
    api.token = stored;
    try {
      final me = await api.me();
      token = stored;
      user = me;
      status = AuthStatus.signedIn;
    } on ApiException catch (e) {
      if (e.isNetwork || e.status >= 500) {
        restoreError = e.message;
      } else {
        await _clear();
        status = AuthStatus.signedOut;
      }
    }
    notifyListeners();
  }

  Future<void> _accept(AuthResult r) async {
    token = r.token;
    user = r.user;
    api.token = r.token;
    await _prefs.setString(_tokenKey, r.token);
    status = AuthStatus.signedIn;
    restoreError = null;
    notifyListeners();
  }

  Future<void> _clear() async {
    token = null;
    user = null;
    api.token = null;
    await _prefs.remove(_tokenKey);
  }

  Future<void> login(String identifier, String password) async => _accept(await api.login(identifier, password));
  Future<void> register(String username, String email, String password) async => _accept(await api.register(username, email, password));
  Future<void> continueAsGuest() async => _accept(await api.guest());

  Future<void> logout() async {
    try {
      await api.logout();
    } on ApiException {
      // The local session is dropped regardless; the token simply expires server-side.
    }
    await _clear();
    status = AuthStatus.signedOut;
    notifyListeners();
  }

  Future<void> logoutAll() async {
    await api.logoutAll(); // surface failures: the user asked for every device to be signed out
    await _clear();
    status = AuthStatus.signedOut;
    notifyListeners();
  }

  /// The server rejected the token (expired, revoked, logged out elsewhere).
  void sessionExpired() {
    if (status != AuthStatus.signedIn && token == null) return;
    _clear();
    status = AuthStatus.signedOut;
    notifyListeners();
  }

  Future<void> updateProfile({String? username, String? avatar}) async {
    user = await api.updateProfile(username: username, avatar: avatar);
    notifyListeners();
  }

  Future<void> upgradeGuest(String email, String password) async {
    user = await api.upgrade(email, password);
    notifyListeners();
  }

  /// Refreshes level / XP / totals after a match.
  Future<void> refresh() async {
    if (!signedIn) return;
    try {
      user = await api.me();
      notifyListeners();
    } on ApiException {
      // keep the cached user
    }
  }
}
