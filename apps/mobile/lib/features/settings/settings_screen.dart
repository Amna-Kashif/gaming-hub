import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../core/config.dart';
import '../../core/protocol.dart';
import '../../core/theme.dart';
import '../../state/account_state.dart';
import '../../state/auth_state.dart';
import '../../state/settings_state.dart';
import '../../widgets/common.dart';

/// Appearance, sound, notification preferences (device-local), privacy (server, `/settings`),
/// blocked players and account actions.
class SettingsScreen extends StatefulWidget {
  const SettingsScreen({super.key});

  @override
  State<SettingsScreen> createState() => _SettingsScreenState();
}

class _SettingsScreenState extends State<SettingsScreen> {
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) context.read<AccountState>().load(silent: context.read<AccountState>().loaded);
    });
  }

  /// Runs a privacy change; the state rolls back by itself when the server refuses.
  Future<void> _save(Future<void> Function() change) async {
    try {
      await change();
    } catch (e) {
      if (mounted) showSnack(context, errorText(e));
    }
  }

  Future<void> _logout() async {
    final auth = context.read<AuthState>();
    final guest = auth.user?.isGuest ?? false;
    final ok = await confirmAction(
      context,
      title: guest ? 'Log out of guest account?' : 'Log out?',
      message: guest
          ? 'Guest accounts have no password, so you will not be able to sign back in. Save your account first to keep your progress.'
          : 'You will need your password to sign in again on this device.',
      confirmLabel: 'Log out',
      destructive: guest,
    );
    if (ok) await auth.logout();
  }

  Future<void> _logoutAll() async {
    final auth = context.read<AuthState>();
    final ok = await confirmAction(
      context,
      title: 'Log out everywhere?',
      message: 'Every device signed in to this account, including this one, will be signed out.',
      confirmLabel: 'Log out all',
      destructive: true,
    );
    if (!ok) return;
    try {
      await auth.logoutAll();
    } catch (e) {
      if (mounted) showSnack(context, errorText(e));
    }
  }

  Widget _group(String title, List<Widget> children, {String? caption}) => Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        SectionTitle(title),
        if (caption != null) Padding(padding: const EdgeInsets.only(bottom: 10), child: MutedText(caption)),
        GhCard(
          padding: const EdgeInsets.symmetric(vertical: 4),
          child: Column(children: [
            for (var i = 0; i < children.length; i++) ...[if (i > 0) const Divider(indent: 16, endIndent: 16), children[i]],
          ]),
        ),
      ]);

  Widget _choice<T>(String title, String subtitle, List<(T, String)> options, T value, void Function(T) onChanged, {Key? key}) => Padding(
        padding: const EdgeInsets.fromLTRB(16, 12, 16, 12),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(title, style: Theme.of(context).textTheme.bodyLarge),
          MutedText(subtitle),
          const SizedBox(height: 10),
          SizedBox(
            width: double.infinity,
            child: SegmentedButton<T>(
              key: key,
              showSelectedIcon: false,
              segments: [for (final (v, label) in options) ButtonSegment(value: v, label: Text(label))],
              selected: {value},
              onSelectionChanged: (s) => onChanged(s.first),
            ),
          ),
        ]),
      );

  @override
  Widget build(BuildContext context) {
    final settings = context.watch<SettingsState>();
    final account = context.watch<AccountState>();
    final privacy = account.settings;
    final ext = GhColors.of(context);

    return Scaffold(
      appBar: AppBar(title: const Text('Settings')),
      body: ListView(padding: const EdgeInsets.fromLTRB(20, 0, 20, 32), children: [
        _group('Appearance', [
          _choice<ThemeMode>(
            'Theme',
            'Light is the classic GameHub look.',
            const [(ThemeMode.system, 'System'), (ThemeMode.light, 'Light'), (ThemeMode.dark, 'Dark')],
            settings.themeMode,
            settings.setThemeMode,
            key: const Key('theme-mode'),
          ),
          SwitchListTile(
            title: const Text('Reduce motion'),
            subtitle: const MutedText('Turn off token, card and page animations'),
            value: settings.reduceMotion,
            onChanged: settings.setReduceMotion,
          ),
        ]),
        _group('Sound', [
          SwitchListTile(
            title: const Text('Sound'),
            subtitle: const MutedText('Click and haptic cues during games'),
            value: settings.sound,
            onChanged: settings.setSound,
          ),
        ]),
        _group('Notifications', caption: 'Shown inside the app on this device.', [
          SwitchListTile(
            key: const Key('pref-turn-alerts'),
            title: const Text('Turn alerts'),
            subtitle: const MutedText('A gentle buzz and banner when it is your turn'),
            value: settings.turnAlerts,
            onChanged: settings.setTurnAlerts,
          ),
          SwitchListTile(
            title: const Text('Invitation banners'),
            subtitle: const MutedText('When a friend invites you to a room'),
            value: settings.inviteBanners,
            onChanged: settings.setInviteBanners,
          ),
          SwitchListTile(
            title: const Text('Friend requests'),
            subtitle: const MutedText('When someone asks to be your friend'),
            value: settings.friendRequestAlerts,
            onChanged: settings.setFriendRequestAlerts,
          ),
        ]),
        if (!account.loaded)
          Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            const SectionTitle('Privacy'),
            account.error != null ? GhCard(child: ErrorView(account.error!, onRetry: account.load)) : const SkeletonList(rows: 3),
          ])
        else ...[
          _group('Privacy', caption: 'Saved to your account and enforced by the server.', [
            SwitchListTile(
              key: const Key('privacy-chat'),
              title: const Text('Room chat'),
              subtitle: const MutedText('Off hides other players\' messages and stops you sending any'),
              value: privacy.chatEnabled,
              onChanged: (v) => _save(() => account.setChatEnabled(v)),
            ),
            _choice<String>(
              'Friend requests',
              'Who can send you a friend request',
              const [('everyone', 'Everyone'), ('nobody', 'Nobody')],
              privacy.friendRequests,
              (v) => _save(() => account.setFriendRequests(v)),
              key: const Key('privacy-requests'),
            ),
            _choice<String>(
              'Game invitations',
              'Who can invite you to a room',
              const [('friends', 'Friends'), ('nobody', 'Nobody')],
              privacy.gameInvites,
              (v) => _save(() => account.setGameInvites(v)),
              key: const Key('privacy-invites'),
            ),
            SwitchListTile(
              key: const Key('privacy-online'),
              title: const Text('Show when I am online'),
              subtitle: const MutedText('Friends see a green dot next to your name'),
              value: privacy.showOnline,
              onChanged: (v) => _save(() => account.setShowOnline(v)),
            ),
          ]),
          const SizedBox(height: 12),
          GhCard(
            padding: EdgeInsets.zero,
            child: ListTile(
              key: const Key('open-blocked'),
              leading: const Icon(Icons.block_rounded),
              title: const Text('Blocked players'),
              subtitle: MutedText(account.blocked.isEmpty ? 'Nobody is blocked' : '${account.blocked.length} blocked'),
              trailing: const Icon(Icons.chevron_right_rounded),
              onTap: () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => const BlockedPlayersScreen())),
            ),
          ),
        ],
        _group('Account', [
          ListTile(leading: const Icon(Icons.logout_rounded), title: const Text('Log out'), onTap: _logout),
          ListTile(leading: Icon(Icons.devices_other_rounded, color: ext.danger), title: Text('Log out of all devices', style: TextStyle(color: ext.danger)), onTap: _logoutAll),
        ]),
        const SizedBox(height: 28),
        const Center(child: GhLogo(size: 24)),
        const SizedBox(height: 8),
        const Center(child: MutedText(Brand.tagline)),
        const SizedBox(height: 4),
        const Center(child: MutedText('Server: ${AppConfig.serverUrl}')),
      ]),
    );
  }
}

/// Everyone the player has blocked (`GET /blocks`), with unblock.
class BlockedPlayersScreen extends StatefulWidget {
  const BlockedPlayersScreen({super.key});

  @override
  State<BlockedPlayersScreen> createState() => _BlockedPlayersScreenState();
}

class _BlockedPlayersScreenState extends State<BlockedPlayersScreen> {
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) context.read<AccountState>().load(silent: true);
    });
  }

  Future<void> _unblock(String id, String name) async {
    final account = context.read<AccountState>();
    final ok = await confirmAction(
      context,
      title: 'Unblock $name?',
      message: 'They will be able to chat with you, join your rooms and be matched with you again.',
      confirmLabel: 'Unblock',
    );
    if (!ok) return;
    try {
      await account.unblock(id);
      if (mounted) showSnack(context, '$name is unblocked.');
    } catch (e) {
      if (mounted) showSnack(context, errorText(e));
    }
  }

  @override
  Widget build(BuildContext context) {
    final account = context.watch<AccountState>();
    final t = Theme.of(context).textTheme;
    Widget body;
    if (!account.loaded) {
      body = account.error != null ? OfflineView(message: account.error, onRetry: account.load) : const SkeletonList(rows: 4, padding: EdgeInsets.all(20));
    } else if (account.blocked.isEmpty) {
      body = const Center(
        child: EmptyView(
          icon: Icons.verified_user_outlined,
          title: 'Nobody is blocked',
          subtitle: 'You can block a player from their menu in a room, in search or on the Friends tab.',
        ),
      );
    } else {
      body = ListView(padding: const EdgeInsets.fromLTRB(20, 8, 20, 28), children: [
        const MutedText('Blocked players cannot chat with you, join your rooms or be matched with you.'),
        const SizedBox(height: 12),
        for (final b in account.blocked)
          Padding(
            padding: const EdgeInsets.only(bottom: 8),
            child: GhCard(
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
              child: Row(children: [
                AvatarCircle(b.avatar, size: 42),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Text(b.username, style: t.titleSmall, overflow: TextOverflow.ellipsis),
                    if (b.createdAt != null) MutedText('Blocked ${timeAgo(b.createdAt)}'),
                  ]),
                ),
                OutlinedButton(key: Key('unblock-${b.id}'), onPressed: () => _unblock(b.id, b.username), child: const Text('Unblock')),
              ]),
            ),
          ),
      ]);
    }
    return Scaffold(appBar: AppBar(title: const Text('Blocked players')), body: body);
  }
}
