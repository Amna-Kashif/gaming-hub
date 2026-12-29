import 'dart:async';

import 'package:flutter/foundation.dart';

import '../core/api_client.dart';
import '../core/models/models.dart';
import '../core/protocol.dart';
import '../core/socket_service.dart';

/// Friends, requests, recent players, friends' activity and game invitations, kept live by socket events.
class SocialState extends ChangeNotifier {
  SocialState(this.api, SocketService socket) {
    _sub = socket.events.listen(_onEvent);
  }

  final ApiClient api;
  late final StreamSubscription<SocketEvent> _sub;

  FriendsBundle bundle = const FriendsBundle();
  List<PlayerCard> recent = const [];
  List<GameInvite> invites = const [];
  List<FriendActivity> activity = const [];
  bool loading = false;
  bool loaded = false;
  String? error;

  final _inviteArrived = StreamController<GameInvite>.broadcast();

  final _requestArrived = StreamController<PlayerCard>.broadcast();

  /// Fires when an invitation arrives over the socket (for the in-app banner).
  Stream<GameInvite> get inviteArrived => _inviteArrived.stream;

  /// Fires when a new friend request shows up after a `friends_changed` refresh.
  Stream<PlayerCard> get requestArrived => _requestArrived.stream;

  int get badgeCount => bundle.incoming.length + invites.length;

  bool isFriend(String id) => bundle.friends.any((f) => f.id == id);
  bool isPending(String id) => bundle.outgoing.any((f) => f.id == id) || bundle.incoming.any((f) => f.id == id);

  void _onEvent(SocketEvent e) {
    switch (e.name) {
      case S2C.friendsChanged:
        load(silent: true);
      case S2C.presence:
        final id = asString(e.data['userId']);
        final online = asBool(e.data['online']);
        bundle = FriendsBundle(
          friends: [for (final f in bundle.friends) f.id == id ? f.copyWith(online: online) : f],
          incoming: bundle.incoming,
          outgoing: bundle.outgoing,
        );
        recent = [for (final p in recent) p.id == id ? p.copyWith(online: online) : p];
        notifyListeners();
      case S2C.invite:
        final inv = GameInvite.fromSocket(e.data);
        invites = [inv, ...invites.where((i) => i.id != inv.id)];
        notifyListeners();
        _inviteArrived.add(inv);
    }
  }

  Future<void> load({bool silent = false}) async {
    if (!silent) {
      loading = true;
      error = null;
      notifyListeners();
    }
    try {
      final known = {for (final p in bundle.incoming) p.id};
      final wasLoaded = loaded;
      final results = await Future.wait([api.friends(), api.recentPlayers(), api.invites(), api.friendsActivity()]);
      bundle = results[0] as FriendsBundle;
      recent = results[1] as List<PlayerCard>;
      invites = results[2] as List<GameInvite>;
      activity = results[3] as List<FriendActivity>;
      loaded = true;
      if (wasLoaded && silent) {
        for (final p in bundle.incoming) {
          if (!known.contains(p.id)) _requestArrived.add(p);
        }
      }
      error = null;
    } on ApiException catch (e) {
      if (!silent || !loaded) error = e.message;
    }
    loading = false;
    notifyListeners();
  }

  Future<List<PlayerCard>> search(String q) => api.searchUsers(q);

  Future<String> sendRequest(String userId) async {
    final status = await api.sendFriendRequest(userId);
    await load(silent: true);
    return status;
  }

  Future<void> accept(String requestId) async {
    await api.acceptRequest(requestId);
    await load(silent: true);
  }

  /// Reject (as receiver) or cancel (as sender).
  Future<void> dismissRequest(String requestId) async {
    await api.deleteRequest(requestId);
    await load(silent: true);
  }

  Future<void> removeFriend(String userId) async {
    await api.removeFriend(userId);
    await load(silent: true);
  }

  Future<void> declineInvite(String id) async {
    await api.declineInvite(id);
    forgetInvite(id);
  }

  void forgetInvite(String id) {
    invites = invites.where((i) => i.id != id).toList();
    notifyListeners();
  }

  void reset() {
    bundle = const FriendsBundle();
    recent = const [];
    invites = const [];
    activity = const [];
    loaded = false;
    error = null;
    notifyListeners();
  }

  @override
  void dispose() {
    _sub.cancel();
    _inviteArrived.close();
    _requestArrived.close();
    super.dispose();
  }
}
