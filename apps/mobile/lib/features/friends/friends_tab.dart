import 'dart:async';

import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../core/models/models.dart';
import '../../core/protocol.dart';
import '../../core/theme.dart';
import '../../state/account_state.dart';
import '../../state/session_state.dart';
import '../../state/social_state.dart';
import '../../widgets/common.dart';
import '../../widgets/player_actions.dart';
import '../../widgets/tiles.dart';
import '../settings/settings_screen.dart';

/// Friends, requests, friends' activity, recent players and game invitations. Live via socket events (see SocialState).
class FriendsTab extends StatefulWidget {
  const FriendsTab({super.key});

  @override
  State<FriendsTab> createState() => _FriendsTabState();
}

class _FriendsTabState extends State<FriendsTab> {
  final _search = TextEditingController();
  Timer? _debounce;
  String _query = '';
  bool _searching = false;
  String? _searchError;
  List<PlayerCard> _results = const [];

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) context.read<SocialState>().load(silent: context.read<SocialState>().loaded);
    });
  }

  @override
  void dispose() {
    _debounce?.cancel();
    _search.dispose();
    super.dispose();
  }

  void _onQuery(String v) {
    _debounce?.cancel();
    final q = v.trim();
    setState(() {
      _query = q;
      _searchError = null;
      if (q.length < 2) _results = const [];
    });
    if (q.length < 2) return;
    _debounce = Timer(const Duration(milliseconds: 350), () => _runSearch(q));
  }

  Future<void> _runSearch(String q) async {
    setState(() => _searching = true);
    try {
      final r = await context.read<SocialState>().search(q);
      if (mounted && _query == q) setState(() => _results = r);
    } catch (e) {
      if (mounted && _query == q) setState(() => _searchError = errorText(e));
    } finally {
      if (mounted) setState(() => _searching = false);
    }
  }

  /// Runs a REST action and reports failures in a snackbar.
  Future<void> _do(Future<void> Function() action, {String? done}) async {
    try {
      await action();
      if (mounted && done != null) showSnack(context, done);
    } catch (e) {
      if (mounted) showSnack(context, errorText(e));
    }
  }

  Future<void> _add(PlayerCard p) => _do(() async {
        final status = await context.read<SocialState>().sendRequest(p.id);
        if (mounted) showSnack(context, status == 'accepted' ? 'You and ${p.username} are now friends.' : 'Friend request sent to ${p.username}.');
      });

  Future<void> _confirmRemove(PlayerCard p) async {
    final social = context.read<SocialState>();
    final ok = await confirmAction(
      context,
      title: 'Remove friend?',
      message: '${p.username} will be removed from your friends list.',
      confirmLabel: 'Remove',
      destructive: true,
    );
    if (ok && mounted) await _do(() => social.removeFriend(p.id), done: '${p.username} removed.');
  }

  void _menu(PlayerCard p, {bool friend = false}) => showPlayerActions(
        context,
        userId: p.id,
        name: p.username,
        avatar: p.avatar,
        subtitle: 'Level ${p.level}',
        extra: [if (friend) PlayerAction(Icons.person_remove_outlined, 'Remove friend', () => _confirmRemove(p))],
      );

  Widget _more(PlayerCard p, {bool friend = false}) =>
      IconButton(key: Key('player-menu-${p.id}'), tooltip: 'Options for ${p.username}', onPressed: () => _menu(p, friend: friend), icon: const Icon(Icons.more_vert_rounded));

  Widget _addButton(SocialState social, PlayerCard p) => Row(mainAxisSize: MainAxisSize.min, children: [
        if (social.isFriend(p.id))
          Pill('Friends', color: GhColors.of(context).success, icon: Icons.check_rounded)
        else if (social.isPending(p.id))
          const Pill('Pending')
        else
          IconButton.filledTonal(tooltip: 'Add ${p.username} as a friend', onPressed: () => _add(p), icon: const Icon(Icons.person_add_alt_1_outlined)),
        _more(p),
      ]);

  Widget _activityRow(FriendActivity a) {
    final ext = GhColors.of(context);
    final won = a.result == 'win';
    final text = a.isMatch
        ? '${won ? 'won' : 'played'} a ${GameTypes.label(a.gameType)} match'
        : 'unlocked ${a.achievement ?? 'an achievement'}';
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 8),
      child: Row(children: [
        AvatarCircle(a.avatar, size: 36),
        const SizedBox(width: 12),
        Expanded(
          child: Text.rich(
            TextSpan(children: [
              TextSpan(text: a.username, style: const TextStyle(fontWeight: FontWeight.w700)),
              TextSpan(text: ' $text'),
            ]),
            maxLines: 2,
            overflow: TextOverflow.ellipsis,
          ),
        ),
        const SizedBox(width: 8),
        Icon(a.isMatch ? (won ? Icons.emoji_events_outlined : Gh.gameIcon(a.gameType)) : Icons.workspace_premium_outlined, size: 18, color: a.isMatch && !won ? ext.muted : ext.highlight),
        const SizedBox(width: 6),
        MutedText(timeAgo(a.at)),
      ]),
    );
  }

  @override
  Widget build(BuildContext context) {
    final social = context.watch<SocialState>();
    final session = context.read<SessionState>();
    final t = Theme.of(context).textTheme;
    final blockedCount = context.watch<AccountState>().blocked.length;
    final searching = _query.length >= 2;

    final children = <Widget>[
      Text('Friends', style: t.headlineMedium),
      const SizedBox(height: 4),
      const MutedText('Find players, see who is around and invite them to a table.'),
      const SizedBox(height: 16),
      TextField(
        controller: _search,
        onChanged: _onQuery,
        textInputAction: TextInputAction.search,
        decoration: InputDecoration(
          hintText: 'Search players by username',
          prefixIcon: const Icon(Icons.search_rounded),
          suffixIcon: _query.isEmpty
              ? null
              : IconButton(
                  tooltip: 'Clear',
                  icon: const Icon(Icons.close_rounded),
                  onPressed: () {
                    _search.clear();
                    _onQuery('');
                  },
                ),
        ),
      ),
    ];

    if (searching) {
      children.add(const SectionTitle('Search results'));
      if (_searching && _results.isEmpty) {
        children.add(const SkeletonList(rows: 3));
      } else if (_searchError != null) {
        children.add(ErrorView(_searchError!, onRetry: () => _runSearch(_query)));
      } else if (_results.isEmpty) {
        children.add(GhCard(child: EmptyView(icon: Icons.person_search_outlined, title: 'No players found for "$_query"', subtitle: 'Usernames match from the first letter.')));
      } else {
        for (final p in _results) {
          children.add(Padding(padding: const EdgeInsets.only(bottom: 8), child: PlayerTile(p, trailing: _addButton(social, p))));
        }
      }
    } else if (!social.loaded) {
      children.add(social.error != null ? ErrorView(social.error!, onRetry: social.load) : const SkeletonList(rows: 4, padding: EdgeInsets.only(top: 24)));
    } else {
      if (social.invites.isNotEmpty) {
        children.add(const SectionTitle('Game invitations'));
        for (final inv in social.invites) {
          children.add(Padding(
            padding: const EdgeInsets.only(bottom: 8),
            child: GhCard(
              padding: const EdgeInsets.all(12),
              borderColor: Theme.of(context).colorScheme.primary,
              child: Row(children: [
                AvatarCircle(inv.fromAvatar, size: 40),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Text(inv.fromName, style: t.titleSmall, overflow: TextOverflow.ellipsis),
                    MutedText('${GameTypes.label(inv.gameType)} · room ${inv.roomCode}'),
                  ]),
                ),
                TextButton(onPressed: () => _do(() => social.declineInvite(inv.id)), child: const Text('Decline')),
                const SizedBox(width: 4),
                FilledButton(
                  onPressed: () async {
                    final ok = await runAck(context, session.joinRoom(inv.roomCode));
                    if (ok) social.forgetInvite(inv.id);
                  },
                  child: const Text('Join'),
                ),
              ]),
            ),
          ));
        }
      }
      if (social.bundle.incoming.isNotEmpty) {
        children.add(const SectionTitle('Friend requests'));
        for (final p in social.bundle.incoming) {
          children.add(Padding(
            padding: const EdgeInsets.only(bottom: 8),
            child: PlayerTile(
              p,
              showPresence: false,
              trailing: Row(mainAxisSize: MainAxisSize.min, children: [
                IconButton(tooltip: 'Reject', onPressed: () => _do(() => social.dismissRequest(p.requestId!)), icon: const Icon(Icons.close_rounded)),
                IconButton.filled(
                  tooltip: 'Accept',
                  style: IconButton.styleFrom(backgroundColor: Theme.of(context).colorScheme.primary, foregroundColor: Theme.of(context).colorScheme.onPrimary),
                  onPressed: () => _do(() => social.accept(p.requestId!)), icon: const Icon(Icons.check_rounded)),
              ]),
            ),
          ));
        }
      }
      if (social.bundle.outgoing.isNotEmpty) {
        children.add(const SectionTitle('Sent requests'));
        for (final p in social.bundle.outgoing) {
          children.add(Padding(
            padding: const EdgeInsets.only(bottom: 8),
            child: PlayerTile(
              p,
              showPresence: false,
              trailing: TextButton(onPressed: () => _do(() => social.dismissRequest(p.requestId!)), child: const Text('Cancel')),
            ),
          ));
        }
      }
      final friends = [...social.bundle.friends]..sort((a, b) => a.online == b.online ? a.username.compareTo(b.username) : (a.online ? -1 : 1));
      children.add(SectionTitle('Your friends (${friends.length})'));
      if (friends.isEmpty) {
        children.add(const GhCard(
          child: EmptyView(icon: Icons.group_add_outlined, title: 'No friends yet', subtitle: 'Search for a username above to send a request.'),
        ));
      }
      for (final p in friends) {
        children.add(Padding(
          padding: const EdgeInsets.only(bottom: 8),
          child: PlayerTile(
            p,
            trailing: _more(p, friend: true),
          ),
        ));
      }
      if (social.activity.isNotEmpty) {
        children.add(const SectionTitle('Friends activity'));
        children.add(GhCard(
          key: const Key('friends-activity'),
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 6),
          child: Column(children: [for (final a in social.activity.take(8)) _activityRow(a)]),
        ));
      }
      final recent = social.recent.where((p) => !social.isFriend(p.id)).toList();
      if (recent.isNotEmpty) {
        children.add(const SectionTitle('Recently played with'));
        for (final p in recent) {
          children.add(Padding(padding: const EdgeInsets.only(bottom: 8), child: PlayerTile(p, trailing: _addButton(social, p))));
        }
      }
      if (blockedCount > 0) {
        children.add(Padding(
          padding: const EdgeInsets.only(top: 16),
          child: Center(
            child: TextButton.icon(
              onPressed: () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => const BlockedPlayersScreen())),
              icon: const Icon(Icons.block_rounded, size: 18),
              label: Text('Blocked players ($blockedCount)'),
            ),
          ),
        ));
      }
    }

    return RefreshIndicator(
      onRefresh: () => social.load(silent: true),
      child: ListView(padding: const EdgeInsets.fromLTRB(20, 20, 20, 28), keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag, children: children),
    );
  }
}
